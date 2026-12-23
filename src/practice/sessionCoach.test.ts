import { describe, expect, it } from 'vitest';
import { midiToFrequency, midiToNoteInfo } from '../audio/musicTheory';
import { PRACTICE_EXERCISES } from './exercises';
import { analyzePracticeTake, type CapturedTakeNote } from './sessionCoach';

function makeNote(midi: number, timestampMs: number, overrides?: Partial<CapturedTakeNote>): CapturedTakeNote {
  const info = midiToNoteInfo(midi);
  return {
    midi,
    noteName: info.name,
    noteNameEs: info.nameEs,
    octave: info.octave,
    frequency: Math.round(midiToFrequency(midi) * 10) / 10,
    cents: 2,
    clarity: 0.92,
    db: -18,
    brightnessRatio: 0.35,
    timestampMs,
    ...overrides,
  };
}

describe('Session Coach Full-Take Analyzer (Escucharme)', () => {
  const spiderEx = PRACTICE_EXERCISES[0];

  it('scores a clean complete take as great even with an extra warm-up note before starting', () => {
    // 1 extra warm-up pluck + exact sequence of spiderEx at steady 75 BPM (800ms apart)
    const notes: CapturedTakeNote[] = [
      makeNote(64, 500), // stray warmup note
      ...spiderEx.steps.map((st, idx) => makeNote(st.midi, 1400 + idx * 800)),
    ];

    const report = analyzePracticeTake(notes, spiderEx, 12, spiderEx.defaultBpm);
    expect(report.verdictLevel).toBe('great');
    expect(report.matchedSteps).toBe(spiderEx.steps.length);
    expect(report.coveragePct).toBe(100);
    expect(report.estimatedBpm).toBeGreaterThanOrEqual(70);
    expect(report.estimatedBpm).toBeLessThanOrEqual(80);
    expect(report.strengthsEs.length).toBeGreaterThan(0);
  });

  it('identifies a specific wrong fret honestly and suggests the exact fret correction', () => {
    const notes: CapturedTakeNote[] = spiderEx.steps.map((st, idx) =>
      makeNote(idx === 2 ? st.midi + 1 : st.midi, 1000 + idx * 750),
    );

    const report = analyzePracticeTake(notes, spiderEx, 8, spiderEx.defaultBpm);
    const step3 = report.stepComparisons[2];
    expect(step3.status).toBe('wrong');
    expect(step3.semitoneDiff).toBe(1);
    expect(report.improvementsEs.some((msg) => msg.includes('Paso #3') && msg.includes('baja 1 traste'))).toBe(true);
  });

  it('detects free practice honestly instead of falsely failing the user on the exercise', () => {
    // User plays unrelated high melody notes freely
    const freeMidis = [64, 67, 69, 71, 72, 69, 67, 64];
    const notes = freeMidis.map((m, idx) => makeNote(m, 1000 + idx * 600, { cents: 24, clarity: 0.72 }));

    const report = analyzePracticeTake(notes, spiderEx, 6, spiderEx.defaultBpm);
    expect(report.verdictLevel).toBe('free-practice');
    expect(report.headlineEs).toContain('Práctica libre');
    // Still gives genuine technique coaching on buzz & excess finger pressure!
    expect(report.improvementsEs.some((msg) => msg.includes('trasteo'))).toBe(true);
    expect(report.improvementsEs.some((msg) => msg.includes('agudas'))).toBe(true);
  });
});
