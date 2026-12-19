import { daysBetween } from './date';
import type { DateKey, Exercise, PlannedBlock, PlannedExercise, Program, ProgramRevision } from './types';

export function isScheduled(exercise: Pick<Exercise, 'number' | 'frequency'>, programStart: DateKey, date: DateKey): boolean {
  const daysSinceStart = daysBetween(programStart, date);
  if (daysSinceStart < 0) return false;
  switch (exercise.frequency.type) {
    case 'daily':
      return true;
    case 'every_other_day':
      return (daysSinceStart + exercise.number) % 2 === 1;
    case 'every_five_days':
      return daysSinceStart % 5 === (exercise.number - 1) % 5;
    default:
      return false;
  }
}

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

function buildPlan(program: Program, include: (exercise: Exercise) => boolean): PlannedBlock[] {
  const result: PlannedBlock[] = [];
  for (const block of [...program.blocks].sort(byOrder)) {
    const meta = { id: block.id, name: block.name, order: block.order };
    const items: PlannedExercise[] = [...block.exercises]
      .sort(byOrder)
      .filter(include)
      .map((exercise, i) => ({ block: meta, exercise, position: i + 1 }));
    if (items.length > 0) result.push({ block: meta, items });
  }
  return result;
}

export function planForDate(program: Program, programStart: DateKey, date: DateKey): PlannedBlock[] {
  return buildPlan(program, (exercise) => isScheduled(exercise, programStart, date));
}

/** Every exercise of the program regardless of schedule. */
export function fullPlan(program: Program): PlannedBlock[] {
  return buildPlan(program, () => true);
}

export function flattenPlan(plan: PlannedBlock[]): PlannedExercise[] {
  return plan.flatMap((b) => b.items);
}

/**
 * Program content valid on a given date: the latest revision that became
 * effective on or before it. Past days keep the schedule they had, so
 * frequency changes and removals only affect the future.
 */
export function revisionForDate(revisions: ProgramRevision[], date: DateKey): ProgramRevision | undefined {
  if (revisions.length === 0) return undefined;
  const sorted = [...revisions].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  let match: ProgramRevision | undefined;
  for (const rev of sorted) {
    if (rev.effectiveFrom <= date) match = rev;
  }
  return match ?? sorted[0];
}
