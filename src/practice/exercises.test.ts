import { describe, expect, it } from 'vitest';
import { GUITAR_TUNINGS } from '../audio/musicTheory';
import { AMP_PRESETS } from '../audio/presets';
import { PRACTICE_EXERCISES } from './exercises';

describe('24-Exercise Curriculum Integrity (Púa · Blues · Nu Metal)', () => {
  it('contains exactly 24 balanced exercises (8 Púa, 8 Blues, 8 Nu Metal)', () => {
    expect(PRACTICE_EXERCISES.length).toBe(24);
    expect(PRACTICE_EXERCISES.filter((e) => e.track === 'Púa').length).toBe(8);
    expect(PRACTICE_EXERCISES.filter((e) => e.track === 'Blues').length).toBe(8);
    expect(PRACTICE_EXERCISES.filter((e) => e.track === 'Nu Metal').length).toBe(8);
  });

  it('references valid amp presets, tunings, and playable guitar MIDI range on every step', () => {
    const presetIds = new Set(AMP_PRESETS.map((p) => p.id));
    const tuningIds = new Set(GUITAR_TUNINGS.map((t) => t.id));
    const ids = new Set<string>();

    for (const ex of PRACTICE_EXERCISES) {
      expect(ids.has(ex.id)).toBe(false);
      ids.add(ex.id);
      expect(presetIds.has(ex.recommendedPresetId)).toBe(true);
      expect(tuningIds.has(ex.recommendedTuning)).toBe(true);
      expect(ex.steps.length).toBeGreaterThanOrEqual(8);
      for (const st of ex.steps) {
        expect(st.midi).toBeGreaterThanOrEqual(36); // C2 (Drop C)
        expect(st.midi).toBeLessThanOrEqual(84);
      }
    }
  });
});
