import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '../domain/date';
import { programHash } from '../domain/program';
import { pauseTimer, startTimer, freshTimer, summarizeDay, timerRemaining } from '../domain/progress';
import { flattenPlan, planForDate, revisionForDate } from '../domain/schedule';
import type { Exercise, Program } from '../domain/types';
import { exportBackup, importBackup, parseBackup } from './backup';
import { closeDB, DB_NAME, getDB } from './db';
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

const withDutch = (): Program => ({
  schema_version: '1.0',
  program_version: '1.0.0',
  blocks: [
    { id: 'a', name: 'A', order: 1, exercises: [ex('a-1', 1, 'daily')] },
    { id: 'dutch', name: 'Нидерландский', order: 2, exercises: [ex('d-1', 1, 'daily')] },
  ],
});

const strippedSkip = (date: string) => ({ date, exerciseId: 'a-1', status: 'skipped', startedAt: 1, timer: null, updatedAt: 2 });

/** Data as written by database version 1: day 0 has everything but Dutch done, day 1 has a skip. */
const legacyData = () => {
  const day1 = addDays(START, 1);
  const record = (date: string, exerciseId: string, status: string) => ({
    date,
    exerciseId,
    status,
    startedAt: 1,
    completedAt: status === 'completed' ? 2 : null,
    skippedAt: status === 'skipped' ? 2 : null,
    timer: null,
    snapshot: { text: exerciseId },
    updatedAt: 2,
  });
  return {
    settings: { id: 'app', programStartDate: START, programVersion: '1.0.0', schemaVersion: '1.0', createdAt: 1, updatedAt: 1, preferences: {} },
    dailyProgress: [record(START, 'a-1', 'completed'), record(START, 'd-1', 'skipped'), record(day1, 'a-1', 'skipped')],
    attempts: [{ date: START, exerciseId: 'a-1', status: 'completed', startedAt: 1, finishedAt: 2, isRepeat: false, snapshot: { text: 'a-1' } }],
    sessions: [START, day1].map((date) => ({ date, currentExerciseId: null, state: 'in_progress', startedAt: 1, lastSavedAt: 2 })),
    programRevisions: [
      { hash: programHash(withDutch()), programVersion: '1.0.0', schemaVersion: '1.0', effectiveFrom: START, savedAt: 1, program: withDutch() },
    ],
  };
};

async function seedVersion1() {
  const db = await openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore('settings', { keyPath: 'id' });
      const progress = db.createObjectStore('dailyProgress', { keyPath: ['date', 'exerciseId'] });
      progress.createIndex('byDate', 'date');
      progress.createIndex('byExercise', 'exerciseId');
      const attempts = db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
      attempts.createIndex('byDate', 'date');
      attempts.createIndex('byExercise', 'exerciseId');
      db.createObjectStore('sessions', { keyPath: 'date' });
      const revisions = db.createObjectStore('programRevisions', { keyPath: 'seq', autoIncrement: true });
      revisions.createIndex('byHash', 'hash');
    },
  });
  const data = legacyData();
  await db.put('settings', data.settings);
  for (const store of ['dailyProgress', 'attempts', 'sessions', 'programRevisions'] as const) {
    for (const value of data[store]) await db.put(store, value);
  }
  db.close();
}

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

    await repo.skipExercise(START, a1);
    let progress = await repo.getProgressForDate(START);
    expect(progress.get('a-1')?.status).toBe('skipped');

    const r1 = await repo.completeExercise(START, a1);
    expect(r1.isRepeat).toBe(false);
    const r2 = await repo.completeExercise(START, a1);
    expect(r2.isRepeat).toBe(true);
    await repo.skipExercise(START, a1);

    progress = await repo.getProgressForDate(START);
    expect(progress.get('a-1')?.status).toBe('completed');
    expect(summarizeDay(plan, progress)).toMatchObject({ planned: 2, completed: 1 });
  });

  it('restores a running timer as paused with its last saved remainder', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const item = flattenPlan(planForDate(program, START, START))[0];
    const t0 = 1_000_000;
    let timer = startTimer(freshTimer(120), t0);
    // Checkpoint after 30 s of running, then the app is closed.
    timer = { ...timer, remainingMs: timerRemaining(timer, t0 + 30_000), runningSince: t0 + 30_000 };
    await repo.saveTimer(START, item, timer);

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
    await repo.saveTimer(START, item, t);
    expect((await repo.getProgressForDate(START)).get('a-1')?.timer?.remainingMs).toBe(75_000);
  });
});

describe('day statistics', () => {
  it('converts a version 1 database and drops exercise details', async () => {
    await seedVersion1();
    const day1 = addDays(START, 1);
    await repo.initialize(withDutch(), day1);

    expect(await repo.getDayStats(START, day1)).toEqual([{ date: START, kind: 'all-done' }]);
    const db = await getDB();
    expect([...db.objectStoreNames]).not.toContain('attempts');
    expect(await db.getAll('dailyProgress')).toEqual([strippedSkip(day1)]);
    expect((await db.getAll('sessions')).map((s) => s.date)).toEqual([day1]);
  });

  it('fills in days when the app was not opened', async () => {
    await repo.initialize(programV1(), START);
    await repo.initialize(programV1(), addDays(START, 3));
    expect((await repo.getDayStats(START, addDays(START, 3))).map((s) => s.kind)).toEqual(['none-done', 'none-done', 'none-done']);
  });

  it('keeps a saved day unchanged on later runs', async () => {
    const { program } = await repo.initialize(programV1(), START);
    for (const item of flattenPlan(planForDate(program, START, START))) await repo.completeExercise(START, item);
    await repo.finalizePastDays(addDays(START, 1));
    await repo.finalizePastDays(addDays(START, 2));
    expect((await repo.getDayStats(START, START))[0].kind).toBe('all-done');
  });
});

describe('program updates', () => {
  it('keeps statistics and past schedules when the program changes', async () => {
    const day0 = START;
    const day1 = addDays(START, 1);
    const day2 = addDays(START, 2);
    const v1 = await repo.initialize(programV1(), day0);
    const item0 = flattenPlan(planForDate(v1.program, START, day0)).find((p) => p.exercise.id === 'a-3')!;
    await repo.completeExercise(day0, item0);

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
    expect(flattenPlan(planForDate(pastRev.program, START, day0)).map((p) => p.exercise.id)).toEqual(['a-1', 'a-3']);
    expect(flattenPlan(planForDate(revisionForDate(res.revisions, day1)!.program, START, day1)).map((p) => p.exercise.id)).toEqual(['a-1', 'a-2']);

    const today = planForDate(res.program, START, day2);
    expect(flattenPlan(today).map((p) => p.exercise.id)).toEqual(['a-1', 'a-2', 'new-1']);
    expect(today[0].items[0].exercise.text).toBe('новый текст');

    expect(await repo.getDayStats(day0, day2)).toEqual([
      { date: day0, kind: 'partial' },
      { date: day1, kind: 'none-done' },
    ]);
  });
});

describe('backup', () => {
  it('exports and re-imports all user data', async () => {
    const { program } = await repo.initialize(programV1(), START);
    const item = flattenPlan(planForDate(program, START, START))[0];
    await repo.completeExercise(START, item);
    const backup = JSON.parse(JSON.stringify(await exportBackup()));

    await closeDB();
    globalThis.indexedDB = new IDBFactory();
    await repo.initialize(programV1(), '2027-01-01');
    await importBackup(parseBackup(backup));

    expect((await repo.getSettings())?.programStartDate).toBe(START);
    expect((await repo.getProgressForDate(START)).get('a-1')?.status).toBe('completed');
  });

  it('restores day statistics', async () => {
    await repo.initialize(programV1(), START);
    await repo.initialize(programV1(), addDays(START, 1));
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    expect(backup).not.toHaveProperty('attempts');

    await closeDB();
    globalThis.indexedDB = new IDBFactory();
    await importBackup(parseBackup(backup));
    expect(await repo.getDayStats(START, START)).toEqual([{ date: START, kind: 'none-done' }]);
  });

  it('converts a version 1 backup to day statistics', async () => {
    const day1 = addDays(START, 1);
    await importBackup(parseBackup({ format: 'voice-trainer-backup', formatVersion: 1, ...legacyData() }));
    await repo.initialize(withDutch(), day1);
    expect(await repo.getDayStats(START, day1)).toEqual([{ date: START, kind: 'all-done' }]);
    expect(await (await getDB()).getAll('dailyProgress')).toEqual([strippedSkip(day1)]);
  });

  it('rejects foreign files', () => {
    expect(() => parseBackup({ hello: 1 })).toThrow();
  });
});
