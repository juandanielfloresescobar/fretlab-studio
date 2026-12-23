import { BEGINNER_CHORDS, midiToNoteInfo } from '../audio/musicTheory';
import type { PitchReading } from '../audio/pitchDetector';
import type { ExerciseStep, PracticeExercise } from './exercises';

export interface CapturedTakeNote {
  midi: number;
  noteName: string;
  noteNameEs: string;
  octave: number;
  frequency: number;
  cents: number;
  clarity: number;
  db: number;
  brightnessRatio: number;
  timestampMs: number;
}

export interface StepTakeComparison {
  stepIndex: number;
  expectedLabel: string;
  expectedMidi: number;
  status: 'matched' | 'wrong' | 'missed';
  playedLabel: string | null;
  playedMidi: number | null;
  semitoneDiff: number | null;
}

export type CoachVerdictLevel = 'great' | 'good' | 'needs-work' | 'free-practice' | 'empty';

export interface SessionCoachReport {
  exerciseTitle: string;
  verdictLevel: CoachVerdictLevel;
  headlineEs: string;
  summaryEs: string;
  durationSec: number;
  notesPlayedCount: number;
  coveragePct: number;
  matchedSteps: number;
  totalSteps: number;
  avgClarityPct: number;
  avgCents: number;
  estimatedBpm: number | null;
  tempoStabilityPct: number | null;
  strengthsEs: string[];
  improvementsEs: string[];
  stepComparisons: StepTakeComparison[];
  playedSequencePreview: string[];
}

/**
 * Unbiased onset-based note tracker for free-flow takes ("Escucharme").
 * Logs the exact notes you actually play with zero expected-note bias and zero UI blocking.
 */
export class TakeCaptureTracker {
  private notes: CapturedTakeNote[] = [];
  private lastCandidateMidi = -1;
  private candidateFrames = 0;
  private latchedMidi: number | null = null;
  private lastLoggedAt = 0;
  private prevDb = -100;
  private envelopeDb = -100;

  reset(): void {
    this.notes = [];
    this.lastCandidateMidi = -1;
    this.candidateFrames = 0;
    this.latchedMidi = null;
    this.lastLoggedAt = 0;
    this.prevDb = -100;
    this.envelopeDb = -100;
  }

  getNotes(): CapturedTakeNote[] {
    return this.notes;
  }

  ingest(reading: PitchReading, noiseFloorDb: number): CapturedTakeNote | null {
    const now = reading.timestampMs;
    const recentDb = reading.recentDb ?? reading.db;
    const dbJump = reading.db - this.prevDb;
    this.prevDb = reading.db;

    if (!reading.hasSignal || (reading.db < noiseFloorDb && recentDb < noiseFloorDb)) {
      this.lastCandidateMidi = -1;
      this.candidateFrames = 0;
      this.latchedMidi = null;
      this.envelopeDb = -100;
      return null;
    }

    const canReAttack = this.latchedMidi === null || now - this.lastLoggedAt >= 135;
    const freshPluck =
      canReAttack &&
      (dbJump >= 4.0 ||
        (reading.onsetDbDelta !== undefined && reading.onsetDbDelta >= 2.8) ||
        (this.envelopeDb > -95 && recentDb - this.envelopeDb >= 2.8 && (reading.onsetDbDelta ?? 0) >= 1.0));

    if (this.envelopeDb <= -95 || recentDb > this.envelopeDb) {
      this.envelopeDb = recentDb;
    } else {
      this.envelopeDb = this.envelopeDb * 0.85 + recentDb * 0.15;
    }

    if (freshPluck) {
      this.latchedMidi = null;
      this.candidateFrames = 0;
    }

    if (reading.nearestMidi <= 0 || reading.frequency <= 0 || reading.clarity < 0.66) {
      return null;
    }

    if (reading.nearestMidi === this.latchedMidi) {
      return null;
    }

    if (reading.nearestMidi === this.lastCandidateMidi) {
      this.candidateFrames++;
    } else {
      this.lastCandidateMidi = reading.nearestMidi;
      this.candidateFrames = 1;
    }

    if (this.candidateFrames >= 2 && now - this.lastLoggedAt >= 130) {
      const captured: CapturedTakeNote = {
        midi: reading.nearestMidi,
        noteName: reading.noteName,
        noteNameEs: reading.noteNameEs,
        octave: reading.octave,
        frequency: Math.round(reading.frequency * 10) / 10,
        cents: Math.round(reading.cents),
        clarity: reading.clarity,
        db: Math.round(reading.db * 10) / 10,
        brightnessRatio: reading.brightnessRatio,
        timestampMs: now,
      };
      this.notes.push(captured);
      this.latchedMidi = reading.nearestMidi;
      this.lastLoggedAt = now;
      this.candidateFrames = 0;
      return captured;
    }

    return null;
  }
}

function stepMatchesNote(step: ExerciseStep, note: CapturedTakeNote): boolean {
  if (step.kind === 'chord' && step.chordId) {
    const chord = BEGINNER_CHORDS[step.chordId];
    if (chord) {
      const pc = ((note.midi % 12) + 12) % 12;
      return chord.pitchClasses.includes(pc);
    }
  }
  if (note.midi === step.midi) return true;
  // Genuine upward 2nd harmonic protection ONLY on low bass strings (Drop C / Drop D / 6th E / 5th A)
  if (step.midi <= 46 && note.midi === step.midi + 12) return true;
  return false;
}

/**
 * Longest-Common-Subsequence alignment between played notes and exercise steps.
 * Returns matched stepIndex -> playedNoteIndex pairs in chronological order so extra warm-up
 * notes or one missed fret never cascade false errors onto the rest of the take.
 */
function alignBestPass(notes: CapturedTakeNote[], steps: ExerciseStep[]): Map<number, number> {
  const n = notes.length;
  const m = steps.length;
  if (n === 0 || m === 0) return new Map();

  // If the user played multiple laps, evaluate candidate windows of size up to 2*m + 4 and keep the best pass
  const maxWin = Math.min(n, Math.max(m * 2 + 4, 24));
  let bestMap = new Map<number, number>();
  const stride = Math.max(1, Math.floor(m / 2));

  const runLcs = (startOffset: number, endOffset: number): Map<number, number> => {
    const sliceLen = endOffset - startOffset;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(sliceLen + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= sliceLen; j++) {
        if (stepMatchesNote(steps[i - 1], notes[startOffset + j - 1])) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }
    const matched = new Map<number, number>();
    let i = m;
    let j = sliceLen;
    while (i > 0 && j > 0) {
      if (stepMatchesNote(steps[i - 1], notes[startOffset + j - 1]) && dp[i][j] === dp[i - 1][j - 1] + 1) {
        matched.set(i - 1, startOffset + j - 1);
        i--;
        j--;
      } else if (dp[i - 1][j] >= dp[i][j - 1]) {
        i--;
      } else {
        j--;
      }
    }
    return matched;
  };

  if (n <= maxWin) {
    return runLcs(0, n);
  }

  for (let start = 0; start < n; start += stride) {
    const end = Math.min(n, start + maxWin);
    const candidate = runLcs(start, end);
    if (candidate.size > bestMap.size) {
      bestMap = candidate;
      if (bestMap.size === m) break;
    }
    if (end === n) break;
  }

  return bestMap;
}

/**
 * Generates an honest, transparent guitar-coach evaluation of an entire free-flow take.
 */
export function analyzePracticeTake(
  notes: CapturedTakeNote[],
  exercise: PracticeExercise,
  durationSec: number,
  targetBpm: number,
): SessionCoachReport {
  const safeDur = Math.max(0.5, Math.round(durationSec * 10) / 10);
  const totalSteps = exercise.steps.length;

  if (notes.length === 0) {
    return {
      exerciseTitle: exercise.title,
      verdictLevel: 'empty',
      headlineEs: 'No se escucharon notas en la toma',
      summaryEs:
        'Asegúrate de tener tu Behringer conectada en la barra superior, el canal correcto (Ch 1 / Ch 2 / Mezcla) y el volumen de tu guitarra arriba.',
      durationSec: safeDur,
      notesPlayedCount: 0,
      coveragePct: 0,
      matchedSteps: 0,
      totalSteps,
      avgClarityPct: 0,
      avgCents: 0,
      estimatedBpm: null,
      tempoStabilityPct: null,
      strengthsEs: [],
      improvementsEs: [
        'Toca una cuerda al aire y verifica que se mueva el indicador de entrada arriba a la derecha.',
      ],
      stepComparisons: exercise.steps.map((st, idx) => ({
        stepIndex: idx,
        expectedLabel: st.label,
        expectedMidi: st.midi,
        status: 'missed',
        playedLabel: null,
        playedMidi: null,
        semitoneDiff: null,
      })),
      playedSequencePreview: [],
    };
  }

  const playedSequencePreview = notes.slice(0, 18).map((n) => `${n.noteNameEs}${n.octave}`);
  const avgClarity = notes.reduce((sum, n) => sum + n.clarity, 0) / notes.length;
  const avgClarityPct = Math.round(avgClarity * 100);
  const avgCents = Math.round(notes.reduce((sum, n) => sum + n.cents, 0) / notes.length);
  const buzzCount = notes.filter((n) => n.clarity < 0.78).length;

  // Tempo & steadiness from realistic inter-onset intervals (180ms..1800ms)
  const iois: number[] = [];
  for (let i = 1; i < notes.length; i++) {
    const dt = notes[i].timestampMs - notes[i - 1].timestampMs;
    if (dt >= 180 && dt <= 1800) {
      iois.push(dt);
    }
  }
  let estimatedBpm: number | null = null;
  let tempoStabilityPct: number | null = null;
  if (iois.length >= 3) {
    const sorted = [...iois].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    estimatedBpm = Math.max(40, Math.min(200, Math.round(60000 / median)));
    const mad = sorted.reduce((acc, v) => acc + Math.abs(v - median), 0) / sorted.length;
    tempoStabilityPct = Math.max(0, Math.min(100, Math.round((1 - mad / Math.max(1, median)) * 100)));
  }

  // LCS alignment against exercise steps
  const matchedMap = alignBestPass(notes, exercise.steps);
  const matchedSteps = matchedMap.size;
  const coveragePct = totalSteps > 0 ? Math.round((matchedSteps / totalSteps) * 100) : 0;

  // Build transparent step-by-step comparison (identifying actual substituted notes for missed steps!)
  const usedNoteIndices = new Set(matchedMap.values());
  const stepComparisons: StepTakeComparison[] = exercise.steps.map((st, idx) => {
    const matchedIdx = matchedMap.get(idx);
    if (matchedIdx !== undefined) {
      const n = notes[matchedIdx];
      return {
        stepIndex: idx,
        expectedLabel: st.label,
        expectedMidi: st.midi,
        status: 'matched',
        playedLabel: `${n.noteNameEs}${n.octave} (${n.noteName}${n.octave})`,
        playedMidi: n.midi,
        semitoneDiff: 0,
      };
    }

    // Look for an unused played note right between the preceding and following matched steps
    let prevNoteIdx = -1;
    for (let k = idx - 1; k >= 0; k--) {
      if (matchedMap.has(k)) {
        prevNoteIdx = matchedMap.get(k)!;
        break;
      }
    }
    let nextNoteIdx = notes.length;
    for (let k = idx + 1; k < totalSteps; k++) {
      if (matchedMap.has(k)) {
        nextNoteIdx = matchedMap.get(k)!;
        break;
      }
    }

    let candidateWrong: CapturedTakeNote | null = null;
    for (let j = prevNoteIdx + 1; j < nextNoteIdx; j++) {
      if (!usedNoteIndices.has(j)) {
        candidateWrong = notes[j];
        usedNoteIndices.add(j);
        break;
      }
    }

    if (candidateWrong) {
      const diff = candidateWrong.midi - st.midi;
      return {
        stepIndex: idx,
        expectedLabel: st.label,
        expectedMidi: st.midi,
        status: 'wrong',
        playedLabel: `${candidateWrong.noteNameEs}${candidateWrong.octave} (${candidateWrong.noteName}${candidateWrong.octave})`,
        playedMidi: candidateWrong.midi,
        semitoneDiff: diff,
      };
    }

    return {
      stepIndex: idx,
      expectedLabel: st.label,
      expectedMidi: st.midi,
      status: 'missed',
      playedLabel: null,
      playedMidi: null,
      semitoneDiff: null,
    };
  });

  // Distinguish genuine free practice from attempting the exercise
  const isFreePractice = notes.length >= 4 && coveragePct < 30;

  const strengthsEs: string[] = [];
  const improvementsEs: string[] = [];

  // 1. Clarity / Fret buzz honesty
  if (avgClarityPct >= 86 && buzzCount / notes.length < 0.2) {
    strengthsEs.push(`Sonido limpio y definido sin trasteo (${avgClarityPct}% de claridad media).`);
  } else if (buzzCount > 0) {
    improvementsEs.push(
      `${buzzCount} de ${notes.length} notas tuvieron claridad baja (<78%, posible trasteo): acerca la yema del dedo justo detrás de la varilla metálica derecha.`,
    );
  }

  // 2. Intonation & finger pressure
  if (Math.abs(avgCents) <= 12) {
    strengthsEs.push(`Afinación y presión de mano izquierda bien controladas (${avgCents >= 0 ? '+' : ''}${avgCents}¢).`);
  } else if (avgCents >= 16) {
    improvementsEs.push(
      `Tus notas sonaron en promedio +${avgCents}¢ agudas: relaja un poco la presión del dedo o evita jalar la cuerda hacia abajo al pisar.`,
    );
  } else if (avgCents <= -18) {
    improvementsEs.push(
      `Tus notas sonaron en promedio ${avgCents}¢ graves: revisa la afinación con el Afinador [T] antes de repetir.`,
    );
  }

  // 3. Tempo steadiness
  if (estimatedBpm !== null && tempoStabilityPct !== null) {
    if (tempoStabilityPct >= 78) {
      strengthsEs.push(`Pulso parejo alrededor de ${estimatedBpm} BPM (${tempoStabilityPct}% estabilidad).`);
    } else {
      const suggested = Math.max(50, Math.min(targetBpm, estimatedBpm - 5));
      improvementsEs.push(
        `El pulso varió entre notas (estabilidad ${tempoStabilityPct}%, media ~${estimatedBpm} BPM). Practica con la batería encendida a ${suggested} BPM.`,
      );
    }
  }

  // 4. Concrete step-level guidance (ONLY when actually playing the exercise!)
  let verdictLevel: CoachVerdictLevel;
  let headlineEs: string;
  let summaryEs: string;

  if (isFreePractice) {
    verdictLevel = 'free-practice';
    headlineEs = 'Práctica libre detectada · Análisis de técnica';
    summaryEs = `Tocaste ${notes.length} notas fuera de la secuencia de «${exercise.title}» (${playedSequencePreview.slice(0, 8).join(' → ')}), así que no te penalicé por el ejercicio: aquí tienes tu diagnóstico real de limpieza, afinación y pulso.`;
  } else {
    const wrongSteps = stepComparisons.filter((s) => s.status === 'wrong');
    const missedSteps = stepComparisons.filter((s) => s.status === 'missed');

    if (coveragePct >= 85) {
      verdictLevel = 'great';
      headlineEs = `¡Muy buena toma! (${matchedSteps}/${totalSteps} pasos · ${coveragePct}%)`;
      summaryEs =
        improvementsEs.length === 0
          ? 'Tocaste el ejercicio completo de forma limpia y consistente. Ya puedes subir +5 BPM.'
          : 'Dominaste casi todo el ejercicio; pule los detalles técnicos de abajo para dejarlo perfecto.';
      strengthsEs.unshift(`Secuencia acertada: ${matchedSteps} de ${totalSteps} pasos correctos en orden.`);
    } else if (coveragePct >= 55) {
      verdictLevel = 'good';
      headlineEs = `Vas bien encaminado (${matchedSteps}/${totalSteps} pasos · ${coveragePct}%)`;
      summaryEs = 'Gran parte del ejercicio ya sale fluido; corrige los trastes puntuales que fallaron abajo.';
      strengthsEs.unshift(`${matchedSteps} de ${totalSteps} notas del ejercicio cayeron en su sitio.`);
    } else {
      verdictLevel = 'needs-work';
      headlineEs = `En construcción (${matchedSteps}/${totalSteps} pasos · ${coveragePct}%)`;
      summaryEs = 'Baja un poco los BPM, usa «Ver Preview» para memorizar el recorrido y repite una toma sin prisa.';
    }

    for (const ws of wrongSteps.slice(0, 2)) {
      const expectedInfo = midiToNoteInfo(ws.expectedMidi);
      const diff = ws.semitoneDiff ?? 0;
      const hint =
        Math.abs(diff) <= 4
          ? diff > 0
            ? `baja ${Math.abs(diff)} traste${Math.abs(diff) > 1 ? 's' : ''}`
            : `sube ${Math.abs(diff)} traste${Math.abs(diff) > 1 ? 's' : ''}`
          : 'revisa que estés tocando la cuerda correcta';
      improvementsEs.unshift(
        `Paso #${ws.stepIndex + 1} pedía ${expectedInfo.nameEs}${expectedInfo.octave} (${ws.expectedLabel}) y tocaste ${ws.playedLabel} — ${hint}.`,
      );
    }

    if (wrongSteps.length === 0 && missedSteps.length > 0) {
      const missedNums = missedSteps
        .slice(0, 3)
        .map((m) => `#${m.stepIndex + 1}`)
        .join(', ');
      improvementsEs.push(
        `Te faltaron ${missedSteps.length} paso(s) por completar (${missedNums}).`,
      );
    }
  }

  return {
    exerciseTitle: exercise.title,
    verdictLevel,
    headlineEs,
    summaryEs,
    durationSec: safeDur,
    notesPlayedCount: notes.length,
    coveragePct,
    matchedSteps,
    totalSteps,
    avgClarityPct,
    avgCents,
    estimatedBpm,
    tempoStabilityPct,
    strengthsEs,
    improvementsEs,
    stepComparisons,
    playedSequencePreview,
  };
}
