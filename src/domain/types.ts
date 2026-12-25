/** Calendar date in the user's local time zone, formatted as YYYY-MM-DD. */
export type DateKey = string;

export type FrequencyType = 'daily' | 'every_other_day' | 'every_five_days';

export interface AudioRef {
  src: string;
  mime_type?: string | null;
}

export interface Exercise {
  id: string;
  number: number;
  order: number;
  title: string | null;
  text: string;
  duration_seconds: number | null;
  repetitions: number | null;
  frequency: { type: FrequencyType };
  audio: AudioRef | null;
}

export interface Block {
  id: string;
  name: string;
  order: number;
  exercises: Exercise[];
}

export interface Program {
  schema_version: string;
  program_version: string;
  blocks: Block[];
}

export interface BlockMeta {
  id: string;
  name: string;
  order: number;
}

export interface PlannedExercise {
  block: BlockMeta;
  exercise: Exercise;
  /** 1-based position within the block on that day; shown in the UI instead of `exercise.number`. */
  position: number;
}

export interface PlannedBlock {
  block: BlockMeta;
  items: PlannedExercise[];
}

export type ExerciseStatus = 'pending' | 'completed' | 'skipped';

export interface TimerState {
  durationMs: number;
  /** Remaining time at the moment `runningSince` was recorded (or at pause). */
  remainingMs: number;
  /** Epoch ms when the countdown was (re)started; null while paused. */
  runningSince: number | null;
}

export interface AppSettings {
  id: 'app';
  programStartDate: DateKey;
  programVersion: string;
  schemaVersion: string;
  createdAt: number;
  updatedAt: number;
  preferences: Record<string, unknown>;
}

/** Working state of the current day; dropped once the day is over. */
export interface DailyExerciseProgress {
  date: DateKey;
  exerciseId: string;
  status: ExerciseStatus;
  startedAt: number | null;
  timer: TimerState | null;
  updatedAt: number;
}

export type CompletionKind = 'all-done' | 'partial' | 'none-done' | 'no-plan';

/** Overall result of a finished day; the only thing kept about past days. */
export interface DayStat {
  date: DateKey;
  kind: CompletionKind;
}

export interface WorkoutSession {
  date: DateKey;
  currentExerciseId: string | null;
  state: 'not_started' | 'in_progress' | 'finished';
  startedAt: number | null;
  lastSavedAt: number;
}

export interface ProgramRevision {
  seq?: number;
  hash: string;
  programVersion: string;
  schemaVersion: string;
  effectiveFrom: DateKey;
  savedAt: number;
  program: Program;
}
