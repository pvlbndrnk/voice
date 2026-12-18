import { summarizeDay, dayKind, type DayKind, type DaySummary } from './progress';
import { planForDate, revisionForDate } from './schedule';
import type { DailyExerciseProgress, DateKey, ExerciseStatus, PlannedBlock, Program, ProgramRevision } from './types';

export interface HistoryContext {
  programStart: DateKey;
  today: DateKey;
  currentProgram: Program;
  revisions: ProgramRevision[];
}

export function planForHistory(ctx: HistoryContext, date: DateKey): PlannedBlock[] {
  if (date < ctx.programStart || date > ctx.today) return [];
  const program = date === ctx.today ? ctx.currentProgram : revisionForDate(ctx.revisions, date)?.program ?? ctx.currentProgram;
  return planForDate(program, ctx.programStart, date);
}

export interface HistoryItem {
  exerciseId: string;
  number: number;
  title: string | null;
  text: string;
  status: ExerciseStatus;
}

export interface HistoryBlock {
  blockId: string;
  name: string;
  items: HistoryItem[];
}

export interface DayHistory {
  date: DateKey;
  kind: DayKind;
  summary: DaySummary;
  blocks: HistoryBlock[];
  /** Records for exercises that are not in this day's plan (e.g. removed from the program later that day). */
  unplanned: HistoryItem[];
}

export function buildDayHistory(ctx: HistoryContext, date: DateKey, progress: Map<string, DailyExerciseProgress>): DayHistory {
  const plan = planForHistory(ctx, date);
  const summary = summarizeDay(plan, progress);
  const planned = new Set<string>();
  const blocks = plan.map(({ block, items }) => ({
    blockId: block.id,
    name: block.name,
    items: items.map(({ exercise }) => {
      planned.add(exercise.id);
      const rec = progress.get(exercise.id);
      // Exercises that already have a record are shown as they were when done.
      const snap = rec?.snapshot;
      return {
        exerciseId: exercise.id,
        number: snap?.number ?? exercise.number,
        title: snap ? snap.title : exercise.title,
        text: snap?.text ?? exercise.text,
        status: rec?.status ?? 'pending',
      };
    }),
  }));
  const unplanned = [...progress.values()]
    .filter((r) => !planned.has(r.exerciseId) && r.status !== 'pending')
    .map((r) => ({ exerciseId: r.exerciseId, number: r.snapshot.number, title: r.snapshot.title, text: r.snapshot.text, status: r.status }));
  return { date, kind: dayKind(date, ctx.programStart, ctx.today, summary), summary, blocks, unplanned };
}
