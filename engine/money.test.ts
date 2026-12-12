import { describe, it, expect } from 'vitest';
import ieRules from '../data/rules/ie-money.json';
import peRules from '../data/rules/pe-money.json';
import { findRule } from './rules';
import { eurToPen, irelandNetPay, penToEur, peruNetPay, peruNetPayAcrossAfps, priceLevelRatio } from './money';
import type { Rule } from './types';

const rules = [...ieRules.rules, ...peRules.rules] as unknown as Rule[];
const NOW = '2026-12-12';
const ie = (grossAnnual: number, asOf = NOW) => irelandNetPay({ grossAnnual, asOf, household: 'single', rules });
const val = <T,>(r: { ok: boolean } & Record<string, unknown>): T => { if (!r.ok) throw new Error(String(r.reason)); return r.value as T; };
type IeNet = ReturnType<typeof irelandNetPay> extends infer R ? R extends { ok: true; value: infer V } ? V : never : never;
const line = (n: IeNet, label: string) => n.deductions.find((d) => d.label.startsWith(label))!.annual;

// Expected values below are worked by hand from the published rules, not by running the code.
describe('Ireland net pay, single PAYE employee, 2026 rules in force on 2026-12-12', () => {
  // Revenue: 20% to EUR 44,000, 40% above; Personal + Employee credit EUR 2,000 each (revenue.ie tax-rate-band, personal-tax-credit, employee-tax-credit).
  // USC 2026: 0.5% to 12,012; 2% to 28,700; 3% to 70,044; 8% above (revenue.ie USC standard rates).
  // PRSI Class A 4.35% from 1 Oct 2026 (DSP mid-year advance notice, June 2026).
  it('EUR 60,000', () => {
    const n = val<IeNet>(ie(60000));
    expect(line(n, 'Income tax')).toBe(11200);          // 8,800 + 6,400 - 4,000
    expect(line(n, 'USC')).toBe(1332.82);               // 60.06 + 333.76 + 939
    expect(line(n, 'PRSI')).toBe(2610);                 // 4.35% of 60,000
    expect(n.netAnnual).toBe(44857.18);
    expect(n.netMonthly).toBe(3738.1);
  });
  it('EUR 30,000 (all income within the 20% band; tax after credits is 2,000)', () => {
    const n = val<IeNet>(ie(30000));
    expect(line(n, 'Income tax')).toBe(2000);
    expect(line(n, 'USC')).toBe(432.82);
    expect(line(n, 'PRSI')).toBe(1305);
    expect(n.netAnnual).toBe(26262.18);
  });
  it('EUR 20,000 sits in the PRSI credit taper (EUR 352.01-424/week): credit reduces PRSI (DSP PRSI guide)', () => {
    const n = val<IeNet>(ie(20000));
    expect(line(n, 'Income tax')).toBe(0);              // 4,000 tax - 4,000 credits
    expect(line(n, 'USC')).toBe(219.82);
    expect(line(n, 'PRSI')).toBeCloseTo(528.6, 1);      // 870 - 52 x (12 - (384.615-352.01)/6)
  });
  it('no USC at or below EUR 13,000 and no PRSI at or below EUR 352/week (EUR 18,304/yr)', () => {
    expect(line(val<IeNet>(ie(13000)), 'USC')).toBe(0);
    expect(line(val<IeNet>(ie(18304)), 'PRSI')).toBe(0);
  });
  it('credits cannot make tax negative; Employee credit capped at 20% of income below EUR 10,000', () => {
    expect(line(val<IeNet>(ie(5000)), 'Income tax')).toBe(0);
  });
  it('uses the PRSI rate in force on the date: 4.2% before 1 Oct 2026', () => {
    expect(line(val<IeNet>(ie(60000, '2026-06-01')), 'PRSI')).toBe(2520);
  });
  it('2027 announced rules (Dept of Finance, Budget 2027): band 46,500, credits 2,125, USC 2% ceiling 30,300', () => {
    const r = ie(60000, '2027-01-15');
    const n = val<IeNet>(r);
    expect(line(n, 'Income tax')).toBe(10450);          // 9,300 + 5,400 - 4,250
    expect(line(n, 'USC')).toBe(1316.82);               // 60.06 + 365.76 + 891
    expect(n.netAnnual).toBe(45623.18);
    expect(n.warnings.join(' ')).toMatch(/announced/);
  });
  it('is unknown for any household other than single, and for dates before the first recorded rule', () => {
    const r = irelandNetPay({ grossAnnual: 60000, asOf: NOW, household: 'married' as never, rules });
    expect(r.ok).toBe(false);
    expect(ie(60000, '2024-06-01').ok).toBe(false);
  });
});

describe('rule lookup never crosses person types (rule 3)', () => {
  it('a non-resident has no recorded income-tax rule', () => {
    const r = findRule(rules, { series: 'ie-income-tax-bands', place: 'ie', personType: 'ie-non-resident', date: NOW });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/ie-resident-employee/);
  });
});

describe('Peru net pay, general private regime, monthly gross S/ 8,000, UIT 2026 = S/ 5,500', () => {
  // SUNAT: deduct 7 UIT (38,500); 8% to 5 UIT (27,500), 14% to 20 UIT. Gratificaciones: 2 x salary + 9% bonus (MTPE guide). ONP 13% (SUNAT).
  const base = { monthlyGross: 8000, eps: false, asOf: NOW, rules };
  it('ONP', () => {
    const r = val<ReturnType<typeof peruNetPay> extends infer R ? R extends { ok: true; value: infer V } ? V : never : never>(peruNetPay({ ...base, pension: { system: 'ONP' } }));
    expect(r.grossAnnual).toBe(113440);                 // 96,000 + 16,000 + 1,440
    expect(r.deductions[0].annual).toBe(8841.6);        // 2,200 + 47,440 x 14%
    expect(r.deductions[1].annual).toBe(12480);         // 13% x 8,000 x 12
    expect(r.netAnnual).toBe(92118.4);
    expect(r.netMonthly).toBe(7676.53);
    expect(r.ctsAnnual).toBe(9333.33);                  // 8,000 + 8,000/6 (TUO D.S. 001-97-TR)
    expect(r.netMonthlyIncludingCts).toBe(8454.31);
  });
  it('AFP Habitat: 10% + 1.37% premium + 1.47% flow commission (unverified SBS figures)', () => {
    const r = val<{ netAnnual: number; warnings: string[]; deductions: { annual: number }[] }>(peruNetPay({ ...base, pension: { system: 'AFP', afp: 'habitat' } }));
    expect(r.deductions[1].annual).toBe(12326.4);       // 12 x (800 + 109.6 + 117.6)
    expect(r.netAnnual).toBe(92272);
    expect(r.warnings.join(' ')).toMatch(/unverified/);
  });
  it('EPS lowers the extraordinary bonus to 6.75%', () => {
    const r = val<{ grossAnnual: number; netAnnual: number }>(peruNetPay({ ...base, eps: true, pension: { system: 'ONP' } }));
    expect(r.grossAnnual).toBe(113080);
    expect(r.netAnnual).toBe(91808.8);
  });
  it('returns a low-high range across the four AFPs, with no central value', () => {
    const r = val<{ low: { netAnnual: number }; high: { netAnnual: number } }>(peruNetPayAcrossAfps(base));
    expect(r.low.netAnnual).toBeLessThan(r.high.netAnnual);
    expect(r.high.netAnnual).toBe(92272);                // Habitat is the cheapest listed commission
  });
  it('is unknown in 2027 because the UIT 2027 is not published', () => {
    const r = peruNetPay({ ...base, asOf: '2027-02-01', pension: { system: 'ONP' } });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/pe-uit/);
  });
});

describe('currency and price level', () => {
  // BCRP USD/PEN 3.4764 and ECB USD/EUR 1.0855, both 2026-12-10.
  const pen = { value: 3.4764, date: '2026-12-10', ruleOrPointId: 'fx-pen-per-usd-bcrp-2026-12-10' };
  const eur = { value: 1.0855, date: '2026-12-10', ruleOrPointId: 'fx-usd-per-eur-ecb-2026-12-10' };
  it('builds the EUR/PEN cross rate and shows both dated inputs', () => {
    const c = eurToPen(100, pen, eur);
    expect(c.amount).toBeCloseTo(377.36, 2);            // 100 x 3.4764 x 1.0855
    expect(c.rateDates).toEqual(['2026-12-10', '2026-12-10']);
    expect(c.warnings).toEqual([]);
    expect(penToEur(377.36, pen, eur).amount).toBeCloseTo(100, 1);
  });
  it('warns when the two observations are far apart', () => {
    expect(eurToPen(1, pen, { ...eur, date: '2026-11-20' }).warnings[0]).toMatch(/days apart/);
  });
  it('price level ratio uses the same World Bank method for both countries', () => {
    // IE 0.903963/0.884969 = 1.0215; PE 1.92703/3.56706 = 0.5402; ratio about 1.89
    expect(priceLevelRatio({ ppp: 0.903963, fx: 0.884969 }, { ppp: 1.92703, fx: 3.56706 })).toBeCloseTo(1.89, 2);
  });
});
