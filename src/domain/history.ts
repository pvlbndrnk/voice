import { STATS_EXCLUDED_BLOCKS } from '../config';
import { completionKind, summarizeDay } from './progress';
import type { CompletionKind, DailyExerciseProgress, PlannedBlock } from './types';

export function statsDayKind(plan: PlannedBlock[], progress: Map<string, DailyExerciseProgress>): CompletionKind {
  const counted = plan.filter(({ block }) => !STATS_EXCLUDED_BLOCKS.includes(block.id));
  return completionKind(summarizeDay(counted, progress));
}
