import type { DateKey } from './types';

// Calendar arithmetic is done on integer day numbers (proleptic Gregorian,
// days since 1970-01-01), so time zones and DST never affect the result.

export function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(z: number): { y: number; m: number; d: number } {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function makeKey(y: number, m: number, d: number): DateKey {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function parseKey(key: DateKey): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) throw new Error(`Invalid date key: ${key}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function isDateKey(value: unknown): value is DateKey {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parseKey(value);
  const back = civilFromDays(daysFromCivil(y, m, d));
  return back.y === y && back.m === m && back.d === d;
}

export function dayNumber(key: DateKey): number {
  const { y, m, d } = parseKey(key);
  return daysFromCivil(y, m, d);
}

export function keyFromDayNumber(n: number): DateKey {
  const { y, m, d } = civilFromDays(n);
  return makeKey(y, m, d);
}

/** Local calendar date of the given instant. */
export function toDateKey(date: Date = new Date()): DateKey {
  return makeKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function todayKey(): DateKey {
  return toDateKey(new Date());
}

export function daysBetween(from: DateKey, to: DateKey): number {
  return dayNumber(to) - dayNumber(from);
}

export function addDays(key: DateKey, n: number): DateKey {
  return keyFromDayNumber(dayNumber(key) + n);
}

export function daysInMonth(y: number, m: number): number {
  return m === 12 ? daysFromCivil(y + 1, 1, 1) - daysFromCivil(y, 12, 1) : daysFromCivil(y, m + 1, 1) - daysFromCivil(y, m, 1);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayMondayFirst(key: DateKey): number {
  // 1970-01-01 was a Thursday (index 3).
  return (((dayNumber(key) + 3) % 7) + 7) % 7;
}

/** Local Date at noon, for display formatting only. */
export function keyToLocalDate(key: DateKey): Date {
  const { y, m, d } = parseKey(key);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function formatLongDate(key: DateKey): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(keyToLocalDate(key));
}

export function formatFullDate(key: DateKey): string {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(keyToLocalDate(key));
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

export function monthName(m: number): string {
  return MONTHS[m - 1];
}
