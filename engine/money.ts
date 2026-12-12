// Pure net-pay and currency functions. Every rule value comes from a data rule (data/rules/*.json) that cites its source.
import { findRule } from './rules';
import type { Result, Rule } from './types';

const fail = (reason: string): Result<never> => ({ ok: false, unknown: true, reason });
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface Line { label: string; annual: number; ruleId: string }

export interface NetPay {
  currency: 'EUR' | 'PEN';
  asOf: string;
  grossAnnual: number;
  deductions: Line[];
  /** Cash take-home over the year, after tax and pension/social deductions. */
  netAnnual: number;
  netMonthly: number;
  rulesUsed: string[];
  warnings: string[];
}

// ------------------------------------------------------------------ Ireland
export interface IrelandInput {
  grossAnnual: number;
  asOf: string;
  /** Only 'single' (one PAYE income) is modelled. */
  household: 'single';
  rules: Rule[];
}
const IE_PERSON = 'ie-resident-employee';

export function irelandNetPay(i: IrelandInput): Result<NetPay> {
  if (!(i.grossAnnual >= 0)) return fail('Gross salary must be zero or more.');
  if (i.household !== 'single') return fail('Only a single person with one PAYE income is modelled; other households have no recorded rule.');
  const q = (series: string) => findRule(i.rules, { series, place: 'ie', personType: IE_PERSON, date: i.asOf });
  const bands = q('ie-income-tax-bands'), credits = q('ie-tax-credits'), usc = q('ie-usc'), prsi = q('ie-prsi-class-a');
  for (const r of [bands, credits, usc, prsi]) if (!r.ok) return r;
  const [b, c, u, p] = [bands, credits, usc, prsi].map((r) => (r as { ok: true; value: Rule }).value);
  const g = i.grossAnnual;

  // Income tax: 20% to the standard rate band, 40% above, minus non-refundable credits.
  const bp = b.parameters as { standard_rate_band: number; standard_rate: number; higher_rate: number };
  const cp = c.parameters as { personal: number; employee_max: number; employee_cap_rate: number };
  const gross = bp.standard_rate * Math.min(g, bp.standard_rate_band) + bp.higher_rate * Math.max(g - bp.standard_rate_band, 0);
  const employeeCredit = Math.min(cp.employee_max, cp.employee_cap_rate * g);
  const incomeTax = Math.max(gross - cp.personal - employeeCredit, 0);

  // USC: nothing at or below the exemption threshold, otherwise banded on the full income.
  const up = u.parameters as { exemption_threshold: number; bands: { up_to: number | null; rate: number }[] };
  let uscDue = 0;
  if (g > up.exemption_threshold) {
    let lower = 0;
    for (const band of up.bands) {
      const upper = band.up_to ?? Infinity;
      if (g > lower) uscDue += (Math.min(g, upper) - lower) * band.rate;
      lower = upper;
    }
  }

  // PRSI Class A, assessed on weekly earnings (annual / 52).
  const pp = p.parameters as { rate: number; weekly_exempt_up_to: number; credit_max_weekly: number; credit_band_upper_weekly: number; credit_taper_divisor: number };
  const weekly = g / 52;
  let prsiDue = 0;
  if (weekly > pp.weekly_exempt_up_to) {
    const credit = weekly > pp.credit_band_upper_weekly ? 0 : Math.max(pp.credit_max_weekly - (weekly - (pp.weekly_exempt_up_to + 0.01)) / pp.credit_taper_divisor, 0);
    prsiDue = Math.max(pp.rate * g - credit * 52, 0);
  }

  const warnings: string[] = [];
  for (const r of [b, c, u, p]) if ((r.parameters as { status?: string }).status === 'announced') warnings.push(`${r.id}: announced in Budget 2027, enactment not confirmed.`);
  const deductions: Line[] = [
    { label: 'Income tax (after credits)', annual: round2(incomeTax), ruleId: `${b.id} + ${c.id}` },
    { label: 'USC', annual: round2(uscDue), ruleId: u.id },
    { label: 'PRSI (Class A)', annual: round2(prsiDue), ruleId: p.id },
  ];
  const net = round2(g - deductions.reduce((s, l) => s + l.annual, 0));
  return { ok: true, value: { currency: 'EUR', asOf: i.asOf, grossAnnual: g, deductions, netAnnual: net, netMonthly: round2(net / 12), rulesUsed: [b.id, c.id, u.id, p.id], warnings } };
}

// ------------------------------------------------------------------ Peru
export type PensionChoice = { system: 'ONP' } | { system: 'AFP'; afp: 'habitat' | 'integra' | 'prima' | 'profuturo' };
export interface PeruInput {
  /** Gross monthly base salary, soles (general private regime, full year). */
  monthlyGross: number;
  pension: PensionChoice;
  /** Health plan EPS lowers the extraordinary gratification bonus from 9% to 6.75%. */
  eps: boolean;
  asOf: string;
  rules: Rule[];
}
export interface PeruNetPay extends NetPay {
  /** Gratificaciones (July + December) plus the extraordinary bonus, per year. Included in netAnnual after tax. */
  gratificationsAnnual: number;
  /** Employer-funded CTS deposit per year. NOT in netAnnual: it is a bank deposit, not take-home cash. */
  ctsAnnual: number;
  ctsMonthlyEquivalent: number;
  /** Net monthly equivalent if CTS is also counted (spread over 12 months). */
  netMonthlyIncludingCts: number;
  warnings: string[];
}
const PE_PERSON = 'pe-resident-employee';

export function peruNetPay(i: PeruInput): Result<PeruNetPay> {
  if (!(i.monthlyGross >= 0)) return fail('Gross salary must be zero or more.');
  const q = (series: string) => findRule(i.rules, { series, place: 'pe', personType: PE_PERSON, date: i.asOf });
  const uit = q('pe-uit'), scale = q('pe-income-tax-fifth-category'), grat = q('pe-gratificaciones'), cts = q('pe-cts');
  const pen = i.pension.system === 'ONP' ? q('pe-pension-onp') : q('pe-pension-afp');
  for (const r of [uit, scale, grat, cts, pen]) if (!r.ok) return r;
  const [U, S, G, C, P] = [uit, scale, grat, cts, pen].map((r) => (r as { ok: true; value: Rule }).value);
  const s = i.monthlyGross;

  const gp = G.parameters as { per_year: number; months_of_salary_each: number; extraordinary_bonus_rate: number; extraordinary_bonus_rate_eps: number };
  const gratBase = gp.per_year * gp.months_of_salary_each * s;
  const bonus = gratBase * (i.eps ? gp.extraordinary_bonus_rate_eps : gp.extraordinary_bonus_rate);
  const gratificationsAnnual = gratBase + bonus;
  const annualIncome = 12 * s + gratificationsAnnual;

  // Fifth-category tax: (annual income - 7 UIT), then progressive brackets expressed in UIT.
  const uitValue = (U.parameters as { value_pen: number }).value_pen;
  const sp = S.parameters as { fixed_deduction_uit: number; brackets: { up_to_uit: number | null; rate: number }[] };
  const taxable = Math.max(annualIncome - sp.fixed_deduction_uit * uitValue, 0);
  let tax = 0, lower = 0;
  for (const br of sp.brackets) {
    const upper = (br.up_to_uit ?? Infinity) * uitValue;
    if (taxable > lower) tax += (Math.min(taxable, upper) - lower) * br.rate;
    lower = upper;
  }

  // Pension on monthly salary only (gratificaciones carry no AFP/ONP deduction).
  let pensionMonthly: number; let pensionLabel: string;
  if (i.pension.system === 'ONP') {
    pensionMonthly = (P.parameters as { rate: number }).rate * s;
    pensionLabel = 'ONP pension (13%)';
  } else {
    const ap = P.parameters as { contribution: number; insurance_premium: number; max_insurable_remuneration_pen: number; commission_on_flow: Record<string, number> };
    const commission = ap.commission_on_flow[i.pension.afp];
    if (commission === undefined) return fail(`No flow commission recorded for AFP ${i.pension.afp}.`);
    pensionMonthly = ap.contribution * s + ap.insurance_premium * Math.min(s, ap.max_insurable_remuneration_pen) + commission * s;
    pensionLabel = `AFP ${i.pension.afp} (contribution + premium + flow commission)`;
  }
  const pensionAnnual = 12 * pensionMonthly;

  const cp = C.parameters as { gratification_fraction_in_base: number };
  // Annual CTS = 12 x (salary + 1/6 of one gratification) / 12 per month-of-service = salary + gratification/6.
  const ctsAnnual = s + (gp.months_of_salary_each * s) * cp.gratification_fraction_in_base;

  const warnings = [
    ...[S, G, C, P].filter((r) => r.verification === 'unverified').map((r) => `${r.id}: unverified figures, check the source before relying on it.`),
    'Additional deduction of up to 3 UIT (rent, fees, health) is not modelled; tax may be slightly overstated.',
  ];
  const deductions: Line[] = [
    { label: 'Fifth-category income tax', annual: round2(tax), ruleId: `${S.id} + ${U.id}` },
    { label: pensionLabel, annual: round2(pensionAnnual), ruleId: P.id },
  ];
  const net = round2(annualIncome - deductions.reduce((x, l) => x + l.annual, 0));
  return {
    ok: true,
    value: {
      currency: 'PEN', asOf: i.asOf, grossAnnual: round2(annualIncome), deductions, netAnnual: net, netMonthly: round2(net / 12),
      rulesUsed: [U.id, S.id, G.id, C.id, P.id], warnings, gratificationsAnnual: round2(gratificationsAnnual),
      ctsAnnual: round2(ctsAnnual), ctsMonthlyEquivalent: round2(ctsAnnual / 12), netMonthlyIncludingCts: round2((net + ctsAnnual) / 12),
    },
  };
}

/** Net monthly range across the four AFPs (their commissions differ). Returns low and high, no central value. */
export function peruNetPayAcrossAfps(base: Omit<PeruInput, 'pension'>): Result<{ low: PeruNetPay; high: PeruNetPay }> {
  const afps = ['habitat', 'integra', 'prima', 'profuturo'] as const;
  const runs: PeruNetPay[] = [];
  for (const afp of afps) {
    const r = peruNetPay({ ...base, pension: { system: 'AFP', afp } });
    if (!r.ok) return r;
    runs.push(r.value);
  }
  const sorted = [...runs].sort((a, b) => a.netAnnual - b.netAnnual);
  return { ok: true, value: { low: sorted[0], high: sorted[sorted.length - 1] } };
}

// ------------------------------------------------------------------ currency & price level
export interface FxRate { value: number; date: string; ruleOrPointId: string }
export interface Conversion { amount: number; rate: number; rateDates: string[]; viaCross: boolean; inputs: string[]; warnings: string[] }

/**
 * EUR -> PEN through the cross rate PEN/USD (BCRP) x USD/EUR (ECB). Both dated inputs are returned so the UI can show them.
 * Warns if the two observations are more than 3 days apart.
 */
export function eurToPen(amountEur: number, penPerUsd: FxRate, usdPerEur: FxRate): Conversion {
  const rate = penPerUsd.value * usdPerEur.value;
  const gap = Math.abs(Date.parse(penPerUsd.date) - Date.parse(usdPerEur.date)) / 86_400_000;
  return {
    amount: amountEur * rate, rate, rateDates: [penPerUsd.date, usdPerEur.date], viaCross: true,
    inputs: [penPerUsd.ruleOrPointId, usdPerEur.ruleOrPointId],
    warnings: gap > 3 ? [`Rates are ${gap} days apart.`] : [],
  };
}
export function penToEur(amountPen: number, penPerUsd: FxRate, usdPerEur: FxRate): Conversion {
  const c = eurToPen(1, penPerUsd, usdPerEur);
  return { ...c, amount: amountPen / c.rate, rate: 1 / c.rate };
}

/** Price level relative to the US = household-consumption PPP factor / official exchange rate (World Bank ICP method). */
export function priceLevelVsUs(ppp: number, officialFx: number): number { return ppp / officialFx; }
/** How many times more expensive country A's household consumption is than B's, on the same method and year. National level only. */
export function priceLevelRatio(a: { ppp: number; fx: number }, b: { ppp: number; fx: number }): number {
  return priceLevelVsUs(a.ppp, a.fx) / priceLevelVsUs(b.ppp, b.fx);
}
