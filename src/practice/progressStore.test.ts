import { describe, expect, it } from 'vitest';
import {
  BEGINNER_CHORDS,
  computeZoomWindow,
  describeFretLandmark,
  FINGER_LABELS_ES,
  GUITAR_SCALES,
  physicalFretRatio,
  shouldDefaultFullGuitar,
} from '../audio/musicTheory';
import {
  getChordChangeLevelLabel,
  ONE_MINUTE_PAIRS,
  STRUMMING_PATTERNS,
} from './chordTrainersData';
import {
  addPracticeSeconds,
  formatSessionTime,
  recordChordChangeBest,
  type PracticeProgressState,
} from './progressStore';

describe('Daily Session Timer, Chord/Scale Guide, 22-Fret Geometry & Trainers', () => {
  it('formats session timer cleanly as MM:SS', () => {
    expect(formatSessionTime(0)).toBe('00:00');
    expect(formatSessionTime(65)).toBe('01:05');
    expect(formatSessionTime(900)).toBe('15:00');
  });

  it('accumulates daily practice seconds and credits streak after 60s', () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const base: PracticeProgressState = {
      byExercise: {},
      bestChangesByPair: {},
      streakDays: 0,
      lastActiveDate: null,
      dailyCompletedIds: [],
      dailyDate: iso,
      dailyPracticeSec: 55,
      dailyGoalMin: 15,
    };

    const next = addPracticeSeconds(base, 10);
    expect(next.dailyPracticeSec).toBe(65);
    expect(next.streakDays).toBe(1);
    expect(next.lastActiveDate).toBe(iso);

    // Best 1-minute chord change record only updates on higher score
    const best1 = recordChordChangeBest(next, 'E7__A7', 32);
    expect(best1.bestChangesByPair['E7__A7']).toBe(32);
    const best2 = recordChordChangeBest(best1, 'E7__A7', 24);
    expect(best2.bestChangesByPair['E7__A7']).toBe(32);
  });

  it('provides complete Blues chords, Drop D/C power chords, finger names, and scales', () => {
    for (const id of ['E7', 'A7', 'B7', 'Am', 'Dm', 'D5Drop', 'F5Drop', 'G5Drop', 'C5DropC', 'Eb5DropC', 'F5DropC']) {
      expect(BEGINNER_CHORDS[id]).toBeDefined();
      expect(BEGINNER_CHORDS[id].frets).toHaveLength(6);
    }
    expect(GUITAR_SCALES.length).toBeGreaterThanOrEqual(5);
    expect(FINGER_LABELS_ES[1].short).toBe('Índice');
    expect(FINGER_LABELS_ES[4].short).toBe('Meñique');
  });

  it('matches real 22-fret 12-TET spacing and chooses Cerca vs Completa accurately', () => {
    expect(physicalFretRatio(0)).toBe(0);
    expect(physicalFretRatio(22)).toBeCloseTo(1, 5);
    expect(physicalFretRatio(12)).toBeGreaterThan(0.69);
    expect(physicalFretRatio(12)).toBeLessThan(0.7);
    const w1 = physicalFretRatio(1) - physicalFretRatio(0);
    const w13 = physicalFretRatio(13) - physicalFretRatio(12);
    expect(w13 / w1).toBeCloseTo(0.5, 4);

    expect(shouldDefaultFullGuitar(1, 4, false)).toBe(false);
    expect(shouldDefaultFullGuitar(5, 8, false)).toBe(false);
    expect(shouldDefaultFullGuitar(1, 8, true)).toBe(true);
    expect(shouldDefaultFullGuitar(8, 10, false)).toBe(true);

    expect(computeZoomWindow(1, 5, true)).toEqual({ startFret: 1, endFret: 7, showOpenLane: true });
    expect(computeZoomWindow(5, 8, false)).toEqual({ startFret: 3, endFret: 10, showOpenLane: false });
    expect(describeFretLandmark(12)).toContain('Doble punto');
    expect(describeFretLandmark(15)).toContain('15');
  });

  it('validates 1-Minute Chord Pairs and 8-slot Strumming Patterns integrity', () => {
    expect(ONE_MINUTE_PAIRS.length).toBeGreaterThanOrEqual(8);
    for (const pair of ONE_MINUTE_PAIRS) {
      expect(BEGINNER_CHORDS[pair.chordA]).toBeDefined();
      expect(BEGINNER_CHORDS[pair.chordB]).toBeDefined();
    }
    expect(getChordChangeLevelLabel(62)).toContain('dominado');

    expect(STRUMMING_PATTERNS.length).toBeGreaterThanOrEqual(6);
    for (const sp of STRUMMING_PATTERNS) {
      expect(sp.slots).toHaveLength(8);
      for (const chId of sp.chordProgression) {
        expect(BEGINNER_CHORDS[chId]).toBeDefined();
      }
    }
  });
});
