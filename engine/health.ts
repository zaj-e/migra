// Healthcare cost arithmetic. Pure functions; every figure comes from a sourced rule or a data point passed in.
import { findRule } from './rules';
import type { Result, Rule } from './types';

const fail = (reason: string): Result<never> => ({ ok: false, unknown: true, reason });
const round2 = (n: number) => Math.round(n * 100) / 100;
const IE = 'ie-stamp1-critical-skills';
const PE = 'pe-resident-employee';

export interface Line { label: string; low: number; high: number; ruleId?: string }
export interface Costs { low: number; high: number; lines: Line[]; warnings: string[] }

export interface IePublicInput {
  gpVisits: number;
  /** Published private GP fee range, euro per visit. */
  gpFee: { low: number; high: number };
  /** Emergency department visits per year. Worst case: no GP referral; best case: with a referral letter (free). */
  edVisits: number;
  /** Your monthly spend on approved prescribed medicines, euro. */
  monthlyPrescriptionSpend: number;
  /** Whether the HSE would give you a GP visit card or medical card: GP visits are then free. Unknown to this tool; the caller decides. */
  hasGpVisitCard: boolean;
  asOf: string; rules: Rule[];
}

/** Yearly out-of-pocket cost of using the Irish public system. Public inpatient charges were abolished (EUR 0). */
export function irelandPublicOutOfPocket(i: IePublicInput): Result<Costs> {
  if ([i.gpVisits, i.edVisits, i.monthlyPrescriptionSpend].some((n) => !(n >= 0))) return fail('Visits and spending must be zero or more.');
  const hosp = findRule(i.rules, { series: 'ie-hospital-charges', place: 'ie', personType: IE, date: i.asOf });
  if (!hosp.ok) return hosp;
  const dps = findRule(i.rules, { series: 'ie-dps', place: 'ie', personType: IE, date: i.asOf });
  if (!dps.ok) return dps;
  const edCharge = (hosp.value.parameters as { ed_charge_eur: number }).ed_charge_eur;
  const cap = (dps.value.parameters as { monthly_cap_eur: number }).monthly_cap_eur;
  const lines: Line[] = [
    i.hasGpVisitCard
      ? { label: 'GP visits (free with a GP visit card or medical card)', low: 0, high: 0 }
      : { label: `GP visits (${i.gpVisits} a year at the published private fee range)`, low: i.gpVisits * i.gpFee.low, high: i.gpVisits * i.gpFee.high },
    { label: `Emergency department (${i.edVisits} a year: free with a GP referral, €${edCharge} without)`, low: 0, high: i.edVisits * edCharge, ruleId: hosp.value.id },
    { label: `Prescribed medicines (Drugs Payment Scheme: at most €${cap} a month)`, low: 12 * Math.min(i.monthlyPrescriptionSpend, cap), high: 12 * Math.min(i.monthlyPrescriptionSpend, cap), ruleId: dps.value.id },
    { label: 'Public hospital stays (inpatient charges abolished 17 April 2023)', low: 0, high: 0, ruleId: hosp.value.id },
  ];
  return { ok: true, value: { low: round2(lines.reduce((s, l) => s + l.low, 0)), high: round2(lines.reduce((s, l) => s + l.high, 0)), lines, warnings: ['Dental, optical and private-patient charges are not included.'] } };
}

export interface CardHint { medicalCardLimit: number; gpVisitCardLimit: number; aboveMedicalCardBasicRate: boolean; aboveGpVisitCardBasicRate: boolean; ruleId: string }

/** Compares weekly NET income with the HSE basic rates for a single person under 66. It cannot decide eligibility (allowances, savings, discretion). */
export function irelandCardIncomeHint(i: { netWeeklyIncome: number; livingAlone: boolean; asOf: string; rules: Rule[] }): Result<CardHint> {
  const r = findRule(i.rules, { series: 'ie-cards-means-test', place: 'ie', personType: IE, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { medical_card: { single_living_alone: number; single_living_with_family: number }; gp_visit_card: { single_living_alone: number; single_living_with_family: number } };
  const mc = i.livingAlone ? p.medical_card.single_living_alone : p.medical_card.single_living_with_family;
  const gp = i.livingAlone ? p.gp_visit_card.single_living_alone : p.gp_visit_card.single_living_with_family;
  return { ok: true, value: { medicalCardLimit: mc, gpVisitCardLimit: gp, aboveMedicalCardBasicRate: i.netWeeklyIncome > mc, aboveGpVisitCardBasicRate: i.netWeeklyIncome > gp, ruleId: r.value.id } };
}

export interface Insurance { loadingShare: number; loadingYearsPaid: number; grossPremium: number; relief: number; netPremium: number; ruleIds: string[]; warnings: string[] }

/**
 * Private insurance for one adult: the lifetime community rating loading (2% of the gross premium per year above age 34 without cover,
 * max 70%, none if bought within 9 months of becoming resident) and tax relief at source (20% of the lesser of the premium and EUR 1,000).
 */
export function irelandInsuranceCost(i: { age: number; basePremium: number; boughtWithinNineMonthsOfResidence: boolean; priorYearsOfCoverAfter34: number; asOf: string; rules: Rule[] }): Result<Insurance> {
  if (!(i.basePremium >= 0) || !(i.age >= 18)) return fail('Age must be 18 or more and the premium zero or more.');
  const lcr = findRule(i.rules, { series: 'ie-health-insurance-lcr', place: 'ie', personType: IE, date: i.asOf });
  if (!lcr.ok) return lcr;
  const tax = findRule(i.rules, { series: 'ie-health-insurance-tax-relief', place: 'ie', personType: IE, date: i.asOf });
  if (!tax.ok) return tax;
  const l = lcr.value.parameters as { start_age: number; loading_per_year: number; max_loading: number; max_loading_years: number };
  const t = tax.value.parameters as { rate: number; adult_cap_eur: number };
  const yearsWithout = i.boughtWithinNineMonthsOfResidence ? 0 : Math.max(i.age - (l.start_age - 1) - Math.max(i.priorYearsOfCoverAfter34, 0), 0);
  const loadingShare = Math.min(yearsWithout * l.loading_per_year, l.max_loading);
  const gross = i.basePremium * (1 + loadingShare);
  const relief = t.rate * Math.min(gross, t.adult_cap_eur);
  return { ok: true, value: {
    loadingShare, loadingYearsPaid: loadingShare > 0 ? l.max_loading_years : 0, grossPremium: round2(gross), relief: round2(relief), netPremium: round2(gross - relief),
    ruleIds: [lcr.value.id, tax.value.id],
    warnings: ['The loading is paid for a maximum of 10 years, then stops; the cost shown is for the years it applies.'],
  } };
}

export interface EpsSplit { employerEssalud: number; employerEps: number; employerTotal: number; ruleIds: string[] }

/** What the EMPLOYER pays each month and how an EPS splits it. Not deducted from the employee. */
export function peruContributionSplit(i: { monthlyGross: number; asOf: string; rules: Rule[] }): Result<EpsSplit> {
  const es = findRule(i.rules, { series: 'pe-essalud', place: 'pe', personType: PE, date: i.asOf });
  if (!es.ok) return es;
  const sp = findRule(i.rules, { series: 'pe-eps-split', place: 'pe', personType: PE, date: i.asOf });
  if (!sp.ok) return sp;
  const total = (es.value.parameters as { employer_contribution_rate: number }).employer_contribution_rate * i.monthlyGross;
  const p = sp.value.parameters as { eps_share_of_payroll: number; essalud_share_of_payroll: number };
  return { ok: true, value: { employerEssalud: round2(p.essalud_share_of_payroll * i.monthlyGross), employerEps: round2(p.eps_share_of_payroll * i.monthlyGross), employerTotal: round2(total), ruleIds: [es.value.id, sp.value.id] } };
}

export interface CopayCap { outpatientMax: number; inpatientMax: number; noCopayFor: string[]; ruleId: string; warnings: string[] }

/** Legal ceiling on an EPS copay per attention: 2% (outpatient) or 10% (hospital) of monthly income, unless the worker individually agreed otherwise. */
export function peruEpsCopayCap(i: { monthlyIncome: number; asOf: string; rules: Rule[] }): Result<CopayCap> {
  const r = findRule(i.rules, { series: 'pe-eps-copay-cap', place: 'pe', personType: PE, date: i.asOf });
  if (!r.ok) return r;
  const p = r.value.parameters as { outpatient_cap_share_of_monthly_income: number; inpatient_cap_share_of_monthly_income: number; no_copay_for: string[] };
  return { ok: true, value: { outpatientMax: round2(p.outpatient_cap_share_of_monthly_income * i.monthlyIncome), inpatientMax: round2(p.inpatient_cap_share_of_monthly_income * i.monthlyIncome), noCopayFor: p.no_copay_for, ruleId: r.value.id,
    warnings: ['This is a ceiling, not the copay of your plan: the plan\'s own copays can be lower. The ceiling does not apply if you individually agreed to a different arrangement.'] } };
}

/** Yearly EPS copays: zero at best (emergency, preventive), the legal ceiling for every outpatient visit at worst. */
export function peruEpsOutpatientCopays(i: { visits: number; monthlyIncome: number; asOf: string; rules: Rule[] }): Result<{ low: number; high: number; cap: CopayCap }> {
  if (!(i.visits >= 0)) return fail('Visits must be zero or more.');
  const cap = peruEpsCopayCap(i);
  if (!cap.ok) return cap;
  return { ok: true, value: { low: 0, high: round2(i.visits * cap.value.outpatientMax), cap: cap.value } };
}

/** Per-visit charge inside EsSalud: no verified figure is recorded, so it is unknown rather than zero. */
export function peruEssaludVisitCharge(): Result<never> {
  return fail('No verified per-visit charge for EsSalud is recorded: older documents mention a small deductible (S/ 5 or S/ 10) but conflict and may be out of date.');
}
