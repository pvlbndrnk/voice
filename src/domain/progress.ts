import { daysBetween } from './date';
import { flattenPlan } from './schedule';
import type {
  CompletionKind,
  DailyExerciseProgress,
  DateKey,
  ExerciseStatus,
  PlannedBlock,
  PlannedExercise,
  TimerState,
} from './types';

function base(date: DateKey, exerciseId: string, now: number): DailyExerciseProgress {
  return {
    date,
    exerciseId,
    status: 'pending',
    startedAt: null,
    timer: null,
    updatedAt: now,
  };
}

/** The first successful completion of the day wins; later ones never change it. */
export function applyCompletion(
  prev: DailyExerciseProgress | undefined,
  date: DateKey,
  exerciseId: string,
  now: number,
): { record: DailyExerciseProgress; isRepeat: boolean } {
  const current = prev ?? base(date, exerciseId, now);
  const isRepeat = current.status === 'completed';
  if (isRepeat) {
    return { record: { ...current, timer: null, updatedAt: now }, isRepeat };
  }
  return {
    record: {
      ...current,
      status: 'completed',
      startedAt: current.startedAt ?? now,
      timer: null,
      updatedAt: now,
    },
    isRepeat,
  };
}

/** Skipping never downgrades an exercise that is already completed for the day. */
export function applySkip(
  prev: DailyExerciseProgress | undefined,
  date: DateKey,
  exerciseId: string,
  now: number,
): { record: DailyExerciseProgress; isRepeat: boolean } {
  const current = prev ?? base(date, exerciseId, now);
  if (current.status === 'completed') {
    return { record: { ...current, timer: null, updatedAt: now }, isRepeat: true };
  }
  return {
    record: {
      ...current,
      status: 'skipped',
      timer: null,
      updatedAt: now,
    },
    isRepeat: false,
  };
}

export function applyStart(
  prev: DailyExerciseProgress | undefined,
  date: DateKey,
  exerciseId: string,
  now: number,
): DailyExerciseProgress {
  const current = prev ?? base(date, exerciseId, now);
  if (current.startedAt !== null) return current;
  return { ...current, startedAt: now, updatedAt: now };
}

export function timerRemaining(timer: TimerState, now: number): number {
  if (timer.runningSince === null) return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.remainingMs - Math.max(0, now - timer.runningSince));
}

export function startTimer(timer: TimerState, now: number): TimerState {
  if (timer.runningSince !== null) return timer;
  return { ...timer, runningSince: now };
}

export function pauseTimer(timer: TimerState, now: number): TimerState {
  return { ...timer, remainingMs: timerRemaining(timer, now), runningSince: null };
}

/** Re-anchors a running timer so the stored remainder reflects `now`. */
export function checkpointTimer(timer: TimerState, now: number): TimerState {
  if (timer.runningSince === null) return timer;
  return { ...timer, remainingMs: timerRemaining(timer, now), runningSince: now };
}

export function freshTimer(durationSeconds: number): TimerState {
  return { durationMs: durationSeconds * 1000, remainingMs: durationSeconds * 1000, runningSince: null };
}

export function statusOf(progress: Map<string, DailyExerciseProgress>, exerciseId: string): ExerciseStatus {
  return progress.get(exerciseId)?.status ?? 'pending';
}

export function firstPending(plan: PlannedBlock[], progress: Map<string, DailyExerciseProgress>): PlannedExercise | undefined {
  return flattenPlan(plan).find((p) => statusOf(progress, p.exercise.id) === 'pending');
}

/** Next pending exercise after `currentId` in display order, wrapping around to earlier ones. */
export function nextPending(
  plan: PlannedBlock[],
  progress: Map<string, DailyExerciseProgress>,
  currentId: string,
): PlannedExercise | undefined {
  const flat = flattenPlan(plan);
  const idx = flat.findIndex((p) => p.exercise.id === currentId);
  const ordered = idx < 0 ? flat : [...flat.slice(idx + 1), ...flat.slice(0, idx)];
  return ordered.find((p) => p.exercise.id !== currentId && statusOf(progress, p.exercise.id) === 'pending');
}

export interface Counts {
  planned: number;
  completed: number;
  skipped: number;
  pending: number;
  percent: number;
}

export interface BlockSummary extends Counts {
  blockId: string;
  name: string;
}

export interface DaySummary extends Counts {
  blocks: BlockSummary[];
}

export function percent(completed: number, planned: number): number {
  return planned === 0 ? 0 : Math.round((completed / planned) * 100);
}

function count(items: PlannedExercise[], progress: Map<string, DailyExerciseProgress>): Counts {
  let completed = 0;
  let skipped = 0;
  for (const item of items) {
    const s = statusOf(progress, item.exercise.id);
    if (s === 'completed') completed++;
    else if (s === 'skipped') skipped++;
  }
  const planned = items.length;
  return { planned, completed, skipped, pending: planned - completed - skipped, percent: percent(completed, planned) };
}

export function summarizeDay(plan: PlannedBlock[], progress: Map<string, DailyExerciseProgress>): DaySummary {
  return {
    ...count(flattenPlan(plan), progress),
    blocks: plan.map((b) => ({ blockId: b.block.id, name: b.block.name, ...count(b.items, progress) })),
  };
}

export function completionKind(counts: Counts): CompletionKind {
  if (counts.planned === 0) return 'no-plan';
  if (counts.completed >= counts.planned) return 'all-done';
  return counts.completed > 0 ? 'partial' : 'none-done';
}

export type DayKind = 'before-start' | 'future' | CompletionKind;

export function dayKind(date: DateKey, programStart: DateKey, today: DateKey, completion: CompletionKind | undefined): DayKind {
  if (daysBetween(programStart, date) < 0) return 'before-start';
  if (date > today) return 'future';
  return completion ?? 'no-plan';
}
