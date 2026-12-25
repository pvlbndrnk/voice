import { APP_VERSION } from '../config';
import { isDateKey } from '../domain/date';
import type { AppSettings, DailyExerciseProgress, DayStat, ProgramRevision, WorkoutSession } from '../domain/types';
import { DB_VERSION, getDB, withoutLegacyFields } from './db';

export const BACKUP_FORMAT = 'voice-trainer-backup';
export const BACKUP_FORMAT_VERSION = 2;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  dbVersion: number;
  exportedAt: string;
  programStartDate: string;
  settings: AppSettings;
  dailyProgress: DailyExerciseProgress[];
  dayStats: DayStat[];
  sessions: WorkoutSession[];
  programRevisions: ProgramRevision[];
}

export async function exportBackup(): Promise<Backup> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'dailyProgress', 'dayStats', 'sessions', 'programRevisions']);
  const [settings, dailyProgress, dayStats, sessions, programRevisions] = await Promise.all([
    tx.objectStore('settings').get('app'),
    tx.objectStore('dailyProgress').getAll(),
    tx.objectStore('dayStats').getAll(),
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
    dayStats,
    sessions,
    programRevisions,
  };
}

export function parseBackup(input: unknown): Backup {
  const b = { ...(input as Partial<Backup>) };
  if (b.format !== BACKUP_FORMAT) throw new Error('Это не файл резервной копии приложения');
  if (typeof b.formatVersion !== 'number' || b.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error('Резервная копия создана более новой версией приложения');
  }
  if (!b.settings || !isDateKey(b.settings.programStartDate)) throw new Error('В резервной копии нет даты начала программы');
  // Version 1 has no day results: they are computed from dailyProgress on the next initialize().
  if (b.formatVersion === 1) b.dayStats = [];
  for (const key of ['dailyProgress', 'dayStats', 'sessions', 'programRevisions'] as const) {
    if (!Array.isArray(b[key])) throw new Error(`Повреждён раздел ${key}`);
  }
  return b as Backup;
}

/** Replaces all local user data with the backup contents in one transaction. */
export async function importBackup(backup: Backup): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'dailyProgress', 'dayStats', 'sessions', 'programRevisions'], 'readwrite');
  await Promise.all([
    tx.objectStore('settings').clear(),
    tx.objectStore('dailyProgress').clear(),
    tx.objectStore('dayStats').clear(),
    tx.objectStore('sessions').clear(),
    tx.objectStore('programRevisions').clear(),
  ]);
  await tx.objectStore('settings').put({ ...backup.settings, id: 'app' });
  for (const record of backup.dailyProgress) {
    const r = withoutLegacyFields(record);
    await tx.objectStore('dailyProgress').put(r.timer ? { ...r, timer: { ...r.timer, runningSince: null } } : r);
  }
  for (const d of backup.dayStats) await tx.objectStore('dayStats').put(d);
  for (const s of backup.sessions) await tx.objectStore('sessions').put(s);
  for (const p of backup.programRevisions) await tx.objectStore('programRevisions').put(p);
  await tx.done;
}
