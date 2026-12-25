import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDateKey, toDateKey, weekdayMondayFirst } from './date';
import { validateProgram } from './program';
import { flattenPlan, fullPlan, isScheduled, planForDate, revisionForDate } from './schedule';
import type { Exercise, Program, ProgramRevision } from './types';

const ex = (id: string, number: number, order: number, type: Exercise['frequency']['type']): Exercise => ({
  id,
  number,
  order,
  title: null,
  text: id,
  duration_seconds: 60,
  repetitions: null,
  frequency: { type },
  audio: null,
});

const START = '2026-12-14'; // Monday

describe('date arithmetic', () => {
  it('counts calendar days across months, years and leap days', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-01-02', -3)).toBe('2026-12-30');
  });

  it('validates date keys', () => {
    expect(isDateKey('2026-02-29')).toBe(false);
    expect(isDateKey('2028-02-29')).toBe(true);
    expect(isDateKey('2026-13-01')).toBe(false);
  });

  it('knows weekdays', () => {
    expect(weekdayMondayFirst('2026-12-14')).toBe(0);
    expect(weekdayMondayFirst('2026-12-20')).toBe(6);
  });

  it('uses local calendar dates around DST transitions', () => {
    const prev = process.env.TZ;
    try {
      for (const tz of ['Europe/Berlin', 'America/New_York', 'Australia/Sydney']) {
        process.env.TZ = tz;
        // 30 minutes after local midnight on DST-switch days.
        expect(toDateKey(new Date(2026, 2, 29, 0, 30))).toBe('2026-03-29');
        expect(toDateKey(new Date(2026, 9, 25, 0, 30))).toBe('2026-10-25');
        expect(toDateKey(new Date(2026, 2, 8, 23, 30))).toBe('2026-03-08');
        expect(daysBetween(toDateKey(new Date(2026, 2, 1, 0, 5)), toDateKey(new Date(2026, 3, 1, 23, 55)))).toBe(31);
      }
    } finally {
      process.env.TZ = prev;
    }
  });
});

describe('isScheduled', () => {
  it('matches the weekly table from the spec', () => {
    const week = Array.from({ length: 7 }, (_, i) => addDays(START, i));
    const row = (n: number) => week.map((d) => (isScheduled(ex('x', n, 1, 'every_other_day'), START, d) ? '✓' : '—')).join('');
    expect(row(1)).toBe('✓—✓—✓—✓');
    expect(row(2)).toBe('—✓—✓—✓—');
    expect(row(3)).toBe('✓—✓—✓—✓');
    expect(row(4)).toBe('—✓—✓—✓—');
  });

  it('runs daily exercises every day from the start date, never before', () => {
    const daily = ex('d', 2, 1, 'daily');
    expect(isScheduled(daily, START, addDays(START, -1))).toBe(false);
    for (let i = 0; i < 400; i++) expect(isScheduled(daily, START, addDays(START, i))).toBe(true);
  });

  it('never schedules anything before the start date', () => {
    expect(isScheduled(ex('a', 1, 1, 'every_other_day'), START, addDays(START, -1))).toBe(false);
    expect(isScheduled(ex('a', 2, 1, 'every_other_day'), START, addDays(START, -2))).toBe(false);
  });

  it('keeps alternating through month/year boundaries and DST dates', () => {
    const start = '2026-03-27';
    const e1 = ex('a', 1, 1, 'every_other_day');
    let expected = true;
    for (let i = 0; i < 800; i++) {
      expect(isScheduled(e1, start, addDays(start, i))).toBe(expected);
      expected = !expected;
    }
  });

  it('runs every_five_days exercises once per five-day cycle, offset by number', () => {
    const days = Array.from({ length: 10 }, (_, i) => addDays(START, i));
    const row = (n: number) => days.map((d) => (isScheduled(ex('x', n, 1, 'every_five_days'), START, d) ? '✓' : '—')).join('');
    expect(row(1)).toBe('✓————✓————');
    expect(row(2)).toBe('—✓————✓———');
    expect(row(5)).toBe('————✓————✓');
    expect(row(6)).toBe(row(1));
    expect(isScheduled(ex('x', 1, 1, 'every_five_days'), START, addDays(START, -5))).toBe(false);
  });

  it('uses number, not order, for parity', () => {
    const a = ex('a', 1, 2, 'every_other_day');
    const b = ex('b', 2, 1, 'every_other_day');
    expect(isScheduled(a, START, START)).toBe(true);
    expect(isScheduled(b, START, START)).toBe(false);
  });
});

describe('planForDate', () => {
  const program: Program = {
    schema_version: '1.0',
    program_version: '1',
    blocks: [
      { id: 'b2', name: 'B2', order: 2, exercises: [ex('b2-1', 1, 1, 'daily')] },
      {
        id: 'b1',
        name: 'B1',
        order: 1,
        exercises: [ex('b1-3', 3, 1, 'every_other_day'), ex('b1-1', 1, 2, 'daily'), ex('b1-2', 2, 3, 'every_other_day')],
      },
    ],
  };

  it('sorts blocks and exercises by order and drops unscheduled ones', () => {
    const day1 = flattenPlan(planForDate(program, START, START)).map((p) => p.exercise.id);
    expect(day1).toEqual(['b1-3', 'b1-1', 'b2-1']);
    const day2 = flattenPlan(planForDate(program, START, addDays(START, 1))).map((p) => p.exercise.id);
    expect(day2).toEqual(['b1-1', 'b1-2', 'b2-1']);
  });

  it('numbers the day\'s exercises without gaps within each block', () => {
    const positions = (date: string) => planForDate(program, START, date).map((b) => b.items.map((p) => p.position));
    expect(positions(START)).toEqual([[1, 2], [1]]);
    expect(positions(addDays(START, 1))).toEqual([[1, 2], [1]]);
  });

  it('works with the bundled program file', () => {
    const raw = JSON.parse(readFileSync(new URL('../../public/program.json', import.meta.url), 'utf8'));
    const { program: real, issues } = validateProgram(raw);
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    const d1 = planForDate(real!, START, START);
    const d2 = planForDate(real!, START, addDays(START, 1));
    const ids = (p: typeof d1) => flattenPlan(p).map((x) => x.exercise.id);
    expect(ids(d1)).toContain('timbre-03');
    expect(ids(d1)).not.toContain('timbre-04');
    expect(ids(d2)).toContain('timbre-04');
    expect(ids(d2)).not.toContain('timbre-03');
    expect(ids(d1)).toContain('diction-12');
    expect(ids(d2)).toContain('diction-13');
    expect(d1.map((b) => b.block.id)).toEqual(['timbre', 'articulation', 'diction', 'dutch']);
    // 3 daily timbre + 5 daily articulation + 2 daily diction + alternating ones
    expect(ids(d1).length).toBe(3 + 1 + 5 + 2 + 9 + 10);
    expect(ids(d2).length).toBe(3 + 1 + 5 + 2 + 8 + 10);
    const diction = real!.blocks.find((b) => b.id === 'diction')!;
    expect(diction.exercises.map((e) => e.number)).toEqual(diction.exercises.map((_, i) => i + 1));
    expect(d1[0].items.map((i) => i.exercise.id)).toEqual(['timbre-01', 'timbre-02', 'timbre-05', 'timbre-03']);

    const dutch = real!.blocks.find((b) => b.id === 'dutch')!;
    const cycle = Array.from({ length: 5 }, (_, i) =>
      flattenPlan(planForDate(real!, START, addDays(START, i))).filter((x) => x.block.id === 'dutch').map((x) => x.exercise.id),
    );
    expect(cycle.map((c) => c.length)).toEqual([10, 10, 10, 10, 9]);
    expect(new Set(cycle.flat()).size).toBe(dutch.exercises.length);
  });
});

describe('revisionForDate', () => {
  const rev = (seq: number, effectiveFrom: string): ProgramRevision => ({
    seq,
    hash: String(seq),
    programVersion: String(seq),
    schemaVersion: '1.0',
    effectiveFrom,
    savedAt: 0,
    program: { schema_version: '1.0', program_version: String(seq), blocks: [] },
  });

  it('picks the latest revision effective on that date', () => {
    const revs = [rev(1, '2026-12-01'), rev(2, '2026-12-10'), rev(3, '2026-12-10'), rev(4, '2026-12-15')];
    expect(revisionForDate(revs, '2026-12-05')?.seq).toBe(1);
    expect(revisionForDate(revs, '2026-12-10')?.seq).toBe(3);
    expect(revisionForDate(revs, '2026-12-14')?.seq).toBe(3);
    expect(revisionForDate(revs, '2026-12-20')?.seq).toBe(4);
    expect(revisionForDate(revs, '2026-11-01')?.seq).toBe(1);
  });
});

describe('fullPlan', () => {
  it('lists every exercise in display order regardless of schedule', () => {
    const program: Program = {
      schema_version: '1.0',
      program_version: '1',
      blocks: [
        { id: 'b', name: 'B', order: 2, exercises: [ex('b1', 1, 1, 'every_other_day')] },
        { id: 'a', name: 'A', order: 1, exercises: [ex('a2', 2, 2, 'every_other_day'), ex('a1', 1, 1, 'daily')] },
      ],
    };
    expect(flattenPlan(fullPlan(program)).map((p) => [p.exercise.id, p.position])).toEqual([
      ['a1', 1],
      ['a2', 2],
      ['b1', 1],
    ]);
  });
});
