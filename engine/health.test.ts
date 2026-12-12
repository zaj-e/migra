import { describe, it, expect } from 'vitest';
import ieHealth from '../data/rules/ie-health.json';
import peHealth from '../data/rules/pe-health.json';
import { irelandCardIncomeHint, irelandInsuranceCost, irelandPublicOutOfPocket, peruContributionSplit, peruEpsCopayCap, peruEpsOutpatientCopays, peruEssaludVisitCharge } from './health';
import { findRule } from './rules';
import type { Rule } from './types';

const rules = [...ieHealth.rules, ...peHealth.rules] as unknown as Rule[];
const NOW = '2026-12-12';
const ok = <T,>(r: { ok: boolean } & Record<string, unknown>): T => { if (!r.ok) throw new Error(String(r.reason)); return r.value as T; };
type Ins = { loadingShare: number; grossPremium: number; relief: number; netPremium: number };
const ins = (over: Partial<Parameters<typeof irelandInsuranceCost>[0]>) => ok<Ins>(irelandInsuranceCost({ age: 30, basePremium: 1950, boughtWithinNineMonthsOfResidence: false, priorYearsOfCoverAfter34: 0, asOf: NOW, rules, ...over }));

describe('Irish public costs (Citizens Information: ED EUR 100 without referral, inpatient charges abolished 17 Apr 2023, DPS cap EUR 80 a month)', () => {
  const base = { gpVisits: 4, gpFee: { low: 50, high: 70 }, edVisits: 2, monthlyPrescriptionSpend: 30, hasGpVisitCard: false, asOf: NOW, rules };
  it('adds GP visits, emergency visits and prescriptions', () => {
    const r = ok<{ low: number; high: number }>(irelandPublicOutOfPocket(base));
    expect(r.low).toBe(4 * 50 + 0 + 12 * 30);          // 200 + 0 + 360
    expect(r.high).toBe(4 * 70 + 2 * 100 + 12 * 30);   // 280 + 200 + 360
  });
  it('prescriptions are capped at EUR 80 a month; hospital stays cost nothing', () => {
    const r = ok<{ lines: { label: string; low: number }[] }>(irelandPublicOutOfPocket({ ...base, monthlyPrescriptionSpend: 150 }));
    expect(r.lines.find((l) => l.label.startsWith('Prescribed'))!.low).toBe(960); // 12 x 80
    expect(r.lines.find((l) => l.label.startsWith('Public hospital'))!.low).toBe(0);
  });
  it('a GP visit card makes GP visits free', () => {
    const r = ok<{ low: number; high: number }>(irelandPublicOutOfPocket({ ...base, hasGpVisitCard: true }));
    expect(r.low).toBe(360); expect(r.high).toBe(560);
  });
  it('is unknown before the abolition date recorded and for bad input', () => {
    expect(irelandPublicOutOfPocket({ ...base, asOf: '2023-01-01' }).ok).toBe(false);
    expect(irelandPublicOutOfPocket({ ...base, gpVisits: -1 }).ok).toBe(false);
  });
});

describe('medical card and GP visit card income comparison (CI means test: single living alone under 66: medical card 184, GP visit card 418 per week net)', () => {
  it('EUR 863 net a week (net EUR 44,857 a year / 52) is above both basic rates', () => {
    const h = ok<{ aboveMedicalCardBasicRate: boolean; aboveGpVisitCardBasicRate: boolean; gpVisitCardLimit: number }>(irelandCardIncomeHint({ netWeeklyIncome: 863, livingAlone: true, asOf: NOW, rules }));
    expect(h.aboveMedicalCardBasicRate).toBe(true); expect(h.aboveGpVisitCardBasicRate).toBe(true); expect(h.gpVisitCardLimit).toBe(418);
  });
  it('EUR 400 a week is above the medical card rate but below the GP visit card rate; living with family has lower limits', () => {
    const a = ok<{ aboveMedicalCardBasicRate: boolean; aboveGpVisitCardBasicRate: boolean }>(irelandCardIncomeHint({ netWeeklyIncome: 400, livingAlone: true, asOf: NOW, rules }));
    expect(a.aboveMedicalCardBasicRate).toBe(true); expect(a.aboveGpVisitCardBasicRate).toBe(false);
    expect(ok<{ gpVisitCardLimit: number }>(irelandCardIncomeHint({ netWeeklyIncome: 400, livingAlone: false, asOf: NOW, rules })).gpVisitCardLimit).toBe(373);
  });
});

describe('private health insurance (HIA: loading 2% per year over 34, max 70%, none within 9 months of becoming resident; Revenue: relief 20% of the lesser of premium and EUR 1,000)', () => {
  it('first purchase at 49: 15 years x 2% = 30% (HIA example)', () => {
    expect(ins({ age: 49 }).loadingShare).toBeCloseTo(0.30, 10);
  });
  it('age 45 with premium EUR 1,200: loading 22% = 264, gross 1,464, relief capped at 200, net 1,264', () => {
    const r = ins({ age: 45, basePremium: 1200 });
    expect(r.loadingShare).toBeCloseTo(0.22, 10); expect(r.grossPremium).toBe(1464); expect(r.relief).toBe(200); expect(r.netPremium).toBe(1264);
  });
  it('under 35: no loading; EUR 1,950 average gives relief 200 and net 1,750', () => {
    const r = ins({ age: 30 });
    expect(r.loadingShare).toBe(0); expect(r.relief).toBe(200); expect(r.netPremium).toBe(1750);
  });
  it('maximum loading is 70% (age 69 and over)', () => {
    expect(ins({ age: 69 }).loadingShare).toBeCloseTo(0.70, 10);
    expect(ins({ age: 80 }).loadingShare).toBeCloseTo(0.70, 10);
  });
  it('buying within nine months of becoming resident means no loading, even at 45', () => {
    expect(ins({ age: 45, boughtWithinNineMonthsOfResidence: true }).loadingShare).toBe(0);
  });
  it('earlier cover reduces the loading year for year: 40 years old with 5 years of prior cover after 34 -> 1 year = 2%', () => {
    expect(ins({ age: 40, priorYearsOfCoverAfter34: 5 }).loadingShare).toBeCloseTo(0.02, 10);
  });
  it('relief on a premium below EUR 1,000 is 20% of it', () => {
    expect(ins({ age: 30, basePremium: 800 }).relief).toBe(160);
  });
});

describe('Peru (EsSalud 9% paid by the employer; an EPS gets 2.25% and EsSalud keeps 6.75%; EPS copays capped at 2% / 10% of monthly income)', () => {
  it('monthly gross S/ 8,000: employer pays 720; with an EPS: 180 to the EPS and 540 to EsSalud', () => {
    const s = ok<{ employerEssalud: number; employerEps: number; employerTotal: number }>(peruContributionSplit({ monthlyGross: 8000, asOf: NOW, rules }));
    expect(s.employerTotal).toBe(720); expect(s.employerEps).toBe(180); expect(s.employerEssalud).toBe(540);
  });
  it('copay ceiling for S/ 8,000 a month: S/ 160 per outpatient attention, S/ 800 per hospital attention; some care has no copay', () => {
    const c = ok<{ outpatientMax: number; inpatientMax: number; noCopayFor: string[] }>(peruEpsCopayCap({ monthlyIncome: 8000, asOf: NOW, rules }));
    expect(c.outpatientMax).toBe(160); expect(c.inpatientMax).toBe(800); expect(c.noCopayFor).toContain('emergency care');
  });
  it('six outpatient visits cost between 0 and 960 a year in copays', () => {
    const r = ok<{ low: number; high: number }>(peruEpsOutpatientCopays({ visits: 6, monthlyIncome: 8000, asOf: NOW, rules }));
    expect(r.low).toBe(0); expect(r.high).toBe(960);
  });
  it('the per-visit charge inside EsSalud is unknown, not zero', () => {
    expect(peruEssaludVisitCharge().ok).toBe(false);
  });
  it('rules for formal employees are not applied to other person types', () => {
    expect(findRule(rules, { series: 'pe-eps-copay-cap', place: 'pe', personType: 'pe-mortgage-applicant', date: NOW }).ok).toBe(false);
  });
});
