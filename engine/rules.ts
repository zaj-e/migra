import type { Result, Rule } from './types';

const unknown = (reason: string): Result<never> => ({ ok: false, unknown: true, reason });

/**
 * The single rule of a series that is in force on `date` for a person type.
 * Never falls back to a rule for another person type or another date (rule 3).
 */
export function findRule(rules: Rule[], q: { series: string; place: string; personType: string; date: string }): Result<Rule> {
  const hits = rules.filter(
    (r) => r.series === q.series && r.place === q.place && r.applies_to.includes(q.personType) &&
      r.effective_from <= q.date && (r.effective_to === null || q.date <= r.effective_to),
  );
  if (hits.length === 1) return { ok: true, value: hits[0] };
  if (hits.length > 1) return unknown(`Several rules of series ${q.series} apply on ${q.date}; the data checks should have rejected this.`);
  const sameSeries = rules.filter((r) => r.series === q.series && r.place === q.place);
  if (!sameSeries.length) return unknown(`No rule recorded for ${q.series}.`);
  const forType = sameSeries.filter((r) => r.applies_to.includes(q.personType));
  if (!forType.length) return unknown(`The recorded ${q.series} rules apply to ${[...new Set(sameSeries.flatMap((r) => r.applies_to))].join(', ')}, not to ${q.personType}.`);
  return unknown(`No ${q.series} rule is recorded as in force on ${q.date} for ${q.personType}.`);
}
