import { describe, expect, it } from 'vitest';
import { BEGINNER_CHORDS, FINGER_LABELS_ES, GUITAR_SCALES } from '../audio/musicTheory';
import { addPracticeSeconds, formatSessionTime, type PracticeProgressState } from './progressStore';

describe('Daily Session Timer & Chord/Scale Guide Catalog', () => {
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
});
