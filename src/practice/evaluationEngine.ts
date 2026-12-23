import { centsBetween, midiToFrequency, midiToNoteInfo } from '../audio/musicTheory';
import type { PitchReading } from '../audio/pitchDetector';

export type ToleranceProfileId = 'principiante' | 'estandar' | 'estricto';
export type EvaluationVerdict = 'correct' | 'close' | 'uncertain' | 'wrong';

export interface CalibrationProfile {
  profileMode: ToleranceProfileId;
  pitchToleranceCents: number;
  closeToleranceCents: number;
  timingWindowMs: number;
  latencyOffsetMs: number;
  noiseFloorDb: number;
  minClarity: number;
  octaveHarmonicShield: boolean;
  minStableFrames: number;
}

export interface ExpectedTarget {
  kind: 'note' | 'chord' | 'pick-accent' | 'palm-mute';
  stepIndex: number;
  label: string;
  midi: number;
  chordPitchClasses?: number[];
  expectedTimeMs?: number;
  dynamicTarget?: 'soft' | 'accent';
  baselineDb?: number;
  palmMuteExpected?: boolean;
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
    noiseFloorDb: -62,
    minClarity: 0.72,
    octaveHarmonicShield: true,
    minStableFrames: 3,
  },
  estandar: {
    profileMode: 'estandar',
    pitchToleranceCents: 30,
    closeToleranceCents: 50,
    timingWindowMs: 150,
    latencyOffsetMs: 18,
    noiseFloorDb: -60,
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
    noiseFloorDb: -58,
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

  // Palm-muted bass notes naturally have slightly lower periodicity clarity than open rings;
  // allow 0.08 extra clarity forgiveness when palmMuteExpected is active.
  const effectiveMinClarity =
    target.kind === 'palm-mute' && target.palmMuteExpected
      ? Math.max(0.58, profile.minClarity - 0.1)
      : profile.minClarity;

  const expectedFreq = midiToFrequency(target.midi);
  const monophonicUsable = reading.hasSignal && reading.frequency > 0 && reading.clarity >= effectiveMinClarity;

  if (!monophonicUsable && !reading.polyphonicTargetMatch) {
    const reason =
      reading.db < profile.noiseFloorDb + 4
        ? 'Señal muy baja cerca del piso de ruido — no se penalizó.'
        : `Claridad insuficiente (${Math.round(reading.clarity * 100)}%, posible trasteo o ataque de púa) — marcado "?" sin error.`;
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

  let effectiveCents = monophonicUsable ? centsBetween(reading.frequency, expectedFreq) : 9999;
  let octaveShieldTriggered = false;
  let polyphonicRecovered = false;

  if (monophonicUsable && profile.octaveHarmonicShield && target.midi <= 46 && Math.abs(effectiveCents) > 600) {
    // Only protect genuine 2nd-harmonic upward lock on low bass strings (Drop C / Drop D / 6th E / 5th A)
    const upOctaveCents = centsBetween(reading.frequency, midiToFrequency(target.midi + 12));
    if (Math.abs(upOctaveCents) <= profile.closeToleranceCents) {
      effectiveCents = upOctaveCents;
      octaveShieldTriggered = true;
    }
  }

  if (reading.polyphonicTargetMatch && (!monophonicUsable || Math.abs(effectiveCents) > profile.pitchToleranceCents)) {
    effectiveCents = 0;
    polyphonicRecovered = true;
  }

  const roundedCents = Math.round(effectiveCents);
  const absCents = Math.abs(roundedCents);
  const resolvedMidi = polyphonicRecovered ? target.midi : reading.nearestMidi;
  const resolvedFreqHz = polyphonicRecovered
    ? Math.round(expectedFreq * 10) / 10
    : Math.round(reading.frequency * 10) / 10;
  const detectedInfo = midiToNoteInfo(resolvedMidi);
  const detectedLabel = `${detectedInfo.nameEs} (${detectedInfo.name}${detectedInfo.octave})`;

  if (absCents <= profile.pitchToleranceCents) {
    // 1. Check Pick Accent Dynamics if requested
    if (target.kind === 'pick-accent' && target.dynamicTarget && target.baselineDb !== undefined) {
      const deltaDb = reading.db - target.baselineDb;
      if (target.dynamicTarget === 'accent' && deltaDb < 2.2) {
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
          reasonEs: `Nota correcta, ataca la púa un poco más fuerte para marcar el acento (${reading.db.toFixed(1)} dB).`,
          octaveShieldTriggered,
        };
      }
      if (target.dynamicTarget === 'soft' && deltaDb > 4.5) {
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
          reasonEs: `Nota correcta, relaja la muñeca para un golpe suave (${reading.db.toFixed(1)} dB).`,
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
        reasonEs:
          target.dynamicTarget === 'accent'
            ? `Acento de púa firme (${reading.db.toFixed(1)} dB).`
            : `Golpe suave controlado (${reading.db.toFixed(1)} dB).`,
        octaveShieldTriggered,
      };
    }

    // 2. Check Palm Mute vs Open ring if requested
    if (target.kind === 'palm-mute' && target.palmMuteExpected !== undefined) {
      const isMutedAcoustic = reading.brightnessRatio <= 0.25;
      if (target.palmMuteExpected && !isMutedAcoustic) {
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
          reasonEs: 'Nota correcta, pero sonó abierta: apoya el canto de la palma justo sobre el puente.',
          octaveShieldTriggered,
        };
      }
      if (!target.palmMuteExpected && reading.brightnessRatio < 0.14) {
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
          reasonEs: 'Nota correcta, levanta un poco la palma para dejarla abrir en el acento.',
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
        reasonEs: target.palmMuteExpected
          ? 'Palm Mute limpio y apretado.'
          : 'Nota abierta con buena resonancia.',
        octaveShieldTriggered,
      };
    }

    // 3. Check Timing in Play-Along mode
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

    const techniqueReason = polyphonicRecovered
      ? 'Nota correcta (detectada sin necesidad de apagar la cuerda anterior).'
      : octaveShieldTriggered
        ? 'Nota correcta (escudo de 2º armónico evitó falso error en cuerda grave).'
        : reading.clarity < 0.8
          ? 'Nota correcta, pero con ligero trasteo — acerca el dedo justo detrás de la varilla derecha del traste.'
          : roundedCents >= 14
            ? `Nota correcta, algo tensa (+${roundedCents}¢) — relaja un poco la presión del dedo y evita jalar la cuerda.`
            : 'Nota limpia y dentro de afinación.';

    return {
      timestampMs: now,
      stepIndex: target.stepIndex,
      expectedLabel: target.label,
      expectedMidi: target.midi,
      detectedLabel,
      detectedMidi: resolvedMidi,
      detectedFreqHz: resolvedFreqHz,
      clarity: polyphonicRecovered ? Math.max(reading.clarity, 0.85) : reading.clarity,
      db: Math.round(reading.db * 10) / 10,
      centsOff: roundedCents,
      timingOffsetMs,
      verdict: 'correct',
      reasonEs: techniqueReason,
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
      if (val >= 0.34) matchedTones++;
    } else {
      otherEnergy += val;
    }
  }

  const avgTarget = targetEnergy / Math.max(1, pcs.length);
  const avgOther = otherEnergy / Math.max(1, 12 - pcs.length);
  const ratio = avgTarget / Math.max(0.08, avgOther);
  const detectedRootPc = ((reading.nearestMidi % 12) + 12) % 12;
  const rootMatches = reading.frequency > 0 && pcs.includes(detectedRootPc);
  const minTones = Math.min(2, pcs.length);

  if ((matchedTones >= minTones && ratio >= 1.3) || (rootMatches && matchedTones >= minTones)) {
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
        : `Acorde ${target.label} limpio (${matchedTones} notas detectadas).`,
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
    reasonEs: 'Rasgueo complejo o cuerda apagada — marcado "?" para evitar falso error.',
    octaveShieldTriggered: false,
  };
}

export class LiveNoteStabilizer {
  private lastMidi = -1;
  private stableCount = 0;
  private polyStableCount = 0;
  private lastTriggerAt = 0;
  private attackStartedAt = 0;
  private prevDb = -100;
  private envelopeDb = -100;
  private latchedMidi: number | null = null;
  private suppressedTailMidi: number | null = null;
  private recentTails: Array<{ midi: number; expiresAt: number }> = [];
  private peakClaritySinceLatch = 0;
  private clarityDippedSinceLatch = false;

  reset(): void {
    this.lastMidi = -1;
    this.stableCount = 0;
    this.polyStableCount = 0;
    this.lastTriggerAt = 0;
    this.attackStartedAt = 0;
    this.prevDb = -100;
    this.envelopeDb = -100;
    this.latchedMidi = null;
    this.suppressedTailMidi = null;
    this.recentTails = [];
    this.peakClaritySinceLatch = 0;
    this.clarityDippedSinceLatch = false;
  }

  getSuppressedMidi(): number | null {
    return (
      this.suppressedTailMidi ??
      this.latchedMidi ??
      (this.recentTails.length > 0 ? this.recentTails[this.recentTails.length - 1].midi : null)
    );
  }

  acknowledgeStepAdvance(previousMidi: number, nowMs: number): void {
    this.suppressedTailMidi = previousMidi;
    this.latchedMidi = previousMidi;
    this.stableCount = 0;
    this.polyStableCount = 0;
    this.lastTriggerAt = nowMs;
    this.peakClaritySinceLatch = 0.9;
    this.clarityDippedSinceLatch = false;
    this.recentTails = [
      ...this.recentTails.filter((t) => t.midi !== previousMidi && t.expiresAt > nowMs).slice(-1),
      { midi: previousMidi, expiresAt: nowMs + 1400 },
    ];
  }

  shouldEvaluate(
    reading: PitchReading,
    profile: CalibrationProfile,
    minIntervalMs = 210,
    expectedMidi?: number,
  ): boolean {
    const now = reading.timestampMs;
    const effectiveRecentDb = reading.recentDb ?? reading.db;
    const dbJump = reading.db - this.prevDb;
    this.prevDb = reading.db;

    if (this.recentTails.length > 0) {
      this.recentTails = this.recentTails.filter((t) => t.expiresAt > now);
    }

    if (!reading.hasSignal || (reading.db < profile.noiseFloorDb && effectiveRecentDb < profile.noiseFloorDb)) {
      this.stableCount = 0;
      this.polyStableCount = 0;
      this.lastMidi = -1;
      this.latchedMidi = null;
      this.suppressedTailMidi = null;
      this.recentTails = [];
      this.envelopeDb = -100;
      this.peakClaritySinceLatch = 0;
      this.clarityDippedSinceLatch = false;
      return false;
    }

    const aboveFloor = effectiveRecentDb > profile.noiseFloorDb + 3 || reading.db > profile.noiseFloorDb + 3;
    const canUnlockLatch = this.latchedMidi === null || now - this.lastTriggerAt >= Math.min(85, minIntervalMs * 0.7);

    // Track brief clarity dip when pick/thumb contacts an already-vibrating string
    if (this.latchedMidi !== null) {
      if (reading.clarity > this.peakClaritySinceLatch) {
        this.peakClaritySinceLatch = reading.clarity;
      }
      if (
        now - this.lastTriggerAt >= Math.min(75, minIntervalMs * 0.55) &&
        reading.clarity < Math.max(0.58, this.peakClaritySinceLatch - 0.14)
      ) {
        this.clarityDippedSinceLatch = true;
      }
    }

    const legacyJump = dbJump >= 4.2;
    const subFrameJump = canUnlockLatch && reading.onsetDbDelta !== undefined && reading.onsetDbDelta >= 2.8;
    const envelopeJump =
      canUnlockLatch &&
      reading.recentDb !== undefined &&
      this.envelopeDb > -95 &&
      reading.recentDb - this.envelopeDb >= 2.6 &&
      (reading.onsetDbDelta ?? 0) >= 1.0;
    const hfTransient =
      canUnlockLatch &&
      reading.transientFlux !== undefined &&
      reading.transientFlux >= 0.08 &&
      (reading.onsetDbDelta ?? 0) >= 1.2;
    const clarityReAttack =
      this.latchedMidi !== null &&
      this.clarityDippedSinceLatch &&
      now - this.lastTriggerAt >= minIntervalMs &&
      reading.clarity >= profile.minClarity &&
      (reading.onsetDbDelta ?? 0) >= -0.4 &&
      (expectedMidi === undefined || reading.nearestMidi === expectedMidi);

    const isFreshPluck = aboveFloor && (legacyJump || subFrameJump || envelopeJump || hfTransient || clarityReAttack);

    if (this.envelopeDb <= -95 || effectiveRecentDb > this.envelopeDb) {
      this.envelopeDb = effectiveRecentDb;
    } else {
      this.envelopeDb = this.envelopeDb * 0.85 + effectiveRecentDb * 0.15;
    }

    if (isFreshPluck) {
      this.attackStartedAt = clarityReAttack ? now - 30 : now;
      this.stableCount = 0;
      this.polyStableCount = 0;
      this.latchedMidi = null;
      this.suppressedTailMidi = null;
      this.clarityDippedSinceLatch = false;
      this.peakClaritySinceLatch = reading.clarity;
    }

    const attackMaskMs = reading.onsetDbDelta !== undefined ? 16 : 28;
    if (now - this.attackStartedAt < attackMaskMs) {
      return false;
    }

    if (now - this.lastTriggerAt < minIntervalMs) {
      return false;
    }

    // Polyphonic ring-through path: target note clearly enters while previous string is still ringing
    if (
      expectedMidi !== undefined &&
      expectedMidi > 0 &&
      expectedMidi !== this.suppressedTailMidi &&
      expectedMidi !== this.latchedMidi &&
      reading.polyphonicTargetMatch
    ) {
      this.polyStableCount++;
      if (this.polyStableCount >= 2) {
        this.lastTriggerAt = now;
        this.stableCount = 0;
        this.polyStableCount = 0;
        this.latchedMidi = expectedMidi;
        this.suppressedTailMidi = null;
        this.peakClaritySinceLatch = reading.clarity;
        this.clarityDippedSinceLatch = false;
        return true;
      }
    } else {
      this.polyStableCount = 0;
    }

    const currentMidi = reading.nearestMidi;
    const isRecentOldTail =
      expectedMidi !== undefined &&
      currentMidi !== expectedMidi &&
      this.recentTails.some((t) => t.midi === currentMidi);

    if (
      currentMidi > 0 &&
      (currentMidi === this.suppressedTailMidi || currentMidi === this.latchedMidi || isRecentOldTail)
    ) {
      return false;
    }

    if (currentMidi > 0 && currentMidi !== this.suppressedTailMidi) {
      this.suppressedTailMidi = null;
    }

    if (currentMidi === this.lastMidi && currentMidi > 0) {
      this.stableCount++;
    } else {
      this.lastMidi = currentMidi;
      this.stableCount = 1;
    }

    const requiredFrames =
      expectedMidi !== undefined && currentMidi === expectedMidi && reading.clarity >= profile.minClarity
        ? Math.max(2, profile.minStableFrames - 1)
        : profile.minStableFrames;

    if (this.stableCount >= requiredFrames) {
      this.lastTriggerAt = now;
      this.stableCount = 0;
      this.polyStableCount = 0;
      this.latchedMidi = currentMidi;
      this.peakClaritySinceLatch = reading.clarity;
      this.clarityDippedSinceLatch = false;
      return true;
    }

    return false;
  }
}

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
        explanation: `Tus notas llegan en promedio ${avgTimingOffsetMs > 0 ? `+${avgTimingOffsetMs}` : avgTimingOffsetMs} ms respecto al pulso.`,
        patch: { latencyOffsetMs: suggestedOffset },
        impactTag: 'TIEMPO',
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
        explanation: `Hubo ${uncertainCount} lecturas dudosas cerca del zumbido de pastilla. Subir el piso evita disparos fantasma.`,
        patch: { noiseFloorDb: nextFloor },
        impactTag: 'SEÑAL',
      });
    } else if (profile.minClarity > 0.66) {
      recommendations.push({
        id: 'relax-clarity',
        title: 'Suavizar umbral de claridad (66%)',
        explanation: `Hubo ${uncertainCount} lecturas "?" (común en palm mute o Drop D/C). Bajar exigencia da mayor fluidez.`,
        patch: { minClarity: 0.66 },
        impactTag: 'SENSIBILIDAD',
      });
    }
  }

  if (avgCentsBias !== null && avgCentsBias >= 24 && profile.pitchToleranceCents < 50) {
    recommendations.push({
      id: 'finger-pressure-bias',
      title: 'Ampliar tolerancia de presión a ±50 cents',
      explanation: `Afinación media +${avgCentsBias}¢ arriba (típico al presionar fuerte en trastes 1–3).`,
      patch: { pitchToleranceCents: 50, closeToleranceCents: 72 },
      impactTag: 'AFINACIÓN',
    });
  }

  const flaggedEvents = events.filter((e) => e.flaggedFalseError);
  if (flaggedEvents.length > 0) {
    const hasOctaveMiss = flaggedEvents.some((e) => Math.abs(Math.abs(e.detectedMidi - e.expectedMidi) - 12) <= 1);
    if (hasOctaveMiss && !profile.octaveHarmonicShield) {
      recommendations.push({
        id: 'enable-octave-shield',
        title: 'Activar Escudo de 2º Armónico',
        explanation: 'Marcaste falsos errores por armónicos de octava en cuerdas graves (Drop D / Drop C / Mi).',
        patch: { octaveHarmonicShield: true },
        impactTag: 'ARMÓNICOS',
      });
    }

    const borderlineWrong = flaggedEvents.filter((e) => e.verdict === 'wrong' && e.clarity < 0.88);
    if (borderlineWrong.length > 0 && profile.minClarity < 0.84) {
      const raisedClarity = Math.min(0.86, Math.round((profile.minClarity + 0.06) * 100) / 100);
      recommendations.push({
        id: 'stricter-error-gate',
        title: `Exigir ${Math.round(raisedClarity * 100)}% de claridad antes de marcar error`,
        explanation: `Marcaste ${borderlineWrong.length} falso(s) error(es) en lecturas con claridad media.`,
        patch: { minClarity: raisedClarity, minStableFrames: Math.min(5, profile.minStableFrames + 1) },
        impactTag: 'ANTI-ERROR',
      });
    }

    if (recommendations.length === 0 && profile.minStableFrames < 5) {
      const nextFrames = Math.min(5, profile.minStableFrames + 1);
      recommendations.push({
        id: 'increase-stability-frames',
        title: `Subir estabilidad anti-transiente a ${nextFrames} frames`,
        explanation: `Reportaste ${flaggedEvents.length} falso(s) error(es). Más frames consecutivos filtran resonancias de cuerdas vecinas.`,
        patch: { minStableFrames: nextFrames },
        impactTag: 'ESTABILIDAD',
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
