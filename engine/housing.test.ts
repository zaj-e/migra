import { describe, it, expect } from 'vitest';
import ieHousing from '../data/rules/ie-housing.json';
import peHousing from '../data/rules/pe-housing.json';
import peMoney from '../data/rules/pe-money.json';
import { irelandBuyingCosts, irelandMaxLoan, irelandMaxTerm, irelandStampDuty, monthlyRate, monthsToSave, mortgagePayment, paymentShare, peruAlcabala, peruBuyingCosts, peruMaxLoan, rentFromPer } from './housing';
import type { Rule } from './types';

const rules = [...ieHousing.rules, ...peHousing.rules, ...peMoney.rules] as unknown as Rule[];
const NOW = '2026-12-12';
const ok = <T,>(r: { ok: boolean } & Record<string, unknown>): T => { if (!r.ok) throw new Error(String(r.reason)); return r.value as T; };

describe('rates (rule 7: TEA is not divided by 12)', () => {
  it('converts a TEA to its equivalent monthly rate', () => {
    // 1.0747^(1/12) - 1 = 0.0060216; TEA/12 would be 0.0062250.
    expect(monthlyRate(7.47, 'effective')).toBeCloseTo(0.0060216, 6);
    expect(Math.abs(monthlyRate(7.47, 'effective') - 0.0747 / 12)).toBeGreaterThan(0.0001); // not TEA / 12
    expect(monthlyRate(12, 'nominal')).toBe(0.01);
    expect(Math.pow(1 + monthlyRate(7.47, 'effective'), 12) - 1).toBeCloseTo(0.0747, 10);
  });
});

describe('mortgage payment', () => {
  it('matches the standard annuity example: 200,000 at 6% nominal over 30 years = 1,199.10 per month', () => {
    const p = ok<{ monthly: number; totalInterest: number }>(mortgagePayment({ principal: 200000, annualRatePct: 6, years: 30, convention: 'nominal' }));
    expect(p.monthly).toBe(1199.1);
    expect(p.totalInterest).toBeCloseTo(1199.1 * 360 - 200000, 0);
  });
  it('a TEA loan costs less per month than the same number used as a nominal rate', () => {
    const tea = ok<{ monthly: number }>(mortgagePayment({ principal: 300000, annualRatePct: 7.47, years: 20, convention: 'effective' }));
    const nom = ok<{ monthly: number }>(mortgagePayment({ principal: 300000, annualRatePct: 7.47, years: 20, convention: 'nominal' }));
    expect(tea.monthly).toBeLessThan(nom.monthly);
    expect(tea.monthly).toBeCloseTo(2366.7, 0); // r = 0.0060215, (1+r)^-240 = 1.0747^-20 = 0.2367: 300000 r / (1 - 0.2367)
  });
  it('handles a zero rate and rejects bad input', () => {
    expect(ok<{ monthly: number }>(mortgagePayment({ principal: 120000, annualRatePct: 0, years: 10, convention: 'effective' })).monthly).toBe(1000);
    expect(mortgagePayment({ principal: 1000, annualRatePct: 3, years: 0, convention: 'effective' }).ok).toBe(false);
  });
  it('payment share of net income', () => {
    expect(ok<number>(paymentShare(1500, 4000))).toBe(0.375);
    expect(paymentShare(1500, 0).ok).toBe(false);
  });
});

describe('Ireland, first-time buyer (Central Bank mortgage measures: 4x income, 90% LTV)', () => {
  it('income is the binding limit: income 90,000, price 450,000', () => {
    const l = ok<{ maxLoan: number; binding: string; minDeposit: number }>(irelandMaxLoan({ householdGrossIncome: 90000, price: 450000, asOf: NOW, rules }));
    expect(l.maxLoan).toBe(360000);   // 4 x 90,000 < 0.9 x 450,000 = 405,000
    expect(l.binding).toBe('income');
    expect(l.minDeposit).toBe(90000);
  });
  it('value is the binding limit: income 150,000, price 400,000', () => {
    const l = ok<{ maxLoan: number; binding: string; minDeposit: number }>(irelandMaxLoan({ householdGrossIncome: 150000, price: 400000, asOf: NOW, rules }));
    expect(l.maxLoan).toBe(360000);   // 0.9 x 400,000 < 4 x 150,000
    expect(l.binding).toBe('value');
    expect(l.minDeposit).toBe(40000); // the 10% minimum deposit
  });
  it('stamp duty bands (Citizens Information worked example: EUR 2m = EUR 50,000)', () => {
    expect(ok<{ amount: number }>(irelandStampDuty({ price: 450000, asOf: NOW, rules })).amount).toBe(4500);
    expect(ok<{ amount: number }>(irelandStampDuty({ price: 2000000, asOf: NOW, rules })).amount).toBe(50000);
  });
  it('buying costs: optional survey counts only in the high end; fees are before VAT', () => {
    const fees = [{ id: 'valuation', low: 150, high: 250 }, { id: 'registry', low: 400, high: 800 }, { id: 'legal', low: 950, high: 2500 }, { id: 'survey', low: 400, high: 800, optional: true }];
    const c = ok<{ low: number; high: number }>(irelandBuyingCosts({ price: 400000, asOf: NOW, rules, fees }));
    expect(c.low).toBe(4000 + 150 + 400 + 950);
    expect(c.high).toBe(4000 + 250 + 800 + 2500 + 800);
  });
  it('maximum term: 35 years is market practice and the age limit is unknown, not guessed', () => {
    const t = ok<{ typicalMaxYears: number; ageLimit: string }>(irelandMaxTerm({ asOf: NOW, rules, age: 38 }));
    expect(t.typicalMaxYears).toBe(35);
    expect(t.ageLimit).toBe('unknown');
  });
  it('rules for first-time buyers are not applied to other buyer types or dates', () => {
    expect(irelandMaxLoan({ householdGrossIncome: 90000, price: 450000, asOf: '2021-01-01', rules }).ok).toBe(false);
  });
});

describe('Peru, Nuevo Crédito Mivivienda (Ministry of Housing release, 25 Oct 2025)', () => {
  it('90% financing, 7.5% minimum down payment, up to 25 years; income limit unknown', () => {
    const l = ok<{ maxLoanByValue: number; minDownPaymentStated: number; minDeposit: number; termMaxYears: number; incomeLimit: { known: boolean }; bbpPossible: number; closingCostsCap: number }>(peruMaxLoan({ price: 400000, asOf: NOW, rules }));
    expect(l.maxLoanByValue).toBe(360000);
    expect(l.minDownPaymentStated).toBe(30000);   // 7.5% as stated by the programme
    expect(l.minDeposit).toBe(40000);             // 10%: the 90% financing cap is the stricter limit
    expect(l.termMaxYears).toBe(25);
    expect(l.incomeLimit.known).toBe(false);
    expect(l.bbpPossible).toBe(0);               // above S/ 362,100 no bonus
    expect(l.closingCostsCap).toBe(20000);       // 5% cap
  });
  it('bonus tiers by price', () => {
    const b = (price: number) => ok<{ bbpPossible: number }>(peruMaxLoan({ price, asOf: NOW, rules })).bbpPossible;
    expect(b(90000)).toBe(27400); expect(b(120000)).toBe(22800); expect(b(200000)).toBe(20900); expect(b(300000)).toBe(7800);
  });
  it('is unknown outside the programme price range (no ordinary-bank rule recorded)', () => {
    const r = peruMaxLoan({ price: 600000, asOf: NOW, rules });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/outside the Nuevo Crédito Mivivienda range/);
  });
  it('alcabala: 3% above 10 UIT (UIT 5,500) = 10,350 on S/ 400,000; exempt from a builder (land part excluded)', () => {
    expect(ok<{ amount: number }>(peruAlcabala({ price: 400000, uit: 5500, newFromBuilder: false, asOf: NOW, rules })).amount).toBe(10350);
    const n = ok<{ amount: number; note: string }>(peruAlcabala({ price: 400000, uit: 5500, newFromBuilder: true, asOf: NOW, rules }));
    expect(n.amount).toBe(0);
    expect(n.note).toMatch(/land/);
    expect(peruBuyingCosts({ price: 400000, alcabala: 10350, closingCostsCap: 20000 })).toEqual({ low: 10350, high: 20000 });
  });
});

describe('saving and rent', () => {
  it('months to save', () => {
    expect(ok<number>(monthsToSave({ target: 60000, savings: 10000, monthlySaving: 1000 }))).toBe(50);
    expect(ok<number>(monthsToSave({ target: 60000, savings: 10000, monthlySaving: 3000 }))).toBe(17);
    expect(ok<number>(monthsToSave({ target: 60000, savings: 70000, monthlySaving: 0 }))).toBe(0);
    expect(monthsToSave({ target: 60000, savings: 10000, monthlySaving: -5 }).ok).toBe(false);
  });
  it('rent from the BCRP price/rent ratio: price 2,000 per m2, PER 16, 60 m2 = 625 per month', () => {
    expect(rentFromPer({ pricePerM2: 2000, perYears: 16, sizeM2: 60 })).toBe(625);
  });
});
