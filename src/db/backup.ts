import { APP_VERSION } from '../config';
import { isDateKey } from '../domain/date';
import type { AppSettings, DailyExerciseProgress, ExerciseAttempt, ProgramRevision, WorkoutSession } from '../domain/types';
import { DB_VERSION, getDB } from './db';

export const BACKUP_FORMAT = 'voice-trainer-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  dbVersion: number;
  exportedAt: string;
  programStartDate: string;
  settings: AppSettings;
  dailyProgress: DailyExerciseProgress[];
  attempts: ExerciseAttempt[];
  sessions: WorkoutSession[];
  programRevisions: ProgramRevision[];
}

export async function exportBackup(): Promise<Backup> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'dailyProgress', 'attempts', 'sessions', 'programRevisions']);
  const [settings, dailyProgress, attempts, sessions, programRevisions] = await Promise.all([
    tx.objectStore('settings').get('app'),
    tx.objectStore('dailyProgress').getAll(),
    tx.objectStore('attempts').getAll(),
    tx.objectStore('sessions').getAll(),
    tx.objectStore('programRevisions').getAll(),
  ]);
  await tx.done;
  if (!settings) throw new Error('Нет данных для экспорта');
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: APP_VERSION,
    dbVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    programStartDate: settings.programStartDate,
    settings,
    dailyProgress,
    attempts,
    sessions,
    programRevisions,
  };
}

export function parseBackup(input: unknown): Backup {
  const b = input as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT) throw new Error('Это не файл резервной копии приложения');
  if (typeof b.formatVersion !== 'number' || b.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error('Резервная копия создана более новой версией приложения');
  }
  if (!b.settings || !isDateKey(b.settings.programStartDate)) throw new Error('В резервной копии нет даты начала программы');
  for (const key of ['dailyProgress', 'attempts', 'sessions', 'programRevisions'] as const) {
    if (!Array.isArray(b[key])) throw new Error(`Повреждён раздел ${key}`);
  }
  return b as Backup;
}

/** Replaces all local user data with the backup contents in one transaction. */
export async function importBackup(backup: Backup): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'dailyProgress', 'attempts', 'sessions', 'programRevisions'], 'readwrite');
  await Promise.all([
    tx.objectStore('settings').clear(),
    tx.objectStore('dailyProgress').clear(),
    tx.objectStore('attempts').clear(),
    tx.objectStore('sessions').clear(),
    tx.objectStore('programRevisions').clear(),
  ]);
  await tx.objectStore('settings').put({ ...backup.settings, id: 'app' });
  for (const r of backup.dailyProgress) {
    await tx.objectStore('dailyProgress').put(r.timer ? { ...r, timer: { ...r.timer, runningSince: null } } : r);
  }
  for (const a of backup.attempts) await tx.objectStore('attempts').put(a);
  for (const s of backup.sessions) await tx.objectStore('sessions').put(s);
  for (const p of backup.programRevisions) await tx.objectStore('programRevisions').put(p);
  await tx.done;
}
