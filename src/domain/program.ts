import { SUPPORTED_SCHEMA_MAJOR } from '../config';
import type { AudioRef, Block, Exercise, FrequencyType, Program } from './types';

export interface ProgramIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

export interface ValidationResult {
  /** Program with invalid exercises/blocks dropped; null if the file is unusable. */
  program: Program | null;
  issues: ProgramIssue[];
}

const FREQUENCIES: FrequencyType[] = ['daily', 'every_other_day', 'every_five_days'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPosInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function schemaMajor(version: string): number {
  const major = Number.parseInt(String(version).split('.')[0], 10);
  return Number.isFinite(major) ? major : NaN;
}

/**
 * Converts older JSON layouts to the current one. Each entry upgrades from
 * major version N to N+1. Empty for now: 1.x is the first schema.
 */
const SCHEMA_MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

function migrateSchema(raw: Record<string, unknown>, issues: ProgramIssue[]): Record<string, unknown> | null {
  let major = schemaMajor(String(raw.schema_version ?? ''));
  if (!Number.isFinite(major)) {
    issues.push({ level: 'error', path: 'schema_version', message: 'Не указана или некорректна версия схемы' });
    return null;
  }
  if (major > SUPPORTED_SCHEMA_MAJOR) {
    issues.push({ level: 'error', path: 'schema_version', message: `Версия схемы ${raw.schema_version} новее поддерживаемой (${SUPPORTED_SCHEMA_MAJOR}.x). Обновите приложение.` });
    return null;
  }
  let current = raw;
  while (major < SUPPORTED_SCHEMA_MAJOR) {
    const step = SCHEMA_MIGRATIONS[major];
    if (!step) {
      issues.push({ level: 'error', path: 'schema_version', message: `Нет миграции для схемы ${major}.x` });
      return null;
    }
    current = step(current);
    major += 1;
  }
  return current;
}

function validateAudio(raw: unknown, path: string, issues: ProgramIssue[]): AudioRef | null {
  if (raw === null || raw === undefined) return null;
  if (!isObj(raw) || !isNonEmptyString(raw.src)) {
    issues.push({ level: 'warning', path, message: 'Аудио указано некорректно (нужно поле src) — плеер не будет показан' });
    return null;
  }
  return { src: raw.src.trim(), mime_type: typeof raw.mime_type === 'string' ? raw.mime_type : null };
}

function validateExercise(raw: unknown, path: string, issues: ProgramIssue[]): Exercise | null {
  if (!isObj(raw)) {
    issues.push({ level: 'error', path, message: 'Упражнение должно быть объектом' });
    return null;
  }
  const errors: string[] = [];
  if (!isNonEmptyString(raw.id)) errors.push('нет id');
  if (!isPosInt(raw.number)) errors.push('number должен быть целым числом > 0');
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) errors.push('order должен быть числом');
  if (!isNonEmptyString(raw.text)) errors.push('пустой text');
  if (raw.title !== null && raw.title !== undefined && typeof raw.title !== 'string') errors.push('title должен быть строкой или null');

  const hasDuration = raw.duration_seconds !== null && raw.duration_seconds !== undefined;
  const hasReps = raw.repetitions !== null && raw.repetitions !== undefined;
  if (hasDuration === hasReps) errors.push('нужно задать ровно одно из полей duration_seconds или repetitions');
  if (hasDuration && !isPosInt(raw.duration_seconds)) errors.push('duration_seconds должен быть целым числом > 0');
  if (hasReps && !isPosInt(raw.repetitions)) errors.push('repetitions должен быть целым числом > 0');

  const freq = isObj(raw.frequency) ? raw.frequency.type : undefined;
  if (!FREQUENCIES.includes(freq as FrequencyType)) errors.push(`неизвестная периодичность "${String(freq)}"`);

  const label = isNonEmptyString(raw.id) ? `${path} (${raw.id})` : path;
  if (errors.length > 0) {
    issues.push({ level: 'error', path: label, message: `Упражнение пропущено: ${errors.join('; ')}` });
    return null;
  }

  return {
    id: (raw.id as string).trim(),
    number: raw.number as number,
    order: raw.order as number,
    title: isNonEmptyString(raw.title) ? raw.title : null,
    text: raw.text as string,
    duration_seconds: hasDuration ? (raw.duration_seconds as number) : null,
    repetitions: hasReps ? (raw.repetitions as number) : null,
    frequency: { type: freq as FrequencyType },
    audio: validateAudio(raw.audio, `${label}.audio`, issues),
  };
}

export function validateProgram(input: unknown): ValidationResult {
  const issues: ProgramIssue[] = [];
  if (!isObj(input)) {
    return { program: null, issues: [{ level: 'error', path: '', message: 'Файл программы должен быть JSON-объектом' }] };
  }
  const raw = migrateSchema(input, issues);
  if (!raw) return { program: null, issues };

  if (!Array.isArray(raw.blocks)) {
    issues.push({ level: 'error', path: 'blocks', message: 'Поле blocks должно быть массивом' });
    return { program: null, issues };
  }
  if (!isNonEmptyString(raw.program_version)) {
    issues.push({ level: 'warning', path: 'program_version', message: 'Не указана версия программы' });
  }

  const blockIds = new Set<string>();
  const exerciseIds = new Set<string>();
  const blocks: Block[] = [];

  raw.blocks.forEach((rawBlock, bi) => {
    const path = `blocks[${bi}]`;
    if (!isObj(rawBlock) || !isNonEmptyString(rawBlock.id) || !isNonEmptyString(rawBlock.name)) {
      issues.push({ level: 'error', path, message: 'Блок пропущен: нужны id и name' });
      return;
    }
    const id = rawBlock.id.trim();
    if (blockIds.has(id)) {
      issues.push({ level: 'error', path, message: `Блок пропущен: повторяющийся id "${id}"` });
      return;
    }
    blockIds.add(id);
    const order = typeof rawBlock.order === 'number' && Number.isFinite(rawBlock.order) ? rawBlock.order : bi + 1;
    if (order !== rawBlock.order) issues.push({ level: 'warning', path, message: 'У блока нет order — используется позиция в файле' });

    const rawExercises = Array.isArray(rawBlock.exercises) ? rawBlock.exercises : [];
    if (!Array.isArray(rawBlock.exercises)) issues.push({ level: 'warning', path, message: 'У блока нет массива exercises' });

    const numbers = new Map<number, string>();
    const exercises: Exercise[] = [];
    rawExercises.forEach((rawEx, ei) => {
      const ex = validateExercise(rawEx, `${path}.exercises[${ei}]`, issues);
      if (!ex) return;
      if (exerciseIds.has(ex.id)) {
        issues.push({ level: 'error', path: `${path}.exercises[${ei}]`, message: `Упражнение пропущено: повторяющийся id "${ex.id}"` });
        return;
      }
      exerciseIds.add(ex.id);
      const dup = numbers.get(ex.number);
      if (dup) issues.push({ level: 'warning', path: `${path}.exercises[${ei}]`, message: `Номер ${ex.number} уже используется упражнением ${dup}` });
      numbers.set(ex.number, ex.id);
      exercises.push(ex);
    });

    blocks.push({ id, name: rawBlock.name.trim(), order, exercises });
  });

  return {
    program: {
      schema_version: String(raw.schema_version),
      program_version: isNonEmptyString(raw.program_version) ? raw.program_version : '0.0.0',
      blocks,
    },
    issues,
  };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isObj(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** FNV-1a over a canonical serialization: detects content changes even without a version bump. */
export function programHash(program: Program): string {
  const text = stableStringify(program);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + text.length.toString(16);
}

export function exerciseLabel(ex: Pick<Exercise, 'title'>, position: number): string {
  return ex.title ? `${position}. ${ex.title}` : `Упражнение ${position}`;
}

/** One-line preview; when the text starts with a shared instruction paragraph, the material after it is more telling. */
export function exercisePreview(text: string, max = 70): string {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  const source = paragraphs.length > 1 ? paragraphs[1] : text;
  const firstLine = source.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
  return firstLine.length > max ? `${firstLine.slice(0, max - 1).trimEnd()}…` : firstLine;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function exerciseGoal(ex: Pick<Exercise, 'duration_seconds' | 'repetitions'>): string {
  if (ex.duration_seconds !== null) return formatDuration(ex.duration_seconds);
  if (ex.repetitions !== null) return `× ${ex.repetitions}`;
  return '';
}

export function resolveAssetUrl(src: string, base: string = import.meta.env.BASE_URL): string {
  if (/^(https?:)?\/\//.test(src) || src.startsWith('/')) return src;
  return `${base.replace(/\/?$/, '/')}${src}`;
}
