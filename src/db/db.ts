import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, DailyExerciseProgress, ExerciseAttempt, ProgramRevision, WorkoutSession } from '../domain/types';

export const DB_NAME = 'voice-trainer';
export const DB_VERSION = 1;

export interface VoiceDB extends DBSchema {
  settings: { key: string; value: AppSettings };
  dailyProgress: {
    key: [string, string];
    value: DailyExerciseProgress;
    indexes: { byDate: string; byExercise: string };
  };
  attempts: {
    key: number;
    value: ExerciseAttempt;
    indexes: { byDate: string; byExercise: string };
  };
  sessions: { key: string; value: WorkoutSession };
  programRevisions: {
    key: number;
    value: ProgramRevision;
    indexes: { byHash: string };
  };
}

export type DB = IDBPDatabase<VoiceDB>;

let dbPromise: Promise<DB> | null = null;

export function getDB(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = openDB<VoiceDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Each case upgrades from the previous version; add new cases for future migrations.
        if (oldVersion < 1) {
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
