import { PRACTICE_EXERCISES, type ExerciseTrack } from './exercises';

export interface ExerciseStats {
  bestBpm: number;
  cleanLoops: number;
  notesPassed: number;
  lastPracticedAt: number;
}

export interface PracticeProgressState {
  byExercise: Record<string, ExerciseStats>;
  bestChangesByPair: Record<string, number>;
  streakDays: number;
  lastActiveDate: string | null; // YYYY-MM-DD
  dailyCompletedIds: string[];
  dailyDate: string;
  dailyPracticeSec: number;
  dailyGoalMin: number;
}

const PROGRESS_KEY = 'fretlab_progress_v2';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function yesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatSessionTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function loadProgress(): PracticeProgressState {
  const today = todayIso();
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) {
      return {
        byExercise: {},
        bestChangesByPair: {},
        streakDays: 0,
        lastActiveDate: null,
        dailyCompletedIds: [],
        dailyDate: today,
        dailyPracticeSec: 0,
        dailyGoalMin: 15,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PracticeProgressState>;
    const isSameDay = parsed.dailyDate === today;
    return {
      byExercise: parsed.byExercise ?? {},
      bestChangesByPair: parsed.bestChangesByPair ?? {},
      streakDays: parsed.streakDays ?? 0,
      lastActiveDate: parsed.lastActiveDate ?? null,
      dailyCompletedIds: isSameDay ? parsed.dailyCompletedIds ?? [] : [],
      dailyDate: today,
      dailyPracticeSec: isSameDay ? parsed.dailyPracticeSec ?? 0 : 0,
      dailyGoalMin: parsed.dailyGoalMin ?? 15,
    };
  } catch {
    return {
      byExercise: {},
      bestChangesByPair: {},
      streakDays: 0,
      lastActiveDate: null,
      dailyCompletedIds: [],
      dailyDate: today,
      dailyPracticeSec: 0,
      dailyGoalMin: 15,
    };
  }
}

export function saveProgress(state: PracticeProgressState): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function recordChordChangeBest(
  state: PracticeProgressState,
  pairKey: string,
  changes: number,
): PracticeProgressState {
  if (changes <= 0) return state;
  const prevBest = state.bestChangesByPair[pairKey] ?? 0;
  if (changes <= prevBest) return state;
  const next: PracticeProgressState = {
    ...state,
    bestChangesByPair: {
      ...state.bestChangesByPair,
      [pairKey]: changes,
    },
  };
  saveProgress(next);
  return next;
}

export function addPracticeSeconds(
  state: PracticeProgressState,
  deltaSec: number,
): PracticeProgressState {
  const today = todayIso();
  const baseSec = state.dailyDate === today ? state.dailyPracticeSec : 0;
  const nextSec = baseSec + Math.max(0, Math.floor(deltaSec));

  let streakDays = state.streakDays;
  let lastActiveDate = state.lastActiveDate;
  // Credit streak automatically once the user logs at least 60s of real practice today
  if (nextSec >= 60 && lastActiveDate !== today) {
    streakDays = lastActiveDate === yesterdayIso() ? state.streakDays + 1 : 1;
    lastActiveDate = today;
  }

  const next: PracticeProgressState = {
    ...state,
    dailyDate: today,
    dailyCompletedIds: state.dailyDate === today ? state.dailyCompletedIds : [],
    dailyPracticeSec: nextSec,
    streakDays,
    lastActiveDate,
  };
  saveProgress(next);
  return next;
}

export function recordCleanPass(
  state: PracticeProgressState,
  exerciseId: string,
  bpm: number,
  stepsCount: number,
): PracticeProgressState {
  const today = todayIso();
  const prev = state.byExercise[exerciseId] ?? {
    bestBpm: 0,
    cleanLoops: 0,
    notesPassed: 0,
    lastPracticedAt: 0,
  };

  let streakDays = state.streakDays;
  if (state.lastActiveDate !== today) {
    streakDays = state.lastActiveDate === yesterdayIso() ? state.streakDays + 1 : 1;
  }

  const dailyCompleted =
    state.dailyDate === today
      ? Array.from(new Set([...state.dailyCompletedIds, exerciseId]))
      : [exerciseId];

  const next: PracticeProgressState = {
    ...state,
    byExercise: {
      ...state.byExercise,
      [exerciseId]: {
        bestBpm: Math.max(prev.bestBpm, bpm),
        cleanLoops: prev.cleanLoops + 1,
        notesPassed: prev.notesPassed + stepsCount,
        lastPracticedAt: Date.now(),
      },
    },
    streakDays,
    lastActiveDate: today,
    dailyCompletedIds: dailyCompleted,
    dailyDate: today,
    dailyPracticeSec: state.dailyDate === today ? state.dailyPracticeSec : 0,
  };

  saveProgress(next);
  return next;
}

export interface DailyRoutineSlot {
  slotLabel: string;
  track: ExerciseTrack;
  exerciseId: string;
  title: string;
  done: boolean;
}

/**
 * Generates a balanced 3-step daily guided routine (1 Púa + 1 Blues + 1 Nu Metal)
 * rotating deterministically by day of year so practice stays fresh.
 */
export function getDailyRoutine(progress: PracticeProgressState): DailyRoutineSlot[] {
  const daySeed = Math.floor(Date.now() / 86_400_000);
  const byTrack = (track: ExerciseTrack) => PRACTICE_EXERCISES.filter((e) => e.track === track);

  const pickList = byTrack('Púa');
  const bluesList = byTrack('Blues');
  const nuList = byTrack('Nu Metal');

  const pickEx = pickList[daySeed % pickList.length];
  const bluesEx = bluesList[daySeed % bluesList.length];
  const nuEx = nuList[daySeed % nuList.length];

  return [
    {
      slotLabel: '1 · Púa',
      track: 'Púa',
      exerciseId: pickEx.id,
      title: pickEx.title,
      done: progress.dailyCompletedIds.includes(pickEx.id),
    },
    {
      slotLabel: '2 · Blues',
      track: 'Blues',
      exerciseId: bluesEx.id,
      title: bluesEx.title,
      done: progress.dailyCompletedIds.includes(bluesEx.id),
    },
    {
      slotLabel: '3 · Nu Metal',
      track: 'Nu Metal',
      exerciseId: nuEx.id,
      title: nuEx.title,
      done: progress.dailyCompletedIds.includes(nuEx.id),
    },
  ];
}
