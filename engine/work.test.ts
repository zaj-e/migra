import { describe, it, expect } from 'vitest';
import ieWork from '../data/rules/ie-work.json';
import { criticalSkillsChecks, earliestEmployerChange, lenderAcceptance, percentChange, stamp4EarliestDate } from './work';
import { findRule } from './rules';
import type { Rule } from './types';

const rules = ieWork.rules as unknown as Rule[];
const NOW = '2026-12-12';
const base = { hasRelevantDegree: true, graduatedWithin12Months: false, jobOfferYears: 2, onCsol: true as boolean | null, asOf: NOW, rules };
const run = (over: Partial<Parameters<typeof criticalSkillsChecks>[0]> & { offeredSalary: number }) => {
  const r = criticalSkillsChecks({ ...base, ...over });
  if (!r.ok) throw new Error(r.reason);
  return r.value.checks;
};
const status = (checks: { id: string; status: string }[], id: string) => checks.find((c) => c.id === id)?.status;

describe('percentChange (hand-worked)', () => {
  it('CSO information and communication employment 2025Q3 114,200 -> 2026Q3 112,400 is -1.58%', () => {
    const r = percentChange(114200, 112400);
    expect(r.ok && r.value).toBeCloseTo(-1.5762, 3);       // -1,800 / 114,200
  });
  it('Indeed postings index 105.68 -> 104.4 is about -1.21%', () => {
    const r = percentChange(105.68, 104.4);
    expect(r.ok && r.value).toBeCloseTo(-1.2112, 3);       // -1.28 / 105.68
  });
  it('rejects a zero base', () => { expect(percentChange(0, 5).ok).toBe(false); });
});

describe('Critical Skills salary thresholds (Dept of Enterprise roadmap: EUR 40,904 / 68,911 / graduate 36,848 from 1 March 2026)', () => {
  it('listed occupation, degree: pass at 45,000, fail at 40,000', () => {
    expect(status(run({ offeredSalary: 45000 }), 'salary-listed')).toBe('pass');
    expect(status(run({ offeredSalary: 40000 }), 'salary-listed')).toBe('fail');
  });
  it('a salary between 40,904 and 40,909 depends on which of the Department\'s own pages applies (rule 4)', () => {
    const c = run({ offeredSalary: 40906 });
    expect(status(c, 'salary-listed')).toBe('depends');
    expect(c.find((x) => x.id === 'salary-listed')!.label).toMatch(/40,904 or .?40,909/);
    expect(status(run({ offeredSalary: 40904 }), 'salary-listed')).toBe('depends');
    expect(status(run({ offeredSalary: 40909 }), 'salary-listed')).toBe('pass');
  });
  it('recent graduate route 36,848 / 36,849', () => {
    expect(status(run({ offeredSalary: 37000, graduatedWithin12Months: true }), 'salary-graduate')).toBe('pass');
    expect(status(run({ offeredSalary: 36848.5, graduatedWithin12Months: true }), 'salary-graduate')).toBe('depends');
    expect(status(run({ offeredSalary: 36000, graduatedWithin12Months: true }), 'salary-graduate')).toBe('fail');
  });
  it('not on the list: needs 68,911', () => {
    expect(status(run({ offeredSalary: 60000, onCsol: false }), 'salary-unlisted')).toBe('fail');
    expect(status(run({ offeredSalary: 70000, onCsol: false }), 'salary-unlisted')).toBe('pass');
    expect(status(run({ offeredSalary: 60000, onCsol: false }), 'salary-listed')).toBeUndefined();
  });
  it('unknown listing (DevOps/Platform are not named): shows both routes plus an unknown, never a verdict', () => {
    const c = run({ offeredSalary: 60000, onCsol: null });
    expect(status(c, 'on-csol')).toBe('unknown');
    expect(status(c, 'salary-listed')).toBe('pass');
    expect(status(c, 'salary-unlisted')).toBe('fail');
  });
  it('degree and offer length', () => {
    expect(status(run({ offeredSalary: 60000, hasRelevantDegree: false }), 'degree')).toBe('fail');
    expect(status(run({ offeredSalary: 60000, hasRelevantDegree: null }), 'degree')).toBe('unknown');
    expect(status(run({ offeredSalary: 60000, jobOfferYears: 1 }), 'offer-length')).toBe('fail');
  });
  it('is unknown before the 2026 thresholds took effect and for the wrong person type', () => {
    expect(criticalSkillsChecks({ ...base, offeredSalary: 50000, asOf: '2026-02-01' }).ok).toBe(false);
    const r = findRule(rules, { series: 'ie-csep-minimum-salary', place: 'ie', personType: 'ie-non-resident', date: NOW });
    expect(r.ok).toBe(false);
  });
});

describe('timelines (Immigration Service Delivery: Stamp 4 after 21 months; Dept of Enterprise: 9 months with first employer)', () => {
  it('Stamp 4: start 2026-09-15 -> 2028-06-15', () => {
    const r = stamp4EarliestDate({ employmentStart: '2026-09-15', asOf: NOW, rules });
    expect(r.ok && r.value.date).toBe('2028-06-15');
    expect(r.ok && r.value.months).toBe(21);
  });
  it('first-employer minimum: start 2026-05-31 -> 2027-02-28 (day clamped)', () => {
    const r = earliestEmployerChange({ employmentStart: '2026-05-31', asOf: NOW, rules });
    expect(r.ok && r.value.date).toBe('2027-02-28');
  });
  it('the Stamp 4 rule is for Stamp 1 Critical Skills holders only, not for the applicant person type', () => {
    expect(findRule(rules, { series: 'ie-stamp4-critical-skills', place: 'ie', personType: 'ie-critical-skills-applicant', date: NOW }).ok).toBe(false);
  });
});

describe('lenders', () => {
  it('acceptance of Stamp 1 permit holders is unknown, with the evidence listed; nothing is guessed', () => {
    const r = lenderAcceptance({ asOf: NOW, rules });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/No lender policy/);
    expect(r.evidence?.length).toBeGreaterThan(1);
  });
  it('no lender rule exists for the non-resident type, so a non-resident deposit rule cannot leak across', () => {
    expect(findRule(rules, { series: 'ie-lender-permit-holders', place: 'ie', personType: 'ie-non-resident', date: NOW }).ok).toBe(false);
  });
});
