import { describe, expect, it } from 'vitest';
import { GUITAR_TUNINGS, midiToFrequency } from '../audio/musicTheory';
import { GuitarPitchAnalyzer, type PitchReading } from '../audio/pitchDetector';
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

  it('detects re-plucking the exact same note over sustain without muting to silence (↓ ↑)', () => {
    const sr = 44100;
    const analyzer = new GuitarPitchAnalyzer(4096);
    const stab = new LiveNoteStabilizer();
    const tuning = GUITAR_TUNINGS[0];

    // Synthesize 1.1s of E2: pluck #1 at t=0.05s, continuous decay, re-pluck #2 at t=0.50s (NO silence!)
    const totalSamples = Math.floor(sr * 1.1);
    const audio = new Float32Array(totalSamples);
    const f0 = midiToFrequency(40);
    const pluck1At = Math.floor(sr * 0.05);
    const pluck2At = Math.floor(sr * 0.5);

    for (let i = 0; i < totalSamples; i++) {
      let s = 0;
      if (i >= pluck1At) {
        const dt = (i - pluck1At) / sr;
        const env = 0.28 * Math.exp(-dt * 2.2);
        s += env * (Math.sin(2 * Math.PI * f0 * dt) + 0.55 * Math.sin(4 * Math.PI * f0 * dt) + 0.25 * Math.sin(6 * Math.PI * f0 * dt));
      }
      if (i >= pluck2At) {
        const dt2 = (i - pluck2At) / sr;
        const env2 = 0.34 * Math.exp(-dt2 * 2.2);
        // Re-attack replaces string energy with fresh harmonic richness
        s =
          env2 *
          (Math.sin(2 * Math.PI * f0 * dt2) +
            0.7 * Math.sin(4 * Math.PI * f0 * dt2) +
            0.35 * Math.sin(6 * Math.PI * f0 * dt2));
      }
      audio[i] = s;
    }

    const triggers: number[] = [];
    const hop = Math.round(sr / 60); // 60fps requestAnimationFrame
    for (let end = 4096; end < totalSamples; end += hop) {
      const frame = audio.subarray(end - 4096, end);
      const reading = analyzer.analyzeBuffer(frame, sr, tuning, profile.noiseFloorDb, 440, 40, stab.getSuppressedMidi());
      reading.timestampMs = Math.round((end / sr) * 1000);
      if (stab.shouldEvaluate(reading, profile, 140, 40)) {
        const verdict = evaluateReading(reading, targetE2, profile);
        expect(verdict.verdict).toBe('correct');
        triggers.push(reading.timestampMs);
        stab.acknowledgeStepAdvance(40, reading.timestampMs);
      }
    }

    // Must trigger exactly once for pluck #1 (~100-220ms) and once for re-pluck #2 (~540-680ms), zero spam during decay!
    expect(triggers.length).toBe(2);
    expect(triggers[0]).toBeGreaterThanOrEqual(80);
    expect(triggers[0]).toBeLessThan(300);
    expect(triggers[1]).toBeGreaterThanOrEqual(520);
    expect(triggers[1]).toBeLessThan(720);
  });

  it('recognizes crossing strings (6ª E2 -> 5ª A2 -> 4ª D3) while previous strings keep ringing simultaneously', () => {
    const sr = 44100;
    const analyzer = new GuitarPitchAnalyzer(4096);
    const stab = new LiveNoteStabilizer();
    const tuning = GUITAR_TUNINGS[0];

    const steps = [
      { midi: 40, label: 'Mi2 · C6 T0', onsetSec: 0.04 },
      { midi: 45, label: 'La2 · C5 T0', onsetSec: 0.42 },
      { midi: 50, label: 'Re3 · C4 T0', onsetSec: 0.80 },
    ];

    const totalSamples = Math.floor(sr * 1.25);
    const audio = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      let s = 0;
      for (const st of steps) {
        const start = Math.floor(sr * st.onsetSec);
        if (i >= start) {
          const dt = (i - start) / sr;
          const f = midiToFrequency(st.midi);
          // Strings keep ringing smoothly (slow decay, NEVER muted!)
          const env = 0.25 * Math.exp(-dt * 1.1);
          s += env * (Math.sin(2 * Math.PI * f * dt) + 0.55 * Math.sin(4 * Math.PI * f * dt) + 0.28 * Math.sin(6 * Math.PI * f * dt));
        }
      }
      audio[i] = s;
    }

    let stepIdx = 0;
    const verdicts: string[] = [];
    const hop = Math.round(sr / 60);

    for (let end = 4096; end < totalSamples && stepIdx < steps.length; end += hop) {
      const cur = steps[stepIdx];
      const frame = audio.subarray(end - 4096, end);
      const reading = analyzer.analyzeBuffer(
        frame,
        sr,
        tuning,
        profile.noiseFloorDb,
        440,
        cur.midi,
        stab.getSuppressedMidi(),
      );
      reading.timestampMs = Math.round((end / sr) * 1000);

      if (stab.shouldEvaluate(reading, profile, 140, cur.midi)) {
        const res = evaluateReading(
          reading,
          { kind: 'note', stepIndex: stepIdx, label: cur.label, midi: cur.midi },
          profile,
        );
        verdicts.push(`${cur.midi}:${res.verdict}`);
        if (res.verdict === 'correct' || res.verdict === 'close') {
          stab.acknowledgeStepAdvance(cur.midi, reading.timestampMs);
          stepIdx++;
        }
      }
    }

    expect(stepIdx).toBe(3);
    expect(verdicts).toEqual(['40:correct', '45:correct', '50:correct']);
  });

  it('rejects a wrong adjacent fret (Bb2 instead of A2) and ignores decaying harmonics of a ringing bass string', () => {
    const sr = 44100;
    const analyzer = new GuitarPitchAnalyzer(4096);
    const tuning = GUITAR_TUNINGS[0];
    const buf = new Float32Array(4096);

    // Case A: E2 ringing + WRONG fret Bb2 (MIDI 46) played when expecting A2 (MIDI 45)
    const fE2 = midiToFrequency(40);
    const fBb2 = midiToFrequency(46);
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const bbEnv = i > 1800 ? 0.28 : 0;
      buf[i] =
        0.22 * (Math.sin(2 * Math.PI * fE2 * t) + 0.5 * Math.sin(4 * Math.PI * fE2 * t)) +
        bbEnv * (Math.sin(2 * Math.PI * fBb2 * t) + 0.55 * Math.sin(4 * Math.PI * fBb2 * t) + 0.3 * Math.sin(6 * Math.PI * fBb2 * t));
    }
    const wrongFretReading = analyzer.analyzeBuffer(buf, sr, tuning, profile.noiseFloorDb, 440, 45, 40);
    expect(wrongFretReading.polyphonicTargetMatch).toBe(false);

    // Case B: E2 decaying alone with strong 3rd harmonic (B3 = MIDI 59) — must NOT falsely trigger B3!
    const fB3 = midiToFrequency(59);
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const decay = 0.25 * Math.exp(-t * 2.5);
      buf[i] = decay * (Math.sin(2 * Math.PI * fE2 * t) + 0.45 * Math.sin(4 * Math.PI * fE2 * t) + 0.25 * Math.sin(2 * Math.PI * fB3 * t));
    }
    const harmonicBleedReading = analyzer.analyzeBuffer(buf, sr, tuning, profile.noiseFloorDb, 440, 59, 40);
    expect(harmonicBleedReading.polyphonicTargetMatch).toBe(false);
  });

  it('never accepts a wrong lower-octave string (E2 when E3 is expected) or a clear wrong note as correct', () => {
    const targetE3: ExpectedTarget = {
      kind: 'note',
      stepIndex: 0,
      label: 'Mi3 · C4 T2',
      midi: 52,
    };
    const playedE2 = makeReading({
      frequency: midiToFrequency(40),
      midi: 40,
      nearestMidi: 40,
      noteName: 'E',
      noteNameEs: 'Mi',
      octave: 2,
      clarity: 0.94,
    });
    const res = evaluateReading(playedE2, targetE3, profile);
    expect(res.verdict).toBe('wrong');

    // Clear wrong note G2 (43) when expecting A2 (45) with NO suppressed previous string must NOT polyphonic-match
    const sr = 44100;
    const analyzer = new GuitarPitchAnalyzer(4096);
    const buf = new Float32Array(4096);
    const fG2 = midiToFrequency(43);
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      buf[i] = 0.28 * (Math.sin(2 * Math.PI * fG2 * t) + 0.5 * Math.sin(4 * Math.PI * fG2 * t));
    }
    const wrongReading = analyzer.analyzeBuffer(buf, sr, GUITAR_TUNINGS[0], profile.noiseFloorDb, 440, 45, null);
    expect(wrongReading.polyphonicTargetMatch).toBe(false);
    expect(wrongReading.nearestMidi).toBe(43);
    const evalWrong = evaluateReading(wrongReading, { kind: 'note', stepIndex: 0, label: 'La2', midi: 45 }, profile);
    expect(evalWrong.verdict).toBe('wrong');
  });
});
