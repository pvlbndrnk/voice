import { addDays } from '../domain/date';
import { programHash } from '../domain/program';
import { applyCompletion, applySkip, applyStart } from '../domain/progress';
import type {
  AppSettings,
  DailyExerciseProgress,
  DateKey,
  ExerciseAttempt,
  PlannedExercise,
  Program,
  ProgramRevision,
  TimerState,
  WorkoutSession,
} from '../domain/types';
import { getDB } from './db';

export interface InitResult {
  settings: AppSettings;
  revisions: ProgramRevision[];
  program: Program;
  programChanged: boolean;
}

export class NoProgramError extends Error {}

/**
 * Prepares user data for a session: creates settings on first launch, records
 * a new program revision when the JSON content changed, and pauses any timer
 * that was running when the app was last closed.
 */
export async function initialize(loaded: Program | null, today: DateKey, now = Date.now()): Promise<InitResult> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'programRevisions'], 'readwrite');
  const settingsStore = tx.objectStore('settings');
  const revStore = tx.objectStore('programRevisions');

  let settings = await settingsStore.get('app');
  const revisions = await revStore.getAll();
  const latest = revisions.reduce<ProgramRevision | undefined>((acc, r) => (!acc || (r.seq ?? 0) > (acc.seq ?? 0) ? r : acc), undefined);

  let program: Program | null = loaded;
  let programChanged = false;

  if (!settings) {
    settings = {
      id: 'app',
      programStartDate: today,
      programVersion: loaded?.program_version ?? latest?.programVersion ?? '',
      schemaVersion: loaded?.schema_version ?? latest?.schemaVersion ?? '',
      createdAt: now,
      updatedAt: now,
      preferences: {},
    };
    await settingsStore.put(settings);
  }

  if (loaded) {
    const hash = programHash(loaded);
    if (!latest || latest.hash !== hash) {
      const effectiveFrom = latest ? today : settings.programStartDate < today ? settings.programStartDate : today;
      const rev: ProgramRevision = {
        hash,
        programVersion: loaded.program_version,
        schemaVersion: loaded.schema_version,
        effectiveFrom,
        savedAt: now,
        program: loaded,
      };
      const seq = await revStore.add(rev);
      revisions.push({ ...rev, seq });
      programChanged = Boolean(latest);
    }
    if (settings.programVersion !== loaded.program_version || settings.schemaVersion !== loaded.schema_version) {
      settings = { ...settings, programVersion: loaded.program_version, schemaVersion: loaded.schema_version, updatedAt: now };
      await settingsStore.put(settings);
    }
  } else if (latest) {
    program = latest.program;
  }
  await tx.done;

  if (!program) throw new NoProgramError('Программа упражнений недоступна');

  await pauseRunningTimers(today);
  revisions.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  return { settings, revisions, program, programChanged };
}

/** Timers left running by a closed app come back paused with the last saved remainder. */
export async function pauseRunningTimers(today: DateKey): Promise<number> {
  const db = await getDB();
  const tx = db.transaction('dailyProgress', 'readwrite');
  const range = IDBKeyRange.bound(addDays(today, -7), addDays(today, 1));
  let count = 0;
  for (let cursor = await tx.store.index('byDate').openCursor(range); cursor; cursor = await cursor.continue()) {
    const rec = cursor.value;
    if (rec.timer && rec.timer.runningSince !== null) {
      await cursor.update({ ...rec, timer: { ...rec.timer, runningSince: null } });
      count++;
    }
  }
  await tx.done;
  return count;
}

export async function getSettings(): Promise<AppSettings | undefined> {
  return (await getDB()).get('settings', 'app');
}

export async function getProgressForDate(date: DateKey): Promise<Map<string, DailyExerciseProgress>> {
  const records = await (await getDB()).getAllFromIndex('dailyProgress', 'byDate', date);
  return new Map(records.map((r) => [r.exerciseId, r]));
}

export async function getProgressRange(from: DateKey, to: DateKey): Promise<DailyExerciseProgress[]> {
  return (await getDB()).getAllFromIndex('dailyProgress', 'byDate', IDBKeyRange.bound(from, to));
}

export async function getAttemptsForDate(date: DateKey): Promise<ExerciseAttempt[]> {
  return (await getDB()).getAllFromIndex('attempts', 'byDate', date);
}

export async function getSession(date: DateKey): Promise<WorkoutSession | undefined> {
  return (await getDB()).get('sessions', date);
}

async function updateSession(
  store: { get(key: string): Promise<WorkoutSession | undefined>; put(v: WorkoutSession): Promise<unknown> },
  date: DateKey,
  patch: Partial<WorkoutSession>,
  now: number,
) {
  const prev = await store.get(date);
  const next: WorkoutSession = {
    date,
    currentExerciseId: prev?.currentExerciseId ?? null,
    state: prev?.state ?? 'not_started',
    startedAt: prev?.startedAt ?? null,
    ...patch,
    lastSavedAt: now,
  };
  if (next.state !== 'not_started' && next.startedAt === null) next.startedAt = now;
  await store.put(next);
}

export async function setSession(date: DateKey, patch: Partial<WorkoutSession>, now = Date.now()): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('sessions', 'readwrite');
  await updateSession(tx.store, date, patch, now);
  await tx.done;
}

/** Marks the exercise as opened: records the start time and the session's current exercise. */
export async function openExercise(date: DateKey, item: PlannedExercise, programVersion: string, now = Date.now()) {
  const db = await getDB();
  const tx = db.transaction(['dailyProgress', 'sessions'], 'readwrite');
  const key: [string, string] = [date, item.exercise.id];
  const prev = await tx.objectStore('dailyProgress').get(key);
  const rec = applyStart(prev, date, item, programVersion, now);
  if (rec !== prev) await tx.objectStore('dailyProgress').put(rec);
  await updateSession(tx.objectStore('sessions'), date, { currentExerciseId: item.exercise.id, state: 'in_progress' }, now);
  await tx.done;
  return rec;
}

export async function saveTimer(date: DateKey, item: PlannedExercise, programVersion: string, timer: TimerState | null, now = Date.now()) {
  const db = await getDB();
  const tx = db.transaction('dailyProgress', 'readwrite');
  const prev = await tx.store.get([date, item.exercise.id]);
  const rec = applyStart(prev, date, item, programVersion, now);
  await tx.store.put({ ...rec, timer, updatedAt: now });
  await tx.done;
}

async function finishAttempt(
  kind: 'completed' | 'skipped',
  date: DateKey,
  item: PlannedExercise,
  programVersion: string,
  attemptStartedAt: number | null,
  now: number,
) {
  const db = await getDB();
  const tx = db.transaction(['dailyProgress', 'attempts', 'sessions'], 'readwrite');
  const progressStore = tx.objectStore('dailyProgress');
  const prev = await progressStore.get([date, item.exercise.id]);
  const apply = kind === 'completed' ? applyCompletion : applySkip;
  const { record, isRepeat } = apply(prev, date, item, programVersion, now);
  await progressStore.put(record);
  const attempt: ExerciseAttempt = {
    date,
    exerciseId: item.exercise.id,
    status: kind,
    startedAt: attemptStartedAt,
    finishedAt: now,
    isRepeat,
    snapshot: record.snapshot,
  };
  await tx.objectStore('attempts').add(attempt);
  await updateSession(tx.objectStore('sessions'), date, { currentExerciseId: null, state: 'in_progress' }, now);
  await tx.done;
  return { record, isRepeat };
}

export function completeExercise(date: DateKey, item: PlannedExercise, programVersion: string, attemptStartedAt: number | null, now = Date.now()) {
  return finishAttempt('completed', date, item, programVersion, attemptStartedAt, now);
}

export function skipExercise(date: DateKey, item: PlannedExercise, programVersion: string, attemptStartedAt: number | null, now = Date.now()) {
  return finishAttempt('skipped', date, item, programVersion, attemptStartedAt, now);
}
