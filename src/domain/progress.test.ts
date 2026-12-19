import { describe, expect, it } from 'vitest';
import {
  applyCompletion,
  applySkip,
  checkpointTimer,
  dayKind,
  freshTimer,
  nextPending,
  pauseTimer,
  startTimer,
  summarizeDay,
  timerRemaining,
} from './progress';
import type { DailyExerciseProgress, PlannedBlock, PlannedExercise } from './types';

const item = (id: string, blockId = 'b'): PlannedExercise => ({
  block: { id: blockId, name: blockId.toUpperCase(), order: 1 },
  exercise: { id, number: 1, order: 1, title: null, text: id, duration_seconds: null, repetitions: 3, frequency: { type: 'daily' }, audio: null },
  position: 1,
});

const D = '2026-12-18';

describe('status transitions', () => {
  it('completion after skip becomes completed', () => {
    const skipped = applySkip(undefined, D, item('a'), '1', 100).record;
    expect(skipped.status).toBe('skipped');
    const done = applyCompletion(skipped, D, item('a'), '1', 200);
    expect(done.record.status).toBe('completed');
    expect(done.isRepeat).toBe(false);
    expect(done.record.completedAt).toBe(200);
  });

  it('repeat completion keeps the first result', () => {
    const first = applyCompletion(undefined, D, item('a'), '1', 100).record;
    const again = applyCompletion(first, D, item('a'), '1', 500);
    expect(again.isRepeat).toBe(true);
    expect(again.record.completedAt).toBe(100);
    expect(again.record.status).toBe('completed');
  });

  it('skip never downgrades a completed exercise', () => {
    const first = applyCompletion(undefined, D, item('a'), '1', 100).record;
    const skipped = applySkip(first, D, item('a'), '1', 300);
    expect(skipped.record.status).toBe('completed');
    expect(skipped.isRepeat).toBe(true);
  });

  it('stores a snapshot of the exercise', () => {
    const rec = applyCompletion(undefined, D, item('a'), '1.2.3', 1).record;
    expect(rec.snapshot).toMatchObject({ blockName: 'B', text: 'a', number: 1, programVersion: '1.2.3' });
  });
});

describe('timer math', () => {
  it('counts down from a timestamp, pauses and resumes', () => {
    let t = startTimer(freshTimer(120), 1_000);
    expect(timerRemaining(t, 31_000)).toBe(90_000);
    t = pauseTimer(t, 31_000);
    expect(timerRemaining(t, 999_999)).toBe(90_000);
    t = startTimer(t, 50_000);
    expect(timerRemaining(t, 60_000)).toBe(80_000);
    expect(timerRemaining(t, 1_000_000)).toBe(0);
  });

  it('checkpoints re-anchor the running timer', () => {
    const t = checkpointTimer(startTimer(freshTimer(60), 0), 20_000);
    expect(t).toEqual({ durationMs: 60_000, remainingMs: 40_000, runningSince: 20_000 });
  });
});

describe('navigation and summaries', () => {
  const plan: PlannedBlock[] = [
    { block: { id: 'x', name: 'X', order: 1 }, items: [item('x1', 'x'), item('x2', 'x')] },
    { block: { id: 'y', name: 'Y', order: 2 }, items: [item('y1', 'y')] },
  ];
  const progressOf = (entries: [string, DailyExerciseProgress['status']][]) =>
    new Map(entries.map(([id, status]) => [id, { status } as DailyExerciseProgress]));

  it('finds the next pending exercise, wrapping around', () => {
    expect(nextPending(plan, progressOf([['x1', 'completed']]), 'x1')?.exercise.id).toBe('x2');
    expect(nextPending(plan, progressOf([['x1', 'skipped'], ['y1', 'completed']]), 'y1')?.exercise.id).toBe('x2');
    expect(nextPending(plan, progressOf([['x1', 'completed'], ['x2', 'skipped'], ['y1', 'completed']]), 'y1')).toBeUndefined();
  });

  it('counts only planned exercises and computes block progress', () => {
    const s = summarizeDay(plan, progressOf([['x1', 'completed'], ['x2', 'skipped'], ['ghost', 'completed']]));
    expect(s).toMatchObject({ planned: 3, completed: 1, skipped: 1, pending: 1, percent: 33 });
    expect(s.blocks[0]).toMatchObject({ planned: 2, completed: 1, percent: 50 });
    expect(s.blocks[1]).toMatchObject({ planned: 1, completed: 0, percent: 0 });
  });

  it('classifies calendar days', () => {
    const c = (planned: number, completed: number) => ({ planned, completed, skipped: 0, pending: 0, percent: 0 });
    expect(dayKind('2026-12-01', '2026-12-10', '2026-12-18', c(3, 3))).toBe('before-start');
    expect(dayKind('2026-12-19', '2026-12-10', '2026-12-18', c(3, 0))).toBe('future');
    expect(dayKind('2026-12-12', '2026-12-10', '2026-12-18', c(0, 0))).toBe('no-plan');
    expect(dayKind('2026-12-12', '2026-12-10', '2026-12-18', c(3, 3))).toBe('all-done');
    expect(dayKind('2026-12-12', '2026-12-10', '2026-12-18', c(3, 1))).toBe('partial');
    expect(dayKind('2026-12-12', '2026-12-10', '2026-12-18', c(3, 0))).toBe('none-done');
  });
});
