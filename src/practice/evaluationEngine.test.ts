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
    brightnessRatio: 0.34,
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

describe('Anti-False-Error Evaluation Engine (Blues + Nu Metal + Pick)', () => {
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

  it('activates octave-harmonic shield for Drop C (C2 = 65.4 Hz) when 2nd harmonic C3 rings strongest', () => {
    const targetC2: ExpectedTarget = {
      kind: 'note',
      stepIndex: 0,
      label: 'Do2 · C6 T0 (Drop C)',
      midi: 36,
    };
    const harmonicReading = makeReading({
      frequency: midiToFrequency(48), // C3 (2nd harmonic of Drop C)
      midi: 48,
      nearestMidi: 48,
      noteName: 'C',
      noteNameEs: 'Do',
      octave: 3,
      clarity: 0.91,
    });
    const res = evaluateReading(harmonicReading, targetC2, profile);
    expect(res.verdict).toBe('correct');
    expect(res.octaveShieldTriggered).toBe(true);
  });

  it('evaluates pick-accent dynamics (strong accent vs soft stroke) honestly', () => {
    const accentTarget: ExpectedTarget = {
      kind: 'pick-accent',
      stepIndex: 0,
      label: 'La2 · ACENTO >',
      midi: 45,
      dynamicTarget: 'accent',
      baselineDb: -22,
    };

    const strongHit = makeReading({
      frequency: midiToFrequency(45),
      midi: 45,
      nearestMidi: 45,
      db: -16, // +6 dB above baseline
    });
    expect(evaluateReading(strongHit, accentTarget, profile).verdict).toBe('correct');

    const weakHit = makeReading({
      frequency: midiToFrequency(45),
      midi: 45,
      nearestMidi: 45,
      db: -23, // too soft for accent -> '~ close', never harsh wrong
    });
    expect(evaluateReading(weakHit, accentTarget, profile).verdict).toBe('close');
  });

  it('evaluates Nu Metal palm-mute damping vs open ring honestly', () => {
    const pmTarget: ExpectedTarget = {
      kind: 'palm-mute',
      stepIndex: 0,
      label: 'Re2 · PM',
      midi: 38,
      palmMuteExpected: true,
    };

    const tightMuted = makeReading({
      frequency: midiToFrequency(38),
      midi: 38,
      nearestMidi: 38,
      brightnessRatio: 0.16,
      clarity: 0.68, // palm mute slightly lowers clarity — still accepted!
    });
    expect(evaluateReading(tightMuted, pmTarget, profile).verdict).toBe('correct');

    const openRing = makeReading({
      frequency: midiToFrequency(38),
      midi: 38,
      nearestMidi: 38,
      brightnessRatio: 0.42, // too bright / unmuted -> '~ close' coaching hint
      clarity: 0.92,
    });
    expect(evaluateReading(openRing, pmTarget, profile).verdict).toBe('close');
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
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1000, db: -18, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1040, db: -19, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1060, db: -20, nearestMidi: 40 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1080, db: -21, nearestMidi: 40 }), profile)).toBe(true);

    stab.acknowledgeStepAdvance(40, 1080);
    for (let t = 1350; t <= 1800; t += 40) {
      expect(stab.shouldEvaluate(makeReading({ timestampMs: t, db: -26, nearestMidi: 40 }), profile)).toBe(false);
    }

    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1900, db: -17, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1940, db: -18, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1960, db: -19, nearestMidi: 45 }), profile)).toBe(false);
    expect(stab.shouldEvaluate(makeReading({ timestampMs: 1980, db: -20, nearestMidi: 45 }), profile)).toBe(true);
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
