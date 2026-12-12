// Pure housing calculations. Rule values come from data rules that cite their source; unknowns are returned, never guessed.
import { findRule } from './rules';
import type { Result, Rule } from './types';

const fail = (reason: string): Result<never> => ({ ok: false, unknown: true, reason });
const round2 = (n: number) => Math.round(n * 100) / 100;
const val = (r: Result<Rule>) => (r as { ok: true; value: Rule }).value;

// ------------------------------------------------------------------ rates and payments
/**
 * Monthly rate from an annual percentage rate.
 *  - 'effective' (Peruvian TEA, and the ECB's annualised agreed rate): (1 + TEA)^(1/12) - 1. NOT TEA / 12.
 *  - 'nominal': annual / 12 (a nominal rate compounded monthly).
 * TEA excludes insurance and fees; TCEA includes them. This function does not know which one it was given.
 */
export function monthlyRate(annualPct: number, convention: 'effective' | 'nominal'): number {
  const a = annualPct / 100;
  return convention === 'effective' ? Math.pow(1 + a, 1 / 12) - 1 : a / 12;
}

export interface Payment { monthly: number; totalPaid: number; totalInterest: number; monthlyRate: number; months: number }

/** Level monthly repayment of a capital-and-interest loan. */
export function mortgagePayment(i: { principal: number; annualRatePct: number; years: number; convention: 'effective' | 'nominal' }): Result<Payment> {
  if (!(i.principal >= 0) || !(i.years > 0) || !(i.annualRatePct >= 0)) return fail('Principal, term and rate must be valid (principal >= 0, term > 0, rate >= 0).');
  const n = Math.round(i.years * 12);
  const r = monthlyRate(i.annualRatePct, i.convention);
  const monthly = r === 0 ? i.principal / n : (i.principal * r) / (1 - Math.pow(1 + r, -n));
  const totalPaid = monthly * n;
  return { ok: true, value: { monthly: round2(monthly), totalPaid: round2(totalPaid), totalInterest: round2(totalPaid - i.principal), monthlyRate: r, months: n } };
}

export function paymentShare(monthlyPayment: number, netMonthlyIncome: number): Result<number> {
  if (!(netMonthlyIncome > 0)) return fail('Net monthly income must be above zero.');
  return { ok: true, value: monthlyPayment / netMonthlyIncome };
}

// ------------------------------------------------------------------ Ireland
export interface IeLoanLimit {
  maxLoan: number; byIncome: number; byValue: number; binding: 'income' | 'value'; minDeposit: number;
  rulesUsed: string[]; warnings: string[];
}
const IE_FTB = 'ie-first-time-buyer';

/** Central Bank first-time-buyer limits: loan <= LTI x gross household income and <= LTV x price. */
export function irelandMaxLoan(i: { householdGrossIncome: number; price: number; asOf: string; rules: Rule[] }): Result<IeLoanLimit> {
  const r = findRule(i.rules, { series: 'ie-mortgage-limits', place: 'ie', personType: IE_FTB, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { lti_max: number; ltv_max: number; lender_exception_share: number };
  const byIncome = p.lti_max * i.householdGrossIncome, byValue = p.ltv_max * i.price;
  const maxLoan = Math.min(byIncome, byValue);
  return { ok: true, value: {
    maxLoan: round2(maxLoan), byIncome: round2(byIncome), byValue: round2(byValue), binding: byIncome <= byValue ? 'income' : 'value',
    minDeposit: round2(i.price - maxLoan), rulesUsed: [r.value.id],
    warnings: [`Lenders may lend above these limits for up to ${p.lender_exception_share * 100}% of first-time-buyer lending; do not count on an exception.`],
  } };
}

export function irelandStampDuty(i: { price: number; asOf: string; rules: Rule[] }): Result<{ amount: number; ruleId: string }> {
  const r = findRule(i.rules, { series: 'ie-stamp-duty', place: 'ie', personType: IE_FTB, date: i.asOf });
  if (!r.ok) return r;
  const bands = (r.value.parameters as { bands: { up_to: number | null; rate: number }[] }).bands;
  let lower = 0, due = 0;
  for (const b of bands) { const upper = b.up_to ?? Infinity; if (i.price > lower) due += (Math.min(i.price, upper) - lower) * b.rate; lower = upper; }
  return { ok: true, value: { amount: round2(due), ruleId: r.value.id } };
}

export interface FeeRange { id: string; low: number; high: number; optional?: boolean }
export interface BuyingCosts { low: number; high: number; stampDuty: number; items: { id: string; low: number; high: number; optional: boolean }[]; warnings: string[] }

/**
 * Stamp duty plus published fee ranges. Optional items (survey) count only toward the high end.
 * Fees are before VAT and exclude items with no recorded source.
 */
export function irelandBuyingCosts(i: { price: number; asOf: string; rules: Rule[]; fees: FeeRange[] }): Result<BuyingCosts> {
  const sd = irelandStampDuty(i);
  if (!sd.ok) return sd;
  let low = sd.value.amount, high = sd.value.amount;
  for (const f of i.fees) { if (!f.optional) low += f.low; high += f.high; }
  return { ok: true, value: {
    low: round2(low), high: round2(high), stampDuty: sd.value.amount,
    items: i.fees.map((f) => ({ id: f.id, low: f.low, high: f.high, optional: !!f.optional })),
    warnings: ['Legal fees are before VAT; some small costs (title searches, mortgage registration fee) have no recorded source and are not included.'],
  } };
}

export function irelandMaxTerm(i: { asOf: string; rules: Rule[]; age: number }): Result<{ typicalMaxYears: number; ageLimit: 'unknown'; reason: string }> {
  const r = findRule(i.rules, { series: 'ie-mortgage-term', place: 'ie', personType: IE_FTB, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { typical_max_years: number; max_age_at_end: number | null };
  if (p.max_age_at_end !== null) return fail('Age-limit handling is not implemented for a recorded age limit.');
  return { ok: true, value: { typicalMaxYears: p.typical_max_years, ageLimit: 'unknown', reason: `No lender age limit is recorded, so the term is not reduced for age ${i.age}. Ask lenders.` } };
}

// ------------------------------------------------------------------ Peru
export interface PeLoanLimit {
  maxLoanByValue: number; minDownPaymentStated: number; minDeposit: number; termMaxYears: number; termMinYears: number;
  incomeLimit: { known: false; reason: string }; bbpPossible: number; closingCostsCap: number; rulesUsed: string[]; warnings: string[];
}
const PE_FHB = 'pe-first-home-buyer';

/** Nuevo Crédito Mivivienda limits. Returns unknown outside the programme's price range: no other Peruvian lender rule is recorded. */
export function peruMaxLoan(i: { price: number; asOf: string; rules: Rule[] }): Result<PeLoanLimit> {
  const r = findRule(i.rules, { series: 'pe-mivivienda', place: 'pe', personType: PE_FHB, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { price_min: number; price_max: number; ltv_max: number; min_down_payment: number; term_min_years: number; term_max_years: number; closing_costs_max_share: number; bbp_tiers: { price_from: number; price_to: number; bonus: number }[] };
  if (i.price < p.price_min || i.price > p.price_max) {
    return fail(`The price is outside the Nuevo Crédito Mivivienda range (S/ ${p.price_min.toLocaleString('en-IE')} to S/ ${p.price_max.toLocaleString('en-IE')}) and no rule for ordinary bank mortgages is recorded.`);
  }
  const tier = p.bbp_tiers.find((t) => i.price >= t.price_from && i.price <= t.price_to);
  return { ok: true, value: {
    maxLoanByValue: round2(p.ltv_max * i.price), minDownPaymentStated: round2(i.price * p.min_down_payment), minDeposit: round2(i.price - p.ltv_max * i.price), termMaxYears: p.term_max_years, termMinYears: p.term_min_years,
    incomeLimit: { known: false, reason: 'Each lender sets its own income or debt-service limit; none is recorded, so the maximum loan by income is unknown.' },
    bbpPossible: tier?.bonus ?? 0, closingCostsCap: round2(i.price * p.closing_costs_max_share), rulesUsed: [r.value.id],
    warnings: ['The programme states both a 7.5% minimum down payment and financing of at most 90%. Taken together the borrower needs at least 10% of the price; the gap between 7.5% and 10% is presumably what the Bono del Buen Pagador can cover, which is not assumed here.', 'The Bono del Buen Pagador is a possibility, not an entitlement, and must be repaid on early full prepayment within 5 years.'],
  } };
}

/** Alcabala: 3% of the value above the first 10 UIT, paid by the buyer. New-from-builder sales are exempt except the land part (not splittable here). */
export function peruAlcabala(i: { price: number; uit: number; newFromBuilder: boolean; asOf: string; rules: Rule[] }): Result<{ amount: number; ruleId: string; note: string }> {
  const r = findRule(i.rules, { series: 'pe-alcabala', place: 'pe', personType: PE_FHB, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { rate: number; exempt_uit: number };
  if (i.newFromBuilder) return { ok: true, value: { amount: 0, ruleId: r.value.id, note: 'First sale by a construction company: exempt except the land part, which cannot be split here (so this is a lower bound).' } };
  return { ok: true, value: { amount: round2(Math.max(i.price - p.exempt_uit * i.uit, 0) * p.rate), ruleId: r.value.id, note: 'Used property: 3% above the first 10 UIT.' } };
}

/** Peru buying costs: the known component is alcabala; the only other sourced figure is the programme's 5% cap on all closing costs (which includes alcabala). */
export function peruBuyingCosts(i: { price: number; alcabala: number; closingCostsCap: number }): { low: number; high: number } {
  return { low: round2(i.alcabala), high: round2(Math.max(i.closingCostsCap, i.alcabala)) };
}

// ------------------------------------------------------------------ saving and rent
/** Whole months to save `target` from `savings` at `monthlySaving`, with no interest earned. Unknown if nothing is being saved. */
export function monthsToSave(i: { target: number; savings: number; monthlySaving: number }): Result<number> {
  if (i.savings >= i.target) return { ok: true, value: 0 };
  if (!(i.monthlySaving > 0)) return fail('You are not saving anything each month at these inputs, so the deposit is never reached.');
  return { ok: true, value: Math.ceil((i.target - i.savings) / i.monthlySaving) };
}

/** Monthly rent implied by BCRP's price / annual-rent ratio (PER): price per m2 / PER / 12, times the size. A derived estimate, not a listing. */
export function rentFromPer(i: { pricePerM2: number; perYears: number; sizeM2: number }): number {
  return round2((i.pricePerM2 / i.perYears / 12) * i.sizeM2);
}
