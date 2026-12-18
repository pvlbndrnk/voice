import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '../domain/date';
import { pauseTimer, startTimer, freshTimer, summarizeDay, timerRemaining } from '../domain/progress';
import { flattenPlan, planForDate, revisionForDate } from '../domain/schedule';
import type { Exercise, Program } from '../domain/types';
import { exportBackup, importBackup, parseBackup } from './backup';
import { closeDB } from './db';
import * as repo from './repo';

const ex = (id: string, number: number, type: Exercise['frequency']['type'], text = id): Exercise => ({
  id,
  number,
  order: number,
  title: null,
  text,
  duration_seconds: 120,
  repetitions: null,
  frequency: { type },
  audio: null,
});

const programV1 = (): Program => ({
  schema_version: '1.0',
  program_version: '1.0.0',
  blocks: [
    { id: 'a', name: 'A', order: 1, exercises: [ex('a-1', 1, 'daily'), ex('a-2', 2, 'every_other_day'), ex('a-3', 3, 'every_other_day')] },
  ],
});

const START = '2026-12-14';

beforeEach(async () => {
  await closeDB();
  globalThis.indexedDB = new IDBFactory();
});

describe('initialize', () => {
  it('stores the first launch date and keeps it on restart', async () => {
    const first = await repo.initialize(programV1(), START);
    expect(first.settings.programStartDate).toBe(START);
    const again = await repo.initialize(programV1(), addDays(START, 5));
    expect(again.settings.programStartDate).toBe(START);
    expect(again.revisions).toHaveLength(1);
    expect(again.programChanged).toBe(false);
  });

  it('falls back to the stored program when offline', async () => {
    await repo.initialize(programV1(), START);
    const offline = await repo.initialize(null, addDays(START, 1));
    expect(offline.program.blocks[0].exercises).toHaveLength(3);
  });

  it('throws when there is no program at all', async () => {
    await expect(repo.initialize(null, START)).rejects.toBeInstanceOf(repo.NoProgramError);
  });
});

describe('progress lifecycle', () => {
  it('completes, skips and repeats exercises with correct daily status', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const plan = planForDate(program, START, START);
    const [a1, a3] = flattenPlan(plan);
    expect(a3.exercise.id).toBe('a-3');

    await repo.skipExercise(START, a1, '1.0.0', null);
    let progress = await repo.getProgressForDate(START);
    expect(progress.get('a-1')?.status).toBe('skipped');

    const r1 = await repo.completeExercise(START, a1, '1.0.0', 1);
    expect(r1.isRepeat).toBe(false);
    const r2 = await repo.completeExercise(START, a1, '1.0.0', 2);
    expect(r2.isRepeat).toBe(true);
    await repo.skipExercise(START, a1, '1.0.0', 3);

    progress = await repo.getProgressForDate(START);
    expect(progress.get('a-1')?.status).toBe('completed');
    expect(summarizeDay(plan, progress)).toMatchObject({ planned: 2, completed: 1 });

    const attempts = await repo.getAttemptsForDate(START);
    expect(attempts.map((a) => [a.status, a.isRepeat])).toEqual([
      ['skipped', false],
      ['completed', false],
      ['completed', true],
      ['skipped', true],
    ]);
  });

  it('restores a running timer as paused with its last saved remainder', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const item = flattenPlan(planForDate(program, START, START))[0];
    const t0 = 1_000_000;
    let timer = startTimer(freshTimer(120), t0);
    // Checkpoint after 30 s of running, then the app is closed.
    timer = { ...timer, remainingMs: timerRemaining(timer, t0 + 30_000), runningSince: t0 + 30_000 };
    await repo.saveTimer(START, item, '1.0.0', timer);

    await closeDB();
    await repo.initialize(programV1(), START);
    const restored = (await repo.getProgressForDate(START)).get('a-1')!;
    expect(restored.status).toBe('pending');
    expect(restored.timer).toEqual({ durationMs: 120_000, remainingMs: 90_000, runningSince: null });
    expect(timerRemaining(restored.timer!, Date.now())).toBe(90_000);
  });

  it('keeps pause state across saves', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const item = flattenPlan(planForDate(program, START, START))[0];
    const t = pauseTimer(startTimer(freshTimer(120), 0), 45_000);
    await repo.saveTimer(START, item, '1.0.0', t);
    expect((await repo.getProgressForDate(START)).get('a-1')?.timer?.remainingMs).toBe(75_000);
  });
});

describe('program updates', () => {
  it('keeps history and past schedules when the program changes', async () => {
    const day0 = START;
    const day1 = addDays(START, 1);
    const day2 = addDays(START, 2);
    const v1 = await repo.initialize(programV1(), day0);
    const item0 = flattenPlan(planForDate(v1.program, START, day0)).find((p) => p.exercise.id === 'a-3')!;
    await repo.completeExercise(day0, item0, '1.0.0', null);

    const v2: Program = {
      schema_version: '1.0',
      program_version: '1.1.0',
      blocks: [
        { id: 'a', name: 'A', order: 1, exercises: [ex('a-1', 1, 'daily', 'новый текст'), ex('a-2', 2, 'daily')] },
        { id: 'new', name: 'Новый блок', order: 2, exercises: [ex('new-1', 1, 'daily')] },
      ],
    };
    const res = await repo.initialize(v2, day2);
    expect(res.programChanged).toBe(true);
    expect(res.revisions).toHaveLength(2);

    const pastRev = revisionForDate(res.revisions, day0)!;
    const pastPlan = planForDate(pastRev.program, START, day0);
    expect(flattenPlan(pastPlan).map((p) => p.exercise.id)).toEqual(['a-1', 'a-3']);
    expect(flattenPlan(planForDate(revisionForDate(res.revisions, day1)!.program, START, day1)).map((p) => p.exercise.id)).toEqual(['a-1', 'a-2']);

    const today = planForDate(res.program, START, day2);
    expect(flattenPlan(today).map((p) => p.exercise.id)).toEqual(['a-1', 'a-2', 'new-1']);
    expect(today[0].items[0].exercise.text).toBe('новый текст');

    const history = await repo.getProgressForDate(day0);
    expect(history.get('a-3')?.status).toBe('completed');
    expect(history.get('a-3')?.snapshot.text).toBe('a-3');
    expect(summarizeDay(pastPlan, history)).toMatchObject({ planned: 2, completed: 1 });
  });
});

describe('backup', () => {
  it('exports and re-imports all user data', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const item = flattenPlan(planForDate(program, START, START))[0];
    await repo.completeExercise(START, item, '1.0.0', null);
    const backup = JSON.parse(JSON.stringify(await exportBackup()));

    await closeDB();
    globalThis.indexedDB = new IDBFactory();
    await repo.initialize(programV1(), '2027-01-01');
    await importBackup(parseBackup(backup));

    expect((await repo.getSettings())?.programStartDate).toBe(START);
    expect((await repo.getProgressForDate(START)).get('a-1')?.status).toBe('completed');
    expect(await repo.getAttemptsForDate(START)).toHaveLength(1);
  });

  it('rejects foreign files', () => {
    expect(() => parseBackup({ hello: 1 })).toThrow();
  });
});
