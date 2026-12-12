import { dataPoints, metrics, places, rules } from './data';
import { h, numButton, type Row } from './dom';
import { broaderLevelNote, formatValue } from './format';
import { limaNet, ireNet, numIn, strIn } from './pay';
import { pointRows, ruleRows } from './money-panel';
import type { State } from './state';
import { eurToPen, penToEur, type FxRate } from '../engine/money';
import { irelandBuyingCosts, irelandMaxLoan, irelandMaxTerm, monthsToSave, mortgagePayment, peruAlcabala, peruBuyingCosts, peruMaxLoan, rentFromPer, type FeeRange } from '../engine/housing';
import { isStale, pointFreshnessMonths, pointStaleBasis } from '../engine/freshness';
import { placeIdsFor } from '../engine/places';
import type { DataPoint, Rule } from '../engine/types';

interface Ctx { state: State; persist: () => void; today: string }
interface Rng { low: number; central?: number; high: number }

const nf = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 });
const money = (n: number, c: string) => `${c} ${nf.format(n)}`;
const rangeTxt = (lo: number, hi: number, c: string) => (Math.round(lo) === Math.round(hi) ? money(lo, c) : `${money(lo, c)} – ${money(hi, c)}`);
const rngOf = (d: DataPoint): Rng => (d.range ? d.range : { low: d.value as number, high: d.value as number });
const scale = (r: Rng, k: number): Rng => ({ low: r.low * k, central: r.central === undefined ? undefined : r.central * k, high: r.high * k });
const mid = (r: Rng) => r.central ?? (r.low + r.high) / 2; // only for choosing a slider start, never shown as data

/** The nearest figure for a metric at the place itself, else at a broader level (never narrower, never a sibling). */
function pick(metric: string, placeId: string): DataPoint | undefined {
  for (const id of placeIdsFor(places, placeId)) { const d = dataPoints.find((x) => x.metric === metric && x.place.id === id); if (d) return d; }
  return undefined;
}
const ruleById = (id: string) => rules.find((r) => r.id === id);
const tableRow = (label: string, value: string, detail?: () => Row[], extra: HTMLElement[] = []) => {
  const td = h('td', {}); td.append(detail ? numButton(value, detail) : h('span', { text: value }), ...extra);
  return h('tr', {}, h('th', { text: label }), td);
};
function badges(dp: DataPoint | undefined, selectedId: string, today: string): HTMLElement[] {
  if (!dp) return [];
  const out: HTMLElement[] = [];
  const note = broaderLevelNote(dp.place.id, selectedId, places);
  if (note) out.push(h('span', { class: 'badge', text: note }));
  const months = pointFreshnessMonths(dp, metrics);
  if (months !== null && isStale(pointStaleBasis(dp), months, today)) out.push(h('span', { class: 'badge stale', text: `stale: data ends ${pointStaleBasis(dp)}` }));
  if (dp.verification === 'unverified') out.push(h('span', { class: 'badge stale', text: 'unverified source' }));
  return out;
}
function ruleBlocks(ids: string[]): Row[] { return ids.flatMap((id) => { const r = ruleById(id); return r ? ruleRows(r) : []; }); }
const how = (text: string): Row => ['How', `${text} Calculated by tested code (engine/housing.ts), not by hand.`];
function unknownBox(reason: string) { return h('p', { class: 'unknown', text: `Unknown: ${reason} The tool does not guess.` }); }

function slider(ctx: Ctx, key: string, label: string, min: number, max: number, step: number, dflt: number, onChange: (rebuild?: boolean) => void, resettable = false): HTMLElement {
  const explicit = typeof ctx.state.inputs[key] === 'number';
  const value = numIn(ctx.state, key, dflt);
  const num = h('input'); num.type = 'number'; num.min = String(min); num.step = String(step); num.value = String(step < 1 ? Math.round(value * 100) / 100 : Math.round(value));
  const rng = h('input'); rng.type = 'range'; rng.min = String(min); rng.max = String(Math.max(max, value)); rng.step = String(step); rng.value = String(value);
  const set = (v: number) => { if (!Number.isFinite(v) || v < 0) return; ctx.state.inputs[key] = v; ctx.persist(); onChange(); };
  rng.addEventListener('input', () => { num.value = rng.value; set(Number(rng.value)); });
  num.addEventListener('input', () => { rng.value = num.value; set(Number(num.value)); });
  const label_ = h('label', { class: 'field' }, h('span', { text: label }), rng, num);
  if (resettable && explicit) {
    const b = h('button', { text: 'Use the market figure again' }); b.type = 'button';
    b.addEventListener('click', () => { delete ctx.state.inputs[key]; ctx.persist(); onChange(true); });
    label_.append(b);
  }
  return label_;
}
function select(ctx: Ctx, key: string, label: string, opts: [string, string][], dflt: string, onChange: () => void) {
  const sel = h('select');
  for (const [v, t] of opts) { const o = h('option', { text: t }); o.value = v; o.selected = v === strIn(ctx.state, key, dflt); sel.append(o); }
  sel.addEventListener('change', () => { ctx.state.inputs[key] = sel.value; ctx.persist(); onChange(); });
  return h('label', { class: 'field' }, h('span', { text: label }), sel);
}
function check(ctx: Ctx, key: string, label: string, onChange: () => void) {
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = ctx.state.inputs[key] === true;
  cb.addEventListener('change', () => { ctx.state.inputs[key] = cb.checked; ctx.persist(); onChange(); });
  return h('label', { class: 'field inline' }, cb, h('span', { text: label }));
}

export function mountHousing(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  const inputsBox = h('div', { class: 'cols' }), results = h('div', { class: 'cols' });
  const rerender = (rebuildInputs = false) => { if (rebuildInputs) buildInputs(); renderResults(results, ctx); };
  const buildInputs = () => { inputsBox.replaceChildren(limaInputs(ctx, rerender), ieInputs(ctx, rerender)); };
  buildInputs();
  const both = h('div', { class: 'cols' }, slider(ctx, 'age', 'Your age', 18, 75, 1, 35, rerender), slider(ctx, 'savings-eur', 'Your current savings, in euro (converted for Lima at the dated cross rate)', 0, 500000, 1000, 0, rerender));
  host.append(
    h('p', { class: 'muted', text: 'Buying assumes the Irish first-time-buyer rules (Central Bank limits) and, in Peru, the Nuevo Crédito Mivivienda programme for a first home. Rules for other buyer types are not recorded. Your age, savings and spending are your own inputs and stay in this browser.' }),
    both, inputsBox, results,
  );
  renderResults(results, ctx);
}

function limaInputs(ctx: Ctx, rerender: (b?: boolean) => void): HTMLElement {
  const c = h('div', {}, h('h3', { text: 'Lima: your housing inputs' }));
  const sel = ctx.state.selection.lima;
  const usd = pick('price-per-m2-usd', sel), pen = pick('price-per-m2-pen', sel);
  const pricePerM2 = usd ? rngOf(usd) : pen ? rngOf(pen) : null;
  c.append(slider(ctx, 'pe-size-m2', 'Apartment size (m²)', 20, 250, 5, 60, rerender));
  c.append(slider(ctx, 'pe-price', 'Purchase price (S/)', 50000, 1500000, 5000, pricePerM2 ? Math.round((mid(pricePerM2) * (usd ? (dataPoints.find((d) => d.id === 'fx-pen-per-usd-bcrp-2026-12-10')!.value as number) : 1) * numIn(ctx.state, 'pe-size-m2', 60)) / 5000) * 5000 : 400000, rerender, true));
  c.append(slider(ctx, 'pe-deposit', 'Down payment (S/), optional: default is the programme minimum', 0, 1000000, 5000, 0, rerender, true));
  c.append(slider(ctx, 'pe-term', 'Mortgage term (years)', 5, 30, 1, 20, rerender));
  c.append(slider(ctx, 'pe-rate', 'TEA, annual effective rate (%), optional: default is the market average', 1, 20, 0.05, 7.47, rerender, true));
  c.append(check(ctx, 'pe-new-build', 'Buying a new home directly from the builder (alcabala exempt except the land)', rerender));
  return c;
}
function ieInputs(ctx: Ctx, rerender: (b?: boolean) => void): HTMLElement {
  const c = h('div', {}, h('h3', { text: 'Ireland: your housing inputs' }));
  const sel = ctx.state.selection.ireland;
  const med = pick('median-home-price', sel);
  c.append(select(ctx, 'ie-housing-type', 'Home to rent', [['1bed', 'One-bed'], ['2bed', 'Two-bed'], ['room', 'A room']], '1bed', rerender));
  c.append(slider(ctx, 'ie-price', 'Purchase price (€)', 80000, 1500000, 5000, med ? Math.round(mid(rngOf(med)) / 5000) * 5000 : 400000, rerender, true));
  c.append(slider(ctx, 'ie-partner-income', 'Partner’s gross annual income (€), 0 if buying alone', 0, 200000, 1000, 0, rerender));
  c.append(slider(ctx, 'ie-deposit', 'Deposit (€), optional: default is the minimum the rules allow', 0, 800000, 1000, 0, rerender, true));
  c.append(slider(ctx, 'ie-term', 'Mortgage term (years)', 5, 35, 1, 30, rerender));
  c.append(slider(ctx, 'ie-rate', 'Interest rate (% a year), optional: default is the market average', 0.5, 10, 0.05, 3.46, rerender, true));
  return c;
}

function renderResults(results: HTMLElement, ctx: Ctx) {
  results.replaceChildren();
  const { state, today } = ctx;
  const get = (id: string) => dataPoints.find((d) => d.id === id) as DataPoint;
  const usdPoint = get('fx-pen-per-usd-bcrp-2026-12-10'), eurPoint = get('fx-usd-per-eur-ecb-2026-12-10');
  const fx = (d: DataPoint): FxRate => ({ value: d.value as number, date: d.period.slice(0, 10), ruleOrPointId: d.id });
  const penPerUsd = usdPoint.value as number;
  const toEur = (pen: number) => penToEur(pen, fx(usdPoint), fx(eurPoint)).amount;
  const toPen = (eur: number) => eurToPen(eur, fx(usdPoint), fx(eurPoint)).amount;
  const age = numIn(state, 'age', 35);
  const savingsEur = numIn(state, 'savings-eur');
  results.append(lima(ctx, { penPerUsd, toEur, toPen, savingsEur, age }), ireland(ctx, { toEur, toPen, savingsEur, age }));
}

interface Shared { toEur: (p: number) => number; toPen: (e: number) => number; savingsEur: number; age: number }

function lima(ctx: Ctx, s: Shared & { penPerUsd: number }): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.lima, col = h('div', {}, h('h3', { text: `Lima: ${places.find((p) => p.id === sel)!.name}` }));
  const t = h('table', { class: 'res' });
  const size = numIn(state, 'pe-size-m2', 60);
  const usd = pick('price-per-m2-usd', sel), penAgg = pick('price-per-m2-pen', sel), per = pick('price-to-rent-ratio', sel);
  const m2Point = usd ?? penAgg;
  if (!m2Point || !per) { col.append(unknownBox('no sourced price per m² for this place or a broader level.')); return col; }
  const m2 = scale(rngOf(m2Point), usd ? s.penPerUsd : 1); // PEN per m2
  const perR = rngOf(per);
  const rent: Rng = { low: rentFromPer({ pricePerM2: m2.low, perYears: perR.high, sizeM2: size }), central: m2.central !== undefined && perR.central !== undefined ? rentFromPer({ pricePerM2: m2.central, perYears: perR.central, sizeM2: size }) : undefined, high: rentFromPer({ pricePerM2: m2.high, perYears: perR.low, sizeM2: size }) };
  const marketPrice = scale(m2, size);

  const note = h('p', { class: 'muted' });
  t.append(
    tableRow('Sale price per m²', rangeTxt(m2.low, m2.high, 'S/') + (usd ? ` (${rangeTxt(rngOf(usd).low, rngOf(usd).high, 'US$')})` : ''), () => [...pointRows(m2Point), ...(usd ? [['Converted at', `S/ ${s.penPerUsd} per US$ (BCRP, 10 Dec 2026)`] as Row] : [])], badges(m2Point, sel, today)),
    tableRow(`Market price for ${size} m²`, rangeTxt(marketPrice.low, marketPrice.high, 'S/'), () => [how('Price per m² times the size you chose.'), ...pointRows(m2Point)]),
    tableRow(`Rent estimate for ${size} m² per month`, rangeTxt(rent.low, rent.high, 'S/'), () => [how('Sale price per m² divided by BCRP’s price/annual-rent ratio, divided by 12, times the size. This is an estimate from asking prices, NOT a listing or a rent survey. Low = low price with high ratio; high = high price with low ratio.'), ...pointRows(per), ...pointRows(m2Point)], [...badges(per, sel, today)]),
    tableRow('A room', 'No sourced figure yet', () => [['Why', 'No official or market-report source for room rents in Lima has been recorded. It will be added only with a source.']]),
  );
  col.append(t);

  // ---- buying
  const price = numIn(state, 'pe-price', Math.round(mid(marketPrice) / 5000) * 5000);
  const limit = peruMaxLoan({ price, asOf: today, rules });
  const uitRule = rules.find((r) => r.id === 'pe-uit-2026')!;
  const uit = (uitRule.parameters as { value_pen: number }).value_pen;
  col.append(h('h3', { text: 'Buying' }));
  const b = h('table', { class: 'res' });
  const deposit = typeof state.inputs['pe-deposit'] === 'number' ? (state.inputs['pe-deposit'] as number) : limit.ok ? limit.value.minDeposit : price * 0.2;
  const loan = Math.max(price - deposit, 0);
  if (limit.ok) {
    b.append(
      tableRow('Maximum loan by value (programme)', money(limit.value.maxLoanByValue, 'S/'), () => [how('90% of the price.'), ...ruleBlocks(limit.value.rulesUsed)]),
      tableRow('Maximum loan by income', 'Unknown', () => [['Why', limit.value.incomeLimit.reason]]),
      tableRow('Minimum down payment', money(limit.value.minDeposit, 'S/'), () => [how(`Price minus the 90% financing cap (10%). The programme also states a 7.5% minimum down payment (${money(limit.value.minDownPaymentStated, 'S/')}); both cannot hold at once, so the stricter one is used.`), ...limit.value.warnings.map((w): Row => ['Caveat', w]), ...ruleBlocks(limit.value.rulesUsed)]),
      tableRow('Longest term in the programme', `${limit.value.termMaxYears} years`, () => [how('Programme maximum.'), ...ruleBlocks(limit.value.rulesUsed)]),
    );
    if (deposit < limit.value.minDeposit - 0.5) b.append(h('tr', {}, h('td', { class: 'warn', text: 'Down payment is below the minimum implied by the 90% financing cap.' })));
    if (loan > limit.value.maxLoanByValue + 0.5) b.append(h('tr', {}, h('td', { class: 'warn', text: 'The loan is above 90% of the price, which the programme does not allow.' })));
    if (numIn(state, 'pe-term', 20) > limit.value.termMaxYears) b.append(h('tr', {}, h('td', { class: 'warn', text: `The term is above the programme maximum of ${limit.value.termMaxYears} years.` })));
  } else {
    col.append(unknownBox(limit.reason + ' Payments below use your own inputs only; no lender limit is applied.'));
  }
  col.append(b);
  const rateDp = pick('mortgage-rate-tea-pen', sel);
  const rateOverride = typeof state.inputs['pe-rate'] === 'number';
  const rates = rateOverride ? [numIn(state, 'pe-rate'), numIn(state, 'pe-rate')] : rateDp ? [rngOf(rateDp).low, rngOf(rateDp).high] : null;
  const term = numIn(state, 'pe-term', 20);
  const res = h('table', { class: 'res' });
  const net = limaNet(state, today);
  const spending = numIn(state, 'pe-expenses-monthly');
  if (!rates) col.append(unknownBox('no sourced mortgage rate.'));
  else {
    const pLo = mortgagePayment({ principal: loan, annualRatePct: rates[0], years: term, convention: 'effective' });
    const pHi = mortgagePayment({ principal: loan, annualRatePct: rates[1], years: term, convention: 'effective' });
    if (pLo.ok && pHi.ok) {
      res.append(
        tableRow('Rate used (TEA)', rates[0] === rates[1] ? `${rates[0]}%` : `${rates[0]}% – ${rates[1]}%`, () => rateDp && !rateOverride ? [['Note', 'TEA excludes insurance and fees. The TCEA you would actually pay is higher and is not available from a source here: ask lenders for it.'], ...pointRows(rateDp)] : [['Input', 'The rate you entered. Treated as a TEA and converted to a monthly rate as (1 + TEA)^(1/12) − 1, not TEA / 12.']], rateDp && !rateOverride ? badges(rateDp, sel, today) : []),
        tableRow('Monthly payment (capital + interest)', rangeTxt(pLo.value.monthly, pHi.value.monthly, 'S/') + ` (≈ ${rangeTxt(s.toEur(pLo.value.monthly), s.toEur(pHi.value.monthly), '€')})`, () => [how(`Loan ${money(loan, 'S/')} over ${term} years at the rate above, TEA converted to a monthly rate. Excludes life and property insurance and fees, which a TCEA would include.`)]),
        tableRow('Total interest over the term', rangeTxt(pLo.value.totalInterest, pHi.value.totalInterest, 'S/'), () => [how('Payments × months − loan.')]),
      );
      if (net.low.ok && net.high.ok) {
        const shLo = pLo.value.monthly / net.high.value.netMonthly, shHi = pHi.value.monthly / net.low.value.netMonthly;
        res.append(tableRow('Payment as a share of your net pay', `${(shLo * 100).toFixed(0)}% – ${(shHi * 100).toFixed(0)}%`, () => [how('Monthly payment divided by net monthly cash pay from the Money panel (low to high). Peruvian lenders’ own limit for this share is not recorded.')]));
      }
    }
  }
  col.append(res);
  // costs and saving
  const alc = peruAlcabala({ price, uit, newFromBuilder: state.inputs['pe-new-build'] === true, asOf: today, rules });
  const closing = limit.ok && alc.ok ? peruBuyingCosts({ price, alcabala: alc.value.amount, closingCostsCap: limit.value.closingCostsCap }) : alc.ok ? { low: alc.value.amount, high: alc.value.amount } : null;
  const c2 = h('table', { class: 'res' });
  if (closing && alc.ok) {
    c2.append(
      tableRow('Buying costs', limit.ok ? rangeTxt(closing.low, closing.high, 'S/') : money(closing.low, 'S/') + ' (alcabala only)', () => [how('Low = alcabala (3% above the first 10 UIT, buyer pays). High = the programme’s 5% cap on all closing costs (appraisal, title study, notary, registry, alcabala, disbursement fee).'), ['Alcabala', alc.value.note], ...ruleBlocks([alc.value.ruleId, ...(limit.ok ? limit.value.rulesUsed : [])])]),
    );
    const need = { low: deposit + closing.low, high: deposit + closing.high };
    c2.append(tableRow('Cash needed up front', rangeTxt(need.low, need.high, 'S/'), () => [how('Down payment plus buying costs.')]));
    if (limit.ok && limit.value.bbpPossible > 0) c2.append(tableRow('Possible Bono del Buen Pagador', money(limit.value.bbpPossible, 'S/'), () => [how('Subsidy tier for this price. Not counted above: conditions apply and it must be repaid on early full prepayment within 5 years.'), ...ruleBlocks(limit.value.rulesUsed)]));
    if (net.low.ok && net.high.ok && rent) {
      const savingsPen = s.toPen(s.savingsEur);
      const best = monthsToSave({ target: need.low, savings: savingsPen, monthlySaving: net.high.value.netMonthly - spending - rent.low });
      const worst = monthsToSave({ target: need.high, savings: savingsPen, monthlySaving: net.low.value.netMonthly - spending - rent.high });
      c2.append(tableRow('Time to save the cash needed', timeRange(best, worst), () => [how(`(Cash needed − savings of ${money(savingsPen, 'S/')}) ÷ (net pay − your spending − estimated rent), best case to worst case. No interest earned, no change in prices or pay.`)]));
    }
  }
  col.append(c2);
  col.append(h('p', { class: 'muted', text: `Age ${s.age} + ${term} years = ${s.age + term} at the end of the term. No Peruvian age limit is recorded: ask lenders.` }));
  return col;
}

function timeRange(best: { ok: boolean; value?: number; reason?: string }, worst: { ok: boolean; value?: number; reason?: string }): string {
  const fmt = (m: number) => (m === 0 ? 'now' : m >= 24 ? `${(m / 12).toFixed(1)} years` : `${m} months`);
  if (best.ok && worst.ok) return best.value === worst.value ? fmt(best.value as number) : `${fmt(best.value as number)} – ${fmt(worst.value as number)}`;
  if (best.ok) return `${fmt(best.value as number)} at best; at worst you save nothing (unknown)`;
  return 'Unknown: nothing left to save at these inputs';
}

function ireland(ctx: Ctx, s: Omit<Shared, never>): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.ireland, col = h('div', {}, h('h3', { text: `Ireland: ${places.find((p) => p.id === sel)!.name}` }));
  const type = strIn(state, 'ie-housing-type', '1bed');
  const t = h('table', { class: 'res' });
  const rentMetric = type === '1bed' ? 'rent-1bed-monthly' : type === '2bed' ? 'rent-2bed-monthly' : null;
  const rentDp = rentMetric ? pick(rentMetric, sel) : undefined;
  if (rentMetric && rentDp) {
    t.append(tableRow(`Average rent, ${type === '1bed' ? 'one-bed' : 'two-bed'}, per month`, formatValue(rentDp), () => pointRows(rentDp), badges(rentDp, sel, today)));
  } else if (rentMetric) t.append(tableRow('Average rent', 'No sourced figure', () => [['Why', 'No RTB figure at this level or a broader one.']]));
  else t.append(tableRow('A room', 'No sourced figure yet', () => [['Why', 'No official or market-report source for room rents in Ireland has been recorded (the Daft.ie report could not be read automatically). It will be added only with a source.']]));
  const med = pick('median-home-price', sel), ftb = pick('median-home-price-ftb', sel);
  if (med) t.append(tableRow('Median home price (monthly medians, 12 months)', formatValue(med), () => pointRows(med), badges(med, sel, today)));
  if (ftb && ftb.place.id === sel) t.append(tableRow('…first-time buyers only', formatValue(ftb), () => pointRows(ftb), badges(ftb, sel, today)));
  t.append(tableRow('Price per m²', 'Not published', () => [['Why', 'The CSO does not publish a price per m² and no other source has been recorded. The tool does not derive one.']]));
  col.append(t);

  col.append(h('h3', { text: 'Buying' }));
  const own = ireNet(state, today);
  if (!own.ok) { col.append(unknownBox(own.reason)); return col; }
  const partnerGross = numIn(state, 'ie-partner-income');
  const partner = partnerGross > 0 ? ireNet(state, today, partnerGross) : null;
  if (partner && !partner.ok) { col.append(unknownBox(partner.reason)); return col; }
  const householdGross = own.value.grossAnnual + (partner?.ok ? partner.value.grossAnnual : 0);
  const householdNet = own.value.netMonthly + (partner?.ok ? partner.value.netMonthly : 0);
  const price = numIn(state, 'ie-price', med ? Math.round(mid(rngOf(med)) / 5000) * 5000 : 400000);
  const limit = irelandMaxLoan({ householdGrossIncome: householdGross, price, asOf: today, rules });
  if (!limit.ok) { col.append(unknownBox(limit.reason)); return col; }
  const L = limit.value;
  const deposit = typeof state.inputs['ie-deposit'] === 'number' ? (state.inputs['ie-deposit'] as number) : L.minDeposit;
  const loan = Math.max(price - deposit, 0);
  const b = h('table', { class: 'res' });
  b.append(
    tableRow('Maximum loan under the rules', money(L.maxLoan, '€'), () => [how(`The lower of 4 × household gross income (${money(L.byIncome, '€')}) and 90% of the price (${money(L.byValue, '€')}). ${L.binding === 'income' ? 'Income is the binding limit.' : 'The price (90% LTV) is the binding limit.'}`), ...ruleBlocks(L.rulesUsed)]),
    tableRow('Minimum deposit', money(L.minDeposit, '€'), () => [how('Price minus the maximum loan.'), ...ruleBlocks(L.rulesUsed)]),
  );
  if (deposit < L.minDeposit - 0.5) b.append(h('tr', {}, h('td', { class: 'warn', text: 'Your deposit is below the minimum the rules allow. A lender could only lend this under its limited exception allowance.' })));
  col.append(b);
  const term = numIn(state, 'ie-term', 30);
  const maxTerm = irelandMaxTerm({ asOf: today, rules, age: s.age });
  const rateDp = pick('mortgage-rate-new-business', sel);
  const rateOverride = typeof state.inputs['ie-rate'] === 'number';
  const rates = rateOverride ? [numIn(state, 'ie-rate'), numIn(state, 'ie-rate')] : rateDp ? [rngOf(rateDp).low, rngOf(rateDp).high] : null;
  const res = h('table', { class: 'res' });
  if (rates) {
    const pLo = mortgagePayment({ principal: loan, annualRatePct: rates[0], years: term, convention: 'effective' });
    const pHi = mortgagePayment({ principal: loan, annualRatePct: rates[1], years: term, convention: 'effective' });
    if (pLo.ok && pHi.ok) {
      res.append(
        tableRow('Rate used', rates[0] === rates[1] ? `${rates[0]}%` : `${rates[0]}% – ${rates[1]}%`, () => rateDp && !rateOverride ? [['Note', 'An average of new house-purchase loans across Irish lenders (annualised agreed rate). Your rate depends on lender, fixed or variable, and your loan-to-value.'], ...pointRows(rateDp)] : [['Input', 'The rate you entered, treated as an annual effective rate.']], rateDp && !rateOverride ? badges(rateDp, sel, today) : []),
        tableRow('Monthly payment (capital + interest)', rangeTxt(pLo.value.monthly, pHi.value.monthly, '€') + ` (≈ ${rangeTxt(s.toPen(pLo.value.monthly), s.toPen(pHi.value.monthly), 'S/')})`, () => [how(`Loan ${money(loan, '€')} over ${term} years at the rate above (annual rate converted to a monthly rate). Excludes mortgage protection and home insurance.`)]),
        tableRow('Total interest over the term', rangeTxt(pLo.value.totalInterest, pHi.value.totalInterest, '€'), () => [how('Payments × months − loan.')]),
        tableRow('Payment as a share of net pay', `${((pLo.value.monthly / householdNet) * 100).toFixed(0)}% – ${((pHi.value.monthly / householdNet) * 100).toFixed(0)}%`, () => [how(`Monthly payment divided by household net pay of ${money(householdNet, '€')} per month (from the Money panel${partner ? ', plus your partner' : ''}).`)]),
      );
    }
  }
  col.append(res);
  const fees: FeeRange[] = dataPoints.filter((d) => d.metric.startsWith('buying-fee-') && d.range).map((d) => ({ id: d.id, low: d.range!.low, high: d.range!.high, optional: d.metric === 'buying-fee-survey' }));
  const costs = irelandBuyingCosts({ price, asOf: today, rules, fees });
  const c2 = h('table', { class: 'res' });
  if (costs.ok) {
    const C = costs.value, feePts = dataPoints.filter((d) => d.metric.startsWith('buying-fee-'));
    c2.append(tableRow('Buying costs', rangeTxt(C.low, C.high, '€'), () => [how(`Stamp duty ${money(C.stampDuty, '€')} plus fee ranges (valuation, land registry, legal fees; the optional survey only in the high end).`), ...C.warnings.map((w): Row => ['Caveat', w]), ...ruleBlocks(['ie-stamp-duty-residential']), ...feePts.flatMap((d) => pointRows(d))], feePts.some((d) => d.verification === 'unverified') ? [h('span', { class: 'badge stale', text: 'includes unverified fee' })] : []));
    const need = { low: deposit + C.low, high: deposit + C.high };
    c2.append(tableRow('Cash needed up front', rangeTxt(need.low, need.high, '€'), () => [how('Deposit plus buying costs.')]));
    const rent = rentDp ? rngOf(rentDp) : null;
    const spending = numIn(state, 'ie-expenses-monthly');
    if (rent) {
      const best = monthsToSave({ target: need.low, savings: s.savingsEur, monthlySaving: householdNet - spending - rent.low });
      const worst = monthsToSave({ target: need.high, savings: s.savingsEur, monthlySaving: householdNet - spending - rent.high });
      c2.append(tableRow('Time to save the cash needed', timeRange(best, worst), () => [how(`(Cash needed − savings of ${money(s.savingsEur, '€')}) ÷ (household net pay − your spending − rent), best case to worst case. No interest earned, no change in prices or pay.`)]));
    }
  } else col.append(unknownBox(costs.reason));
  col.append(c2);
  col.append(h('p', { class: 'muted', text: maxTerm.ok ? `Typical longest term: ${maxTerm.value.typicalMaxYears} years (market practice). Age ${s.age} + ${term} years = ${s.age + term} at the end. ${maxTerm.value.reason}` : maxTerm.reason }));
  col.append(h('p', { class: 'muted', text: 'Not modelled: Help to Buy, the First Home Scheme, lender exceptions, work-permit holders’ eligibility (see Work), mortgage protection and home insurance.' }));
  return col;
}
