// Work-permit checks and trend arithmetic. Pure functions; every threshold comes from a sourced rule.
import { freshUntil } from './freshness';
import { findRule } from './rules';
import type { Result, Rule } from './types';

const fail = (reason: string): Result<never> => ({ ok: false, unknown: true, reason });
const CA = 'ie-critical-skills-applicant';
const S1 = 'ie-stamp1-critical-skills';

/** Percent change from `from` to `to`, e.g. employment a year earlier vs now. */
export function percentChange(from: number, to: number): Result<number> {
  if (!(from > 0)) return fail('The earlier value must be above zero.');
  return { ok: true, value: ((to - from) / from) * 100 };
}

export type Status = 'pass' | 'fail' | 'depends' | 'unknown';
export interface Check { id: string; label: string; status: Status; detail: string }

/** Pass at or above every published value, fail below every published value, 'depends' when sources disagree about a value in between. */
function against(salary: number, values: number[]): { status: Status; lo: number; hi: number } {
  const lo = Math.min(...values), hi = Math.max(...values);
  return { status: salary >= hi ? 'pass' : salary < lo ? 'fail' : 'depends', lo, hi };
}
const eur = (n: number) => `€${n.toLocaleString('en-IE')}`;

export interface CsepInput {
  offeredSalary: number;
  hasRelevantDegree: boolean | null;
  graduatedWithin12Months: boolean | null;
  jobOfferYears: number | null;
  /** Whether the job falls under a Critical Skills Occupations List group. null = not known (the default for DevOps / Platform roles). */
  onCsol: boolean | null;
  asOf: string;
  rules: Rule[];
}

/**
 * A checklist of the Critical Skills Employment Permit salary and qualification conditions.
 * It returns one status per condition and NEVER an overall "eligible" verdict: the Department decides.
 */
export function criticalSkillsChecks(i: CsepInput): Result<{ checks: Check[]; ruleIds: string[]; warnings: string[] }> {
  const sal = findRule(i.rules, { series: 'ie-csep-minimum-salary', place: 'ie', personType: CA, date: i.asOf });
  if (!sal.ok) return sal;
  const cond = findRule(i.rules, { series: 'ie-csep-conditions', place: 'ie', personType: CA, date: i.asOf });
  if (!cond.ok) return cond;
  const p = sal.value.parameters as { csep_with_degree: number; csep_without_degree: number; csep_graduate: number; alternative_published?: { csep_with_degree?: number[]; csep_graduate?: number[] } };
  const c = cond.value.parameters as { min_job_offer_years: number };
  const checks: Check[] = [];
  const routeA = against(i.offeredSalary, [p.csep_with_degree, ...(p.alternative_published?.csep_with_degree ?? [])]);
  const routeB = against(i.offeredSalary, [p.csep_without_degree]);
  const routeG = against(i.offeredSalary, [p.csep_graduate, ...(p.alternative_published?.csep_graduate ?? [])]);
  const range = (r: { lo: number; hi: number }) => (r.lo === r.hi ? eur(r.lo) : `${eur(r.lo)} or ${eur(r.hi)} depending on the source`);

  const listed = (label: string) => `${label}: salary ${eur(i.offeredSalary)}`;
  if (i.onCsol === true || i.onCsol === null) {
    const prefix = i.onCsol === null ? 'If the job is on the Critical Skills Occupations List' : 'Job is on the Critical Skills Occupations List';
    checks.push({ id: 'salary-listed', label: `${prefix}: minimum salary ${range(routeA)}`, status: i.onCsol === null && routeA.status === 'pass' ? 'pass' : routeA.status, detail: `${listed('Listed route')} against ${range(routeA)}. ${routeA.status === 'depends' ? 'The Department\'s own pages show both figures: ask which applies.' : ''}`.trim() });
    if (i.graduatedWithin12Months === true) checks.push({ id: 'salary-graduate', label: `Recent graduate in a listed occupation: minimum salary ${range(routeG)}`, status: routeG.status, detail: `${listed('Graduate route')} against ${range(routeG)}.` });
  }
  if (i.onCsol === false || i.onCsol === null) {
    checks.push({ id: 'salary-unlisted', label: `${i.onCsol === null ? 'If the job is not on the list' : 'Job is not on the list'}: minimum salary ${range(routeB)}`, status: routeB.status, detail: `${listed('Other eligible occupations')} against ${range(routeB)}.` });
  }
  if (i.onCsol === null) checks.push({ id: 'on-csol', label: 'Is the job on the Critical Skills Occupations List?', status: 'unknown', detail: 'DevOps Engineer and Platform Engineer are not named on the list; ICT groups 2133 to 2137 and 2139 are. It depends on the job\'s duties: the Department or the employer must confirm.' });
  checks.push({ id: 'degree', label: 'Relevant degree (needed for the listed-occupation salary route)', status: i.hasRelevantDegree === null ? 'unknown' : i.hasRelevantDegree ? 'pass' : 'fail', detail: i.hasRelevantDegree === false ? 'Without a relevant degree only the higher unlisted-occupation salary route applies (a degree or equivalent experience is needed there).' : 'The Department assesses whether the qualification is relevant.' });
  checks.push({ id: 'offer-length', label: `Job offer of at least ${c.min_job_offer_years} years`, status: i.jobOfferYears === null ? 'unknown' : i.jobOfferYears >= c.min_job_offer_years ? 'pass' : 'fail', detail: 'Shorter offers can use a General Employment Permit, which is not covered here.' });
  return { ok: true, value: { checks, ruleIds: [sal.value.id, cond.value.id], warnings: ['This is a checklist of published conditions, not a decision or advice. The Department of Enterprise decides each application.'] } };
}

/** Earliest date to apply for Stamp 4: the rule's number of months after employment started (Stamp 1, Critical Skills permit). */
export function stamp4EarliestDate(i: { employmentStart: string; asOf: string; rules: Rule[] }): Result<{ date: string; months: number; ruleId: string }> {
  const r = findRule(i.rules, { series: 'ie-stamp4-critical-skills', place: 'ie', personType: S1, date: i.asOf });
  if (!r.ok) return r;
  const months = (r.value.parameters as { months_from_start_of_employment: number }).months_from_start_of_employment;
  return { ok: true, value: { date: freshUntil(i.employmentStart, months), months, ruleId: r.value.id } };
}

/** Earliest date a first-time permit holder can be considered for a new permit with another employer. */
export function earliestEmployerChange(i: { employmentStart: string; asOf: string; rules: Rule[] }): Result<{ date: string; months: number; ruleId: string }> {
  const r = findRule(i.rules, { series: 'ie-csep-conditions', place: 'ie', personType: CA, date: i.asOf });
  if (!r.ok) return r;
  const months = (r.value.parameters as { min_months_with_first_employer: number }).min_months_with_first_employer;
  return { ok: true, value: { date: freshUntil(i.employmentStart, months), months, ruleId: r.value.id } };
}

/** Whether Irish lenders accept a Stamp 1 Critical Skills permit holder: recorded as unknown, with the evidence found. */
export function lenderAcceptance(i: { asOf: string; rules: Rule[] }): Result<never> & { evidence?: string[] } {
  const r = findRule(i.rules, { series: 'ie-lender-permit-holders', place: 'ie', personType: S1, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { accepted: boolean | null; evidence: string[] };
  if (p.accepted !== null) throw new Error('A recorded lender acceptance rule needs its own handling.');
  return { ok: false, unknown: true, reason: 'No lender policy for Stamp 1 Critical Skills permit holders was found on a lender\'s own page.', evidence: p.evidence };
}
