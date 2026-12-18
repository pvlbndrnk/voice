import { describe, expect, it } from 'vitest';
import { programHash, validateProgram } from './program';

const valid = () => ({
  schema_version: '1.0',
  program_version: '1.0.0',
  blocks: [
    {
      id: 'a',
      name: 'A',
      order: 1,
      exercises: [
        { id: 'a-1', number: 1, order: 1, title: null, text: 'x', duration_seconds: 10, repetitions: null, frequency: { type: 'daily' }, audio: null },
      ],
    },
  ],
});

describe('validateProgram', () => {
  it('accepts a valid program', () => {
    const { program, issues } = validateProgram(valid());
    expect(issues).toEqual([]);
    expect(program?.blocks[0].exercises[0].id).toBe('a-1');
  });

  it('drops exercises with both or neither duration/repetitions', () => {
    const p = valid();
    p.blocks[0].exercises.push(
      { id: 'a-2', number: 2, order: 2, title: null, text: 'y', duration_seconds: 10, repetitions: 5 as never, frequency: { type: 'daily' }, audio: null },
      { id: 'a-3', number: 3, order: 3, title: null, text: 'z', duration_seconds: null as never, repetitions: null, frequency: { type: 'daily' }, audio: null },
    );
    const { program, issues } = validateProgram(p);
    expect(program?.blocks[0].exercises.map((e) => e.id)).toEqual(['a-1']);
    expect(issues.filter((i) => i.level === 'error')).toHaveLength(2);
  });

  it('rejects unknown frequency and duplicate ids', () => {
    const p = valid();
    p.blocks[0].exercises.push(
      { ...p.blocks[0].exercises[0], number: 2 },
      { ...p.blocks[0].exercises[0], id: 'a-9', frequency: { type: 'weekly' } },
    );
    const { program, issues } = validateProgram(p);
    expect(program?.blocks[0].exercises).toHaveLength(1);
    expect(issues.map((i) => i.message).join('\n')).toMatch(/повторяющийся id/);
    expect(issues.map((i) => i.message).join('\n')).toMatch(/weekly/);
  });

  it('rejects newer schema majors', () => {
    expect(validateProgram({ ...valid(), schema_version: '2.0' }).program).toBeNull();
  });

  it('supports any number of blocks', () => {
    const p = valid();
    for (let i = 0; i < 5; i++) p.blocks.push({ ...p.blocks[0], id: `extra-${i}`, exercises: [] });
    expect(validateProgram(p).program?.blocks).toHaveLength(6);
  });

  it('keeps text verbatim', () => {
    const p = valid();
    p.blocks[0].exercises[0].text = '  Строка 1\nСтрока 2  ';
    expect(validateProgram(p).program?.blocks[0].exercises[0].text).toBe('  Строка 1\nСтрока 2  ');
  });
});

describe('programHash', () => {
  it('is independent of key order and sensitive to content', () => {
    const a = valid();
    const b = JSON.parse(JSON.stringify(a));
    const reordered = { blocks: b.blocks, program_version: b.program_version, schema_version: b.schema_version };
    expect(programHash(validateProgram(a).program!)).toBe(programHash(validateProgram(reordered).program!));
    b.blocks[0].exercises[0].text = 'changed';
    expect(programHash(validateProgram(a).program!)).not.toBe(programHash(validateProgram(b).program!));
  });
});

describe('exercisePreview', () => {
  it('skips a leading instruction paragraph', async () => {
    const { exercisePreview } = await import('./program');
    expect(exercisePreview('Повтори.\n\nТечет речка, печет печка.')).toBe('Течет речка, печет печка.');
    expect(exercisePreview('ОООО')).toBe('ОООО');
  });
});
