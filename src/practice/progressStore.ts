import { PRACTICE_EXERCISES, type ExerciseTrack } from './exercises';

export interface ExerciseStats {
  bestBpm: number;
  cleanLoops: number;
  notesPassed: number;
  lastPracticedAt: number;
}

export interface PracticeProgressState {
  byExercise: Record<string, ExerciseStats>;
  streakDays: number;
  lastActiveDate: string | null; // YYYY-MM-DD
  dailyCompletedIds: string[];
  dailyDate: string;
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

export function loadProgress(): PracticeProgressState {
  const today = todayIso();
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) {
      return {
        byExercise: {},
        streakDays: 0,
        lastActiveDate: null,
        dailyCompletedIds: [],
        dailyDate: today,
      };
    }
    const parsed = JSON.parse(raw) as PracticeProgressState;
    return {
      byExercise: parsed.byExercise ?? {},
      streakDays: parsed.streakDays ?? 0,
      lastActiveDate: parsed.lastActiveDate ?? null,
      dailyCompletedIds: parsed.dailyDate === today ? parsed.dailyCompletedIds ?? [] : [],
      dailyDate: today,
    };
  } catch {
    return {
      byExercise: {},
      streakDays: 0,
      lastActiveDate: null,
      dailyCompletedIds: [],
      dailyDate: today,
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
