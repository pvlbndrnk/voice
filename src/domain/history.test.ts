import { describe, expect, it } from 'vitest';
import { statsDayKind } from './history';
import type { DailyExerciseProgress, PlannedBlock } from './types';

const block = (id: string, ...exerciseIds: string[]): PlannedBlock => {
  const meta = { id, name: id, order: 1 };
  return {
    block: meta,
    items: exerciseIds.map((e, i) => ({
      block: meta,
      exercise: { id: e, number: i + 1, order: i + 1, title: null, text: e, duration_seconds: 60, repetitions: null, frequency: { type: 'daily' }, audio: null },
      position: i + 1,
    })),
  };
};

const progressOf = (...completed: string[]) =>
  new Map(completed.map((id) => [id, { status: 'completed' } as DailyExerciseProgress]));

describe('statsDayKind', () => {
  const plan = [block('timbre', 't1', 't2'), block('dutch', 'd1')];

  it('is all-done when only Dutch exercises are left', () => {
    expect(statsDayKind(plan, progressOf('t1', 't2'))).toBe('all-done');
  });

  it('ignores completed Dutch exercises', () => {
    expect(statsDayKind(plan, progressOf('d1'))).toBe('none-done');
    expect(statsDayKind(plan, progressOf('d1', 't1'))).toBe('partial');
  });

  it('treats a day with only Dutch exercises as having no plan', () => {
    expect(statsDayKind([block('dutch', 'd1')], progressOf('d1'))).toBe('no-plan');
  });
});
