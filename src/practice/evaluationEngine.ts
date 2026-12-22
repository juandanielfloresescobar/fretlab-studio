import { centsBetween, midiToFrequency, midiToNoteInfo } from '../audio/musicTheory';
import type { PitchReading } from '../audio/pitchDetector';

export type ToleranceProfileId = 'principiante' | 'estandar' | 'estricto';
export type EvaluationVerdict = 'correct' | 'close' | 'uncertain' | 'wrong';

export interface CalibrationProfile {
  profileMode: ToleranceProfileId;
  pitchToleranceCents: number; // ± cents considered dead-on / clean
  closeToleranceCents: number; // ± cents considered "~ casi" (right note, mild pressure/tuning drift)
  timingWindowMs: number; // ± ms considered on-time in Play-Along mode
  latencyOffsetMs: number; // compensates USB audio interface + browser render delay
  noiseFloorDb: number; // minimum dB to treat as intentional pluck
  minClarity: number; // below this clarity -> '?' uncertain (NEVER penalizes!)
  octaveHarmonicShield: boolean; // prevents 2nd-harmonic (+/-12 st) false errors on bass strings
  minStableFrames: number; // consecutive frames before confirming a wrong note
}

export interface ExpectedTarget {
  kind: 'note' | 'chord';
  stepIndex: number;
  label: string;
  midi: number;
  chordPitchClasses?: number[];
  expectedTimeMs?: number;
}

export interface AuditEvent {
  id: string;
  timestampMs: number;
  stepIndex: number;
  expectedLabel: string;
  expectedMidi: number;
  detectedLabel: string;
  detectedMidi: number;
  detectedFreqHz: number;
  clarity: number;
  db: number;
  centsOff: number;
  timingOffsetMs: number | null;
  verdict: EvaluationVerdict;
  reasonEs: string;
  octaveShieldTriggered: boolean;
  flaggedFalseError: boolean;
}

export interface AuditRecommendation {
  id: string;
  title: string;
  explanation: string;
  patch: Partial<CalibrationProfile>;
  impactTag: string;
}

export interface SessionAuditSummary {
  totalEvaluated: number;
  correctCount: number;
  closeCount: number;
  uncertainCount: number;
  wrongCount: number;
  flaggedFalseErrors: number;
  accuracyPercent: number;
  avgTimingOffsetMs: number | null;
  avgCentsBias: number | null;
  recommendations: AuditRecommendation[];
}

export const CALIBRATION_PRESETS: Record<ToleranceProfileId, CalibrationProfile> = {
  principiante: {
    profileMode: 'principiante',
    pitchToleranceCents: 45,
    closeToleranceCents: 68,
    timingWindowMs: 220,
    latencyOffsetMs: 18,
    noiseFloorDb: -54,
    minClarity: 0.74,
    octaveHarmonicShield: true,
    minStableFrames: 3,
  },
  estandar: {
    profileMode: 'estandar',
    pitchToleranceCents: 30,
    closeToleranceCents: 50,
    timingWindowMs: 150,
    latencyOffsetMs: 18,
    noiseFloorDb: -54,
    minClarity: 0.78,
    octaveHarmonicShield: true,
    minStableFrames: 3,
  },
  estricto: {
    profileMode: 'estricto',
    pitchToleranceCents: 18,
    closeToleranceCents: 34,
    timingWindowMs: 95,
    latencyOffsetMs: 15,
    noiseFloorDb: -52,
    minClarity: 0.82,
    octaveHarmonicShield: true,
    minStableFrames: 4,
  },
};

const CALIBRATION_STORAGE_KEY = 'fretlab_calibration_v1';

export function loadCalibrationProfile(): CalibrationProfile {
  try {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...CALIBRATION_PRESETS.principiante };
    const parsed = JSON.parse(raw) as Partial<CalibrationProfile>;
    return {
      ...CALIBRATION_PRESETS.principiante,
      ...parsed,
    };
  } catch {
    return { ...CALIBRATION_PRESETS.principiante };
  }
}

export function saveCalibrationProfile(profile: CalibrationProfile): void {
  try {
    localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function evaluateReading(
  reading: PitchReading,
  target: ExpectedTarget,
  profile: CalibrationProfile,
): Omit<AuditEvent, 'id' | 'flaggedFalseError'> {
  const now = reading.timestampMs;
  const rawTimingOffset =
    target.expectedTimeMs !== undefined ? now - target.expectedTimeMs - profile.latencyOffsetMs : null;
  const timingOffsetMs = rawTimingOffset !== null ? Math.round(rawTimingOffset) : null;

  if (target.kind === 'chord' && target.chordPitchClasses && target.chordPitchClasses.length > 0) {
    return evaluateChordReading(reading, target, profile, timingOffsetMs);
  }

  if (!reading.hasSignal || reading.frequency <= 0 || reading.clarity < profile.minClarity) {
    const reason =
      reading.db < profile.noiseFloorDb + 4
        ? 'Señal muy baja cerca del piso de ruido — no se penalizó.'
        : `Claridad insuficiente (${Math.round(reading.clarity * 100)}%, posible trasteo o ataque de púa) — marcado como dudoso sin error.`;
    return {
      timestampMs: now,
      stepIndex: target.stepIndex,
      expectedLabel: target.label,
      expectedMidi: target.midi,
      detectedLabel: reading.frequency > 0 ? `${reading.noteNameEs} (${reading.noteName}${reading.octave})` : 'Señal difusa',
      detectedMidi: reading.nearestMidi,
      detectedFreqHz: Math.round(reading.frequency * 10) / 10,
      clarity: reading.clarity,
      db: Math.round(reading.db * 10) / 10,
      centsOff: Math.round(reading.cents),
      timingOffsetMs,
      verdict: 'uncertain',
      reasonEs: reason,
      octaveShieldTriggered: false,
    };
  }

  const expectedFreq = midiToFrequency(target.midi);
  let effectiveCents = centsBetween(reading.frequency, expectedFreq);
  let octaveShieldTriggered = false;

  if (profile.octaveHarmonicShield && Math.abs(effectiveCents) > 600) {
    const upOctaveCents = centsBetween(reading.frequency, midiToFrequency(target.midi + 12));
    const downOctaveCents = centsBetween(reading.frequency, midiToFrequency(target.midi - 12));
    if (Math.abs(upOctaveCents) <= profile.closeToleranceCents) {
      effectiveCents = upOctaveCents;
      octaveShieldTriggered = true;
    } else if (Math.abs(downOctaveCents) <= profile.closeToleranceCents) {
      effectiveCents = downOctaveCents;
      octaveShieldTriggered = true;
    }
  }

  const roundedCents = Math.round(effectiveCents);
  const absCents = Math.abs(roundedCents);
  const detectedInfo = midiToNoteInfo(reading.nearestMidi);
  const detectedLabel = `${detectedInfo.nameEs} (${detectedInfo.name}${detectedInfo.octave})`;

  if (absCents <= profile.pitchToleranceCents) {
    if (timingOffsetMs !== null && Math.abs(timingOffsetMs) > profile.timingWindowMs) {
      const dir = timingOffsetMs > 0 ? 'tarde' : 'temprano';
      return {
        timestampMs: now,
        stepIndex: target.stepIndex,
        expectedLabel: target.label,
        expectedMidi: target.midi,
        detectedLabel,
        detectedMidi: reading.nearestMidi,
        detectedFreqHz: Math.round(reading.frequency * 10) / 10,
        clarity: reading.clarity,
        db: Math.round(reading.db * 10) / 10,
        centsOff: roundedCents,
        timingOffsetMs,
        verdict: 'close',
        reasonEs: `Nota correcta, pero entraste ${Math.abs(timingOffsetMs)} ms ${dir}.`,
        octaveShieldTriggered,
      };
    }

    return {
      timestampMs: now,
      stepIndex: target.stepIndex,
      expectedLabel: target.label,
      expectedMidi: target.midi,
      detectedLabel,
      detectedMidi: reading.nearestMidi,
      detectedFreqHz: Math.round(reading.frequency * 10) / 10,
      clarity: reading.clarity,
      db: Math.round(reading.db * 10) / 10,
      centsOff: roundedCents,
      timingOffsetMs,
      verdict: 'correct',
      reasonEs: octaveShieldTriggered
        ? 'Nota correcta (escudo de 2º armónico evitó falso error en cuerda grave).'
        : 'Nota limpia y dentro de afinación.',
      octaveShieldTriggered,
    };
  }

  if (absCents <= profile.closeToleranceCents) {
    const direction = roundedCents > 0 ? 'un poco alta (revisa presión del dedo)' : 'un poco baja (revisa afinación)';
    return {
      timestampMs: now,
      stepIndex: target.stepIndex,
      expectedLabel: target.label,
      expectedMidi: target.midi,
      detectedLabel,
      detectedMidi: reading.nearestMidi,
      detectedFreqHz: Math.round(reading.frequency * 10) / 10,
      clarity: reading.clarity,
      db: Math.round(reading.db * 10) / 10,
      centsOff: roundedCents,
      timingOffsetMs,
      verdict: 'close',
      reasonEs: `Nota correcta, ${direction} (${roundedCents > 0 ? '+' : ''}${roundedCents} cents).`,
      octaveShieldTriggered,
    };
  }

  const semitoneDiff = reading.nearestMidi - target.midi;
  const fretHint =
    Math.abs(semitoneDiff) <= 3
      ? semitoneDiff > 0
        ? ` (${Math.abs(semitoneDiff)} traste${Math.abs(semitoneDiff) > 1 ? 's' : ''} muy agudo)`
        : ` (${Math.abs(semitoneDiff)} traste${Math.abs(semitoneDiff) > 1 ? 's' : ''} muy grave)`
      : '';

  return {
    timestampMs: now,
    stepIndex: target.stepIndex,
    expectedLabel: target.label,
    expectedMidi: target.midi,
    detectedLabel,
    detectedMidi: reading.nearestMidi,
    detectedFreqHz: Math.round(reading.frequency * 10) / 10,
    clarity: reading.clarity,
    db: Math.round(reading.db * 10) / 10,
    centsOff: roundedCents,
    timingOffsetMs,
    verdict: 'wrong',
    reasonEs: `Tocaste ${detectedLabel} en vez de ${target.label}${fretHint}.`,
    octaveShieldTriggered: false,
  };
}

function evaluateChordReading(
  reading: PitchReading,
  target: ExpectedTarget,
  profile: CalibrationProfile,
  timingOffsetMs: number | null,
): Omit<AuditEvent, 'id' | 'flaggedFalseError'> {
  const pcs = target.chordPitchClasses ?? [];
  let targetEnergy = 0;
  let otherEnergy = 0;
  let matchedTones = 0;

  for (let pc = 0; pc < 12; pc++) {
    const val = reading.chroma[pc] ?? 0;
    if (pcs.includes(pc)) {
      targetEnergy += val;
      if (val >= 0.36) matchedTones++;
    } else {
      otherEnergy += val;
    }
  }

  const avgTarget = targetEnergy / Math.max(1, pcs.length);
  const avgOther = otherEnergy / Math.max(1, 12 - pcs.length);
  const ratio = avgTarget / Math.max(0.08, avgOther);
  const detectedRootPc = ((reading.nearestMidi % 12) + 12) % 12;
  const rootMatches = reading.frequency > 0 && pcs.includes(detectedRootPc);

  if ((matchedTones >= 2 && ratio >= 1.35) || (rootMatches && matchedTones >= 2)) {
    const timingLate = timingOffsetMs !== null && Math.abs(timingOffsetMs) > profile.timingWindowMs;
    return {
      timestampMs: reading.timestampMs,
      stepIndex: target.stepIndex,
      expectedLabel: target.label,
      expectedMidi: target.midi,
      detectedLabel: `Acorde ${target.label} (${matchedTones}/${pcs.length} notas)`,
      detectedMidi: target.midi,
      detectedFreqHz: Math.round(reading.frequency * 10) / 10,
      clarity: Math.min(1, avgTarget),
      db: Math.round(reading.db * 10) / 10,
      centsOff: 0,
      timingOffsetMs,
      verdict: timingLate ? 'close' : 'correct',
      reasonEs: timingLate
        ? `Acorde ${target.label} reconocido, ajusta el tiempo (${timingOffsetMs! > 0 ? '+' : ''}${timingOffsetMs} ms).`
        : `Acorde ${target.label} claro (${matchedTones} notas del acorde detectadas).`,
      octaveShieldTriggered: false,
    };
  }

  return {
    timestampMs: reading.timestampMs,
    stepIndex: target.stepIndex,
    expectedLabel: target.label,
    expectedMidi: target.midi,
    detectedLabel: reading.frequency > 0 ? `${reading.noteNameEs} (rasgueo)` : 'Rasgueo ambiguo',
    detectedMidi: reading.nearestMidi,
    detectedFreqHz: Math.round(reading.frequency * 10) / 10,
    clarity: Math.min(1, avgTarget),
    db: Math.round(reading.db * 10) / 10,
    centsOff: 0,
    timingOffsetMs,
    verdict: 'uncertain',
    reasonEs: 'Rasgueo complejo o cuerda apagada — marcado como "?" para evitar falso error.',
    octaveShieldTriggered: false,
  };
}

/**
 * Stateful guitar onset & sustain-tail guard.
 *
 * Eliminates the two largest real-world sources of false errors on electric guitar:
 * 1. Sustain bleed: after passing step N (e.g. open E2), the ringing E2 tail is ignored
 *    on step N+1 until either a fresh pluck attack occurs or the pitch changes cleanly.
 * 2. Duplicate spam: holding a single note latches its MIDI pitch so one pluck triggers
 *    exactly one evaluation instead of 5 repeated verdicts while the string decays.
 */
export class LiveNoteStabilizer {
  private lastMidi = -1;
  private stableCount = 0;
  private lastTriggerAt = 0;
  private attackStartedAt = 0;
  private prevDb = -100;
  private latchedMidi: number | null = null;
  private suppressedTailMidi: number | null = null;

  reset(): void {
    this.lastMidi = -1;
    this.stableCount = 0;
    this.lastTriggerAt = 0;
    this.attackStartedAt = 0;
    this.prevDb = -100;
    this.latchedMidi = null;
    this.suppressedTailMidi = null;
  }

  /**
   * Call immediately after advancing to the next step so the still-ringing
   * sustain tail of the just-passed string cannot trigger false errors on the new step.
   */
  acknowledgeStepAdvance(previousMidi: number, nowMs: number): void {
    this.suppressedTailMidi = previousMidi;
    this.latchedMidi = previousMidi;
    this.stableCount = 0;
    this.lastTriggerAt = nowMs;
  }

  shouldEvaluate(reading: PitchReading, profile: CalibrationProfile, minIntervalMs = 240): boolean {
    const now = reading.timestampMs;
    const dbJump = reading.db - this.prevDb;
    const isFreshPluck = dbJump >= 4.5 && reading.db > profile.noiseFloorDb + 3;
    this.prevDb = reading.db;

    // Fresh pick attack clears sustain latch & starts 30ms transient skip
    if (isFreshPluck) {
      this.attackStartedAt = now;
      this.stableCount = 0;
      this.latchedMidi = null;
      this.suppressedTailMidi = null;
    }

    // Silence clears all latches cleanly
    if (!reading.hasSignal || reading.db < profile.noiseFloorDb) {
      this.stableCount = 0;
      this.lastMidi = -1;
      this.latchedMidi = null;
      this.suppressedTailMidi = null;
      return false;
    }

    // Skip initial 30 ms pick scrape / fret click transient
    if (now - this.attackStartedAt < 30) {
      return false;
    }

    if (now - this.lastTriggerAt < minIntervalMs) {
      return false;
    }

    const currentMidi = reading.nearestMidi;

    // Ignore decaying sustain tail of previous step OR already-judged held note
    if (currentMidi > 0 && (currentMidi === this.suppressedTailMidi || currentMidi === this.latchedMidi)) {
      return false;
    }

    // Moving to a different stable pitch releases any previous sustain suppression
    if (currentMidi > 0 && currentMidi !== this.suppressedTailMidi) {
      this.suppressedTailMidi = null;
    }

    if (currentMidi === this.lastMidi && currentMidi > 0) {
      this.stableCount++;
    } else {
      this.lastMidi = currentMidi;
      this.stableCount = 1;
    }

    if (this.stableCount >= profile.minStableFrames) {
      this.lastTriggerAt = now;
      this.stableCount = 0;
      this.latchedMidi = currentMidi;
      return true;
    }

    return false;
  }
}

/**
 * Continuous False-Error Auditor.
 */
export function analyzeFalseErrorAudit(
  events: AuditEvent[],
  profile: CalibrationProfile,
): SessionAuditSummary {
  let correctCount = 0;
  let closeCount = 0;
  let uncertainCount = 0;
  let wrongCount = 0;
  let flaggedFalseErrors = 0;

  const timingOffsets: number[] = [];
  const centsBiases: number[] = [];

  for (const ev of events) {
    if (ev.flaggedFalseError) flaggedFalseErrors++;
    if (ev.verdict === 'correct') correctCount++;
    else if (ev.verdict === 'close') closeCount++;
    else if (ev.verdict === 'uncertain') uncertainCount++;
    else if (ev.verdict === 'wrong') wrongCount++;

    if (ev.timingOffsetMs !== null && ev.verdict !== 'uncertain') {
      timingOffsets.push(ev.timingOffsetMs);
    }
    if (ev.verdict === 'correct' || ev.verdict === 'close') {
      centsBiases.push(ev.centsOff);
    }
  }

  const scoredDenominator = correctCount + closeCount + wrongCount;
  const accuracyPercent =
    scoredDenominator > 0 ? Math.round(((correctCount + closeCount) / scoredDenominator) * 100) : 100;

  const avgTimingOffsetMs =
    timingOffsets.length >= 3
      ? Math.round(timingOffsets.reduce((a, b) => a + b, 0) / timingOffsets.length)
      : null;

  const avgCentsBias =
    centsBiases.length >= 3
      ? Math.round(centsBiases.reduce((a, b) => a + b, 0) / centsBiases.length)
      : null;

  const recommendations: AuditRecommendation[] = [];

  if (avgTimingOffsetMs !== null && Math.abs(avgTimingOffsetMs) >= 35) {
    const suggestedOffset = Math.max(0, Math.min(180, Math.round(profile.latencyOffsetMs + avgTimingOffsetMs)));
    if (Math.abs(suggestedOffset - profile.latencyOffsetMs) >= 10) {
      recommendations.push({
        id: 'latency-drift',
        title: `Compensar latencia de interfaz (${suggestedOffset} ms)`,
        explanation: `Tus notas llegan en promedio ${avgTimingOffsetMs > 0 ? `+${avgTimingOffsetMs}` : avgTimingOffsetMs} ms respecto al pulso. Ajustar la compensación evita marcas injustas de tiempo.`,
        patch: { latencyOffsetMs: suggestedOffset },
        impactTag: 'Tiempo',
      });
    }
  }

  if (events.length >= 4 && uncertainCount / events.length >= 0.3) {
    const lowDbUncertain = events.filter((e) => e.verdict === 'uncertain' && e.db < profile.noiseFloorDb + 8).length;
    if (lowDbUncertain >= 2) {
      const nextFloor = Math.min(-36, profile.noiseFloorDb + 4);
      recommendations.push({
        id: 'raise-noise-floor',
        title: `Subir umbral de ruido a ${nextFloor} dB`,
        explanation: `Hubo ${uncertainCount} lecturas dudosas cerca del ruido ambiente o zumbido de pastilla. Subir el piso reduce disparos fantasma.`,
        patch: { noiseFloorDb: nextFloor },
        impactTag: 'Señal limpia',
      });
    } else if (profile.minClarity > 0.68) {
      recommendations.push({
        id: 'relax-clarity',
        title: 'Suavizar umbral de claridad (68%)',
        explanation: `Se detectaron ${uncertainCount} notas como dudosas. Bajar levemente la exigencia mantiene fluidez.`,
        patch: { minClarity: 0.68 },
        impactTag: 'Sensibilidad',
      });
    }
  }

  if (avgCentsBias !== null && avgCentsBias >= 24 && profile.pitchToleranceCents < 50) {
    recommendations.push({
      id: 'finger-pressure-bias',
      title: 'Ampliar tolerancia de presión a ±50 cents',
      explanation: `Tu afinación media está +${avgCentsBias} cents arriba (muy común al presionar fuerte los trastes 1–3). Ampliar el margen evita falsos avisos mientras relajas la mano.`,
      patch: { pitchToleranceCents: 50, closeToleranceCents: 72 },
      impactTag: 'Afinación',
    });
  }

  const flaggedEvents = events.filter((e) => e.flaggedFalseError);
  if (flaggedEvents.length > 0) {
    const hasOctaveMiss = flaggedEvents.some((e) => Math.abs(Math.abs(e.detectedMidi - e.expectedMidi) - 12) <= 1);
    if (hasOctaveMiss && !profile.octaveHarmonicShield) {
      recommendations.push({
        id: 'enable-octave-shield',
        title: 'Activar Escudo de 2º Armónico',
        explanation:
          'Marcaste falsos errores causados por armónicos de octava en cuerdas graves (E/A/D). Activar el escudo corrige esto de inmediato.',
        patch: { octaveHarmonicShield: true },
        impactTag: 'Armónicos',
      });
    }

    const borderlineWrong = flaggedEvents.filter((e) => e.verdict === 'wrong' && e.clarity < 0.88);
    if (borderlineWrong.length > 0 && profile.minClarity < 0.84) {
      const raisedClarity = Math.min(0.86, Math.round((profile.minClarity + 0.06) * 100) / 100);
      recommendations.push({
        id: 'stricter-error-gate',
        title: `Exigir ${Math.round(raisedClarity * 100)}% de claridad antes de marcar error`,
        explanation: `Marcaste ${borderlineWrong.length} falso(s) error(es) en lecturas con claridad media. Exigir más certeza los convertirá en "?" sin penalizar.`,
        patch: { minClarity: raisedClarity, minStableFrames: Math.min(5, profile.minStableFrames + 1) },
        impactTag: 'Anti-falsos-errores',
      });
    }

    // Always provide a stability-guard recommendation when user flags a false error not explained above
    if (recommendations.length === 0 && profile.minStableFrames < 5) {
      const nextFrames = Math.min(5, profile.minStableFrames + 1);
      recommendations.push({
        id: 'increase-stability-frames',
        title: `Subir estabilidad anti-transiente a ${nextFrames} frames`,
        explanation: `Reportaste ${flaggedEvents.length} falso(s) error(es). Exigir ${nextFrames} lecturas estables consecutivas filtra resonancias simpáticas de cuerdas vecinas y cambios rápidos de dedo.`,
        patch: { minStableFrames: nextFrames },
        impactTag: 'Estabilidad',
      });
    }
  }

  return {
    totalEvaluated: events.length,
    correctCount,
    closeCount,
    uncertainCount,
    wrongCount,
    flaggedFalseErrors,
    accuracyPercent,
    avgTimingOffsetMs,
    avgCentsBias,
    recommendations,
  };
}
