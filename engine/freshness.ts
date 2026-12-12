import type { DataPoint, Metric, Rule } from './types';

const DAY = 86_400_000;
const toUtc = (iso: string): number => Date.parse(iso + 'T00:00:00Z');

/** Last calendar day on which a figure retrieved on `iso` is still fresh: iso + `months` months (day clamped). */
export function freshUntil(iso: string, months: number): string {
  const d = new Date(toUtc(iso));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

/** Stale = today is after retrieved_on + freshness policy. */
export function isStale(retrievedOn: string, freshnessMonths: number, today: string): boolean {
  return toUtc(today) > toUtc(freshUntil(retrievedOn, freshnessMonths));
}

/** Oldest retrieved_on among the items, so the header never overstates freshness. Null if none. */
export function oldestRetrieved(items: { retrieved_on: string }[]): string | null {
  if (!items.length) return null;
  return items.reduce((min, x) => (x.retrieved_on < min ? x.retrieved_on : min), items[0].retrieved_on);
}

export const DEFAULT_RULE_FRESHNESS_MONTHS = 12;

/** A figure's age is measured from the end of the period it describes when known, else from when it was retrieved. */
export function pointStaleBasis(dp: Pick<DataPoint, 'period_end' | 'retrieved_on'>): string {
  return dp.period_end ?? dp.retrieved_on;
}

export function pointFreshnessMonths(dp: DataPoint, metrics: Metric[]): number | null {
  return metrics.find((m) => m.id === dp.metric)?.freshness_months ?? null;
}
export function ruleFreshnessMonths(r: Rule): number {
  return r.freshness_months ?? DEFAULT_RULE_FRESHNESS_MONTHS;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY);
}
