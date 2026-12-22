import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../audio/musicTheory';
import type { PitchReading } from '../audio/pitchDetector';
import {
  analyzeFalseErrorAudit,
  CALIBRATION_PRESETS,
  evaluateReading,
  LiveNoteStabilizer,
  type AuditEvent,
  type ExpectedTarget,
} from './evaluationEngine';

function makeReading(overrides: Partial<PitchReading>): PitchReading {
  return {
    hasSignal: true,
    rms: 0.15,
    db: -18,
    frequency: midiToFrequency(40),
    clarity: 0.94,
    midi: 40,
    nearestMidi: 40,
    noteName: 'E',
    noteNameEs: 'Mi',
    octave: 2,
    cents: 0,
    closestString: null,
    chroma: new Float32Array(12),
    timestampMs: 1000,
    ...overrides,
  };
}

describe('Anti-False-Error Evaluation Engine', () => {
  const profile = CALIBRATION_PRESETS.principiante;
  const targetE2: ExpectedTarget = {
    kind: 'note',
    stepIndex: 0,
    label: 'Mi2 · C6 T0',
    midi: 40,
  };

  it('marks low-clarity fret buzz as uncertain (?) instead of wrong (X)', () => {
    const buzzReading = makeReading({
      frequency: midiToFrequency(41),
      nearestMidi: 41,
      clarity: 0.58,
    });
    const res = evaluateReading(buzzReading, targetE2, profile);
    expect(res.verdict).toBe('uncertain');
  });

  it('activates octave-harmonic shield for 2nd-harmonic E3 when playing low E2 string', () => {
    const harmonicReading = makeReading({
      frequency: midiToFrequency(52),
      midi: 52,
      nearestMidi: 52,
      octave: 3,
      clarity: 0.92,
    });
    const res = evaluateReading(harmonicReading, targetE2, profile);
    expect(res.verdict).toBe('correct');
    expect(res.octaveShieldTriggered).toBe(true);
  });

  it('treats mild beginner finger pressure (+35 cents) as correct/close rather than wrong', () => {
    const slightlySharpHz = midiToFrequency(40) * Math.pow(2, 35 / 1200);
    const reading = makeReading({
      frequency: slightlySharpHz,
      midi: 40.35,
      nearestMidi: 40,
      cents: 35,
      clarity: 0.91,
    });
    const res = evaluateReading(reading, targetE2, profile);
    expect(res.verdict).toBe('correct');
  });

  it('confirms a clear wrong fret with helpful semitone hint', () => {
    const wrongReading = makeReading({
      frequency: midiToFrequency(42),
      midi: 42,
      nearestMidi: 42,
      noteName: 'F#',
      noteNameEs: 'Fa#',
      clarity: 0.95,
    });
    const res = evaluateReading(wrongReading, targetE2, profile);
    expect(res.verdict).toBe('wrong');
    expect(res.reasonEs).toContain('2 trastes muy agudo');
  });

  it('ignores decaying sustain tail after advancing step and prevents duplicate spam on held note', () => {
    const stab = new LiveNoteStabilizer();
    // Initial pluck of E2 (MIDI 40)
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1000, db: -18, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1040, db: -19, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1060, db: -20, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1080, db: -21, nearestMidi: 40 }), profile)).toBe(true);

    // Step advances to A2 (MIDI 45); decaying E2 tail must NOT fire false errors!
    stab.acknowledgeStepAdvance(40, 1080);
    for (let t = 1350; t <= 1800; t += 40) {
      expect(stab.shouldEvaluate(makeReading({ timestampMs: t, db: -26, nearestMidi: 40 }), profile)).toBe(false);
    }

    // Playing a new note A2 (MIDI 45) fires ONCE, then latches so sustain does not duplicate
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1900, db: -17, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1940, db: -18, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1960, db: -19, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1980, db: -20, nearestMidi: 45 }), profile)).toBe(true);
    // Still ringing A2 should NOT re-fire
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 2300, db: -24, nearestMidi: 45 }), profile)).toBe(false);
  });

  it('audits systematic latency drift and user-flagged false errors with concrete 1-click fixes', () => {
    const events: AuditEvent[] = [
      {
        id: '1',
        timestampMs: 1000,
        stepIndex: 0,
        expectedLabel: 'Mi2',
        expectedMidi: 40,
        detectedLabel: 'Mi2',
        detectedMidi: 40,
        detectedFreqHz: 82.4,
        clarity: 0.92,
        db: -20,
        centsOff: 5,
        timingOffsetMs: 65,
        verdict: 'correct',
        reasonEs: 'ok',
        octaveShieldTriggered: false,
        flaggedFalseError: false,
      },
      {
        id: '2',
        timestampMs: 2000,
        stepIndex: 1,
        expectedLabel: 'La2',
        expectedMidi: 45,
        detectedLabel: 'La2',
        detectedMidi: 45,
        detectedFreqHz: 110,
        clarity: 0.91,
        db: -20,
        centsOff: 6,
        timingOffsetMs: 75,
        verdict: 'correct',
        reasonEs: 'ok',
        octaveShieldTriggered: false,
        flaggedFalseError: false,
      },
      {
        id: '3',
        timestampMs: 3000,
        stepIndex: 2,
        expectedLabel: 'Re3',
        expectedMidi: 50,
        detectedLabel: 'Do#3',
        detectedMidi: 49,
        detectedFreqHz: 138.6,
        clarity: 0.79,
        db: -24,
        centsOff: -100,
        timingOffsetMs: 70,
        verdict: 'wrong',
        reasonEs: 'wrong',
        octaveShieldTriggered: false,
        flaggedFalseError: true,
      },
    ];

    const summary = analyzeFalseErrorAudit(events, profile);
    expect(summary.flaggedFalseErrors).toBe(1);
    expect(summary.avgTimingOffsetMs).toBe(70);
    expect(summary.recommendations.some((r) => r.id === 'latency-drift')).toBe(true);
    expect(summary.recommendations.some((r) => r.id === 'stricter-error-gate')).toBe(true);
  });
});
