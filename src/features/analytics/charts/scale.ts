import { formatScheduleDate } from '@/features/schedule/format-schedule';
import {
  civilDaysFromYmd,
  dayOfWeekFromDays,
  MINUTES_PER_DAY,
  ymdFromCivilDays,
} from '@/lib/civil-date';

export interface Scale {
  map(value: number): number;
  ticks: Array<{ value: number; label: string }>;
}

type Range = readonly [number, number];

/** Maps `domain` onto `range` linearly; a domain without width maps to the middle of the range. */
function linearMap(domain: Range, range: Range): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (!Number.isFinite(span) || span === 0) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

function ordered(domain: Range): [number, number] {
  return domain[0] <= domain[1] ? [domain[0], domain[1]] : [domain[1], domain[0]];
}

// The tolerance keeps a bound that is a multiple of the step, up to rounding, on its tick.
const EPSILON = 1e-9;

function tickCount(lo: number, hi: number, step: number): number {
  return Math.floor(hi / step + EPSILON) - Math.ceil(lo / step - EPSILON) + 1;
}

/** The decimals a step of 1, 2 or 5 × 10^k needs, so 0.1 + 0.2 never prints as 0.30000000000000004. */
function stepDecimals(step: number): number {
  return Math.max(0, -Math.floor(Math.log10(step) + EPSILON));
}

/** Candidate steps 1, 2 and 5 × 10^k in ascending order, from the one just below `span / limit`. */
function* niceSteps(span: number, limit: number): Generator<number> {
  let exponent = Math.floor(Math.log10(span / limit));
  for (;;) {
    for (const multiple of [1, 2, 5]) {
      yield Number((multiple * 10 ** exponent).toPrecision(12));
    }
    exponent += 1;
  }
}

function tickLimit(maxTicks: number): number {
  return Math.max(2, Math.floor(maxTicks));
}

/**
 * The smallest step of 1, 2 or 5 × 10^k that puts at most `maxTicks` ticks on `[lo, hi]`, or
 * `null` when the domain has no width.
 */
function niceStep(lo: number, hi: number, maxTicks: number): number | null {
  const span = hi - lo;
  if (!Number.isFinite(span) || span <= 0) return null;
  const limit = tickLimit(maxTicks);
  for (const step of niceSteps(span, limit)) {
    if (tickCount(lo, hi, step) <= limit) return step;
  }
  return null;
}

/**
 * Widens `domain` outwards to the nearest ticks of a 1, 2 or 5 × 10^k step, with at most
 * `maxTicks` ticks, so the axis starts and ends on a labelled tick.
 */
export function niceExtent(domain: Range, maxTicks = 6): [number, number] {
  const [lo, hi] = ordered(domain);
  const span = hi - lo;
  if (!Number.isFinite(span) || span <= 0) return [lo, hi];
  const limit = tickLimit(maxTicks);
  for (const step of niceSteps(span, limit)) {
    const decimals = stepDecimals(step);
    const start = Number((Math.floor(lo / step + EPSILON) * step).toFixed(decimals));
    const end = Number((Math.ceil(hi / step - EPSILON) * step).toFixed(decimals));
    if (tickCount(start, end, step) <= limit) return [start, end];
  }
  return [lo, hi];
}

/** A linear scale with ticks on steps of 1, 2 or 5 × 10^k, labelled by `format`. */
export function linearScale(
  domain: Range,
  range: Range,
  format: (value: number) => string,
  maxTicks = 6,
): Scale {
  const [lo, hi] = ordered(domain);
  const step = niceStep(lo, hi, maxTicks);
  const ticks: Scale['ticks'] = [];
  if (step === null) {
    if (Number.isFinite(lo)) ticks.push({ value: lo, label: format(lo) });
  } else {
    const decimals = stepDecimals(step);
    const first = Math.ceil(lo / step - EPSILON);
    const last = Math.floor(hi / step + EPSILON);
    for (let k = first; k <= last; k++) {
      const value = Number((k * step).toFixed(decimals)) || 0;
      ticks.push({ value, label: format(value) });
    }
  }
  return { map: linearMap(domain, range), ticks };
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** A civil minute as the app's date, `DD.MM.YYYY`. */
export function formatChartDate(minute: number): string {
  const { year, month, day } = ymdFromCivilDays(Math.floor(minute / MINUTES_PER_DAY));
  return formatScheduleDate(`${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`);
}

type TimeUnit = 'day' | 'week' | 'month' | 'quarter' | 'year';

/** Tick days (civil day counts) of `unit` × `count` within `[loDay, hiDay]`, up to `limit + 1`. */
function unitTicks(
  unit: TimeUnit,
  count: number,
  loMinute: number,
  hiMinute: number,
  limit: number,
): number[] {
  const days: number[] = [];
  const firstDay = Math.ceil(loMinute / MINUTES_PER_DAY);
  const lastDay = Math.floor(hiMinute / MINUTES_PER_DAY);
  const push = (day: number): boolean => {
    if (day > lastDay) return false;
    if (day >= firstDay) days.push(day);
    return days.length <= limit;
  };

  if (unit === 'day' || unit === 'week') {
    let day = firstDay;
    // ISO weeks start on Monday (day of week 1).
    if (unit === 'week') day += (8 - dayOfWeekFromDays(day)) % 7;
    const stride = unit === 'day' ? 1 : 7;
    while (push(day)) day += stride;
    return days;
  }

  const first = ymdFromCivilDays(firstDay);
  if (unit === 'year') {
    let year = Math.ceil(first.year / count) * count;
    if (civilDaysFromYmd(year, 1, 1) < firstDay) year += count;
    while (push(civilDaysFromYmd(year, 1, 1))) year += count;
    return days;
  }

  const months = unit === 'month' ? 1 : 3;
  // Month index since year 0, aligned to the quarter for quarter steps.
  let index = first.year * 12 + (first.month - 1);
  index = Math.ceil(index / months) * months;
  const dayOf = (i: number) => civilDaysFromYmd(Math.floor(i / 12), (i % 12) + 1, 1);
  if (dayOf(index) < firstDay) index += months;
  while (push(dayOf(index))) index += months;
  return days;
}

function unitLabel(unit: TimeUnit, day: number): string {
  if (unit === 'day' || unit === 'week') return formatChartDate(day * MINUTES_PER_DAY);
  const { year, month } = ymdFromCivilDays(day);
  return unit === 'year' ? String(year) : `${pad2(month)}.${year}`;
}

const YEAR_STEPS = [1, 2, 5];

/**
 * A scale over civil minutes with ticks at 00:00 of each day, Monday, first of the month, first of
 * the quarter or first of the year (or of every 2, 5, 10, … years): the finest unit that fits
 * `maxTicks` ticks. Days and weeks read `DD.MM.YYYY`, months and quarters `MM.YYYY`, years `YYYY`.
 */
export function timeScale(domain: Range, range: Range, maxTicks?: number): Scale {
  const [lo, hi] = ordered(domain);
  const limit = tickLimit(maxTicks ?? Math.abs(range[1] - range[0]) / 80);
  const map = linearMap(domain, range);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { map, ticks: [] };

  const candidates: Array<[TimeUnit, number]> = [
    ['day', 1],
    ['week', 1],
    ['month', 1],
    ['quarter', 1],
  ];
  for (let magnitude = 1; ; magnitude *= 10) {
    for (const step of YEAR_STEPS) candidates.push(['year', step * magnitude]);
    if (magnitude * 10 > Math.max(1, (hi - lo) / (MINUTES_PER_DAY * 365))) break;
  }

  for (const [unit, count] of candidates) {
    const days = unitTicks(unit, count, lo, hi, limit);
    if (days.length <= limit) {
      return {
        map,
        ticks: days.map((day) => ({ value: day * MINUTES_PER_DAY, label: unitLabel(unit, day) })),
      };
    }
  }
  return { map, ticks: [] };
}

/** Evenly spaced categories: each takes one band of the range, and `map` gives its centre. */
export function categoryScale(
  count: number,
  range: Range,
): { map(index: number): number; band: number } {
  const band = (range[1] - range[0]) / Math.max(1, count);
  return { map: (index) => range[0] + band * (index + 0.5), band };
}
