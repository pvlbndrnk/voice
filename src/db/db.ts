import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, DailyExerciseProgress, DayStat, ProgramRevision, WorkoutSession } from '../domain/types';

export const DB_NAME = 'voice-trainer';
export const DB_VERSION = 2;

export interface VoiceDB extends DBSchema {
  settings: { key: string; value: AppSettings };
  dailyProgress: {
    key: [string, string];
    value: DailyExerciseProgress;
    indexes: { byDate: string; byExercise: string };
  };
  dayStats: { key: string; value: DayStat };
  sessions: { key: string; value: WorkoutSession };
  programRevisions: {
    key: number;
    value: ProgramRevision;
    indexes: { byHash: string };
  };
}

/** Drops the exercise details that database version 1 kept in progress records. */
export function withoutLegacyFields({ date, exerciseId, status, startedAt, timer, updatedAt }: DailyExerciseProgress): DailyExerciseProgress {
  return { date, exerciseId, status, startedAt, timer, updatedAt };
}

export type DB = IDBPDatabase<VoiceDB>;

let dbPromise: Promise<DB> | null = null;

export function getDB(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = openDB<VoiceDB>(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        // Each case upgrades from the previous version; add new cases for future migrations.
        if (oldVersion < 1) {
          db.createObjectStore('settings', { keyPath: 'id' });
          const progress = db.createObjectStore('dailyProgress', { keyPath: ['date', 'exerciseId'] });
          progress.createIndex('byDate', 'date');
          progress.createIndex('byExercise', 'exerciseId');
          db.createObjectStore('sessions', { keyPath: 'date' });
          const revisions = db.createObjectStore('programRevisions', { keyPath: 'seq', autoIncrement: true });
          revisions.createIndex('byHash', 'hash');
        }
        if (oldVersion < 2) {
          db.createObjectStore('dayStats', { keyPath: 'date' });
          const legacy = db as unknown as IDBPDatabase;
          if (legacy.objectStoreNames.contains('attempts')) legacy.deleteObjectStore('attempts');
          const progress = tx.objectStore('dailyProgress');
          for (const record of await progress.getAll()) await progress.put(withoutLegacyFields(record));
        }
      },
      blocking() {
        dbPromise?.then((db) => db.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

/** Test helper: forget the cached connection. */
export async function closeDB(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}
