import { dataPoints, places, rules, personTypes } from './data';
import { h, numButton, type Row } from './dom';
import { eurToPen, irelandNetPay, penToEur, peruNetPay, peruNetPayAcrossAfps, priceLevelVsUs, priceLevelRatio, type FxRate, type NetPay, type PeruNetPay } from '../engine/money';
import { isStale, ruleFreshnessMonths } from '../engine/freshness';
import { formatValue } from './format';
import type { State } from './state';
import type { Conflict, DataPoint, Result, Rule } from '../engine/types';

const nf = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 });
const money = (n: number, cur: string) => `${cur} ${nf.format(n)}`;
const range = (lo: number, hi: number, cur: string) => (Math.round(lo) === Math.round(hi) ? money(lo, cur) : `${money(lo, cur)} – ${money(hi, cur)}`);

const ruleById = (id: string) => rules.find((r) => r.id === id);
const pointById = (id: string) => dataPoints.find((d) => d.id === id) as DataPoint;
const ptLabel = (id: string) => personTypes.find((p) => p.id === id)?.label ?? id;

function sourceRows(prefix: string, src: Rule['source'] | DataPoint['source']): Row[] {
  return [[`${prefix}Source`, `${src.publisher}: ${src.title} (${src.kind})`], [`${prefix}Link`, src.url], [`${prefix}Reuse terms`, src.reuse_terms]];
}
function conflictRows(cs: Conflict[] | undefined, unit: string): Row[] {
  return (cs ?? []).map((c): Row => ['Other source', `${formatValue({ value: c.value, range: c.range, unit })}: ${c.source.publisher}, ${c.source.title} (${c.source.url}). ${c.note}`]);
}
export function ruleRows(r: Rule): Row[] {
  const rows: Row[] = [
    [`Rule ${r.id}`, r.notes],
    ...sourceRows('', r.source),
    ['Applies to', r.applies_to.map(ptLabel).join('; ')],
    ['In force', `${r.effective_from} to ${r.effective_to ?? 'open-ended'}`],
    ['Retrieved on', r.retrieved_on],
  ];
  if (r.verification === 'unverified') rows.push(['UNVERIFIED', 'Not confirmed on the publisher’s own page. Check the source before relying on this figure.']);
  rows.push(...conflictRows(r.conflicts, ''));
  return rows;
}
export function pointRows(d: DataPoint): Row[] {
  const published = places.find((p) => p.id === d.place.id)?.name ?? d.place.id;
  return [
    ['Value', formatValue(d)], ...sourceRows('', d.source), ['Period', d.period], ['Retrieved on', d.retrieved_on],
    ['Published for', `${published} (${d.place.level} level)`], ['Notes', d.notes], ...conflictRows(d.conflicts, d.unit),
  ];
}
const derivedRows = (what: string, ids: string[]): Row[] => [
  ['How', `${what} Calculated by tested code (engine/money.ts), not by hand, from the rules listed below.`],
  ...ids.flatMap((id) => { const r = ruleById(id); return r ? ruleRows(r) : []; }),
];

function badgeFor(rs: Rule[], today: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (rs.some((r) => isStale(r.retrieved_on, ruleFreshnessMonths(r), today))) out.push(h('span', { class: 'badge stale', text: 'stale' }));
  if (rs.some((r) => r.verification === 'unverified')) out.push(h('span', { class: 'badge stale', text: 'unverified source' }));
  if (rs.some((r) => (r.parameters as { status?: string }).status === 'announced')) out.push(h('span', { class: 'badge', text: 'announced, not yet law' }));
  return out;
}

interface Ctx { state: State; persist: () => void; today: string }
const DEFAULTS = { 'ie-gross-annual': 60000, 'pe-gross-monthly': 8000 };
const numIn = (s: State, k: string, d = 0): number => { const v = s.inputs[k]; return typeof v === 'number' && Number.isFinite(v) ? v : d; };
const strIn = (s: State, k: string, d: string): string => { const v = s.inputs[k]; return typeof v === 'string' ? v : d; };

function slider(ctx: Ctx, key: keyof typeof DEFAULTS | string, label: string, min: number, max: number, step: number, dflt: number, onChange: () => void): HTMLElement {
  const value = numIn(ctx.state, key, dflt);
  const num = h('input'); num.type = 'number'; num.min = String(min); num.step = String(step); num.value = String(value);
  const rng = h('input'); rng.type = 'range'; rng.min = String(min); rng.max = String(max); rng.step = String(step); rng.value = String(value);
  const set = (v: number) => { if (!Number.isFinite(v) || v < 0) return; ctx.state.inputs[key] = v; ctx.persist(); onChange(); };
  rng.addEventListener('input', () => { num.value = rng.value; set(Number(rng.value)); });
  num.addEventListener('input', () => { rng.value = num.value; set(Number(num.value)); });
  return h('label', { class: 'field' }, h('span', { text: label }), rng, num);
}
function select(ctx: Ctx, key: string, label: string, opts: [string, string][], dflt: string, onChange: () => void): HTMLElement {
  const sel = h('select');
  for (const [v, t] of opts) { const o = h('option', { text: t }); o.value = v; o.selected = v === strIn(ctx.state, key, dflt); sel.append(o); }
  sel.addEventListener('change', () => { ctx.state.inputs[key] = sel.value; ctx.persist(); onChange(); });
  return h('label', { class: 'field' }, h('span', { text: label }), sel);
}
function check(ctx: Ctx, key: string, label: string, onChange: () => void): HTMLElement {
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = ctx.state.inputs[key] === true;
  cb.addEventListener('change', () => { ctx.state.inputs[key] = cb.checked; ctx.persist(); onChange(); });
  return h('label', { class: 'field inline' }, cb, h('span', { text: label }));
}

function unknownBox(reason: string): HTMLElement {
  return h('p', { class: 'unknown', text: `Unknown: ${reason} The tool does not guess.` });
}
function tableRow(label: string, value: string, detail?: () => Row[], extra: HTMLElement[] = []): HTMLElement {
  const td = h('td', {});
  td.append(detail ? numButton(value, detail) : h('span', { text: value }), ...extra);
  return h('tr', {}, h('th', { text: label }), td);
}

export function mountMoney(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  const results = h('div', { class: 'cols' });
  const fxBox = h('div', { class: 'fx' });
  const rerender = () => renderResults(results, fxBox, ctx);

  const cols = h('div', { class: 'cols' });
  const limaIn = h('div', {}, h('h3', { text: 'Lima: your pay (soles)' }));
  limaIn.append(
    slider(ctx, 'pe-gross-monthly', 'Gross monthly base salary (S/)', 1500, 30000, 100, DEFAULTS['pe-gross-monthly'], rerender),
    select(ctx, 'pe-pension', 'Pension system', [['afp-any', 'AFP (any of the four: shows a range)'], ['onp', 'ONP (public)'], ['habitat', 'AFP Habitat'], ['integra', 'AFP Integra'], ['prima', 'AFP Prima'], ['profuturo', 'AFP Profuturo']], 'afp-any', rerender),
    check(ctx, 'pe-eps', 'I am in an EPS private health plan (changes the extraordinary bonus)', rerender),
    slider(ctx, 'pe-expenses-monthly', 'Your monthly spending in Lima (S/), optional', 0, 20000, 100, 0, rerender),
  );
  const ieIn = h('div', {}, h('h3', { text: 'Ireland: your pay (euro)' }));
  ieIn.append(
    slider(ctx, 'ie-gross-annual', 'Gross annual salary (€)', 20000, 200000, 1000, DEFAULTS['ie-gross-annual'], rerender),
    select(ctx, 'ie-rules-date', 'Tax rules', [['today', 'In force today'], ['2027', 'From 1 Jan 2027 (announced in Budget 2027)']], 'today', rerender),
    h('p', { class: 'muted', text: 'Single person, one PAYE income, Class A PRSI.' }),
    slider(ctx, 'ie-expenses-monthly', 'Your monthly spending in Ireland (€), optional', 0, 10000, 50, 0, rerender),
  );
  cols.append(limaIn, ieIn);
  host.append(
    h('p', { class: 'muted', text: 'The values in the sliders are examples to start from, not a recommendation. Change them to your own. Everything you enter stays in this browser.' }),
    cols, results, fxBox,
  );
  rerender();
}

function renderResults(results: HTMLElement, fxBox: HTMLElement, ctx: Ctx) {
  const { state, today } = ctx;
  results.replaceChildren();
  fxBox.replaceChildren();

  // ---- exchange rate (dated, with its conflict)
  const usd = pointById('fx-pen-per-usd-bcrp-2026-12-10'), eur = pointById('fx-usd-per-eur-ecb-2026-12-10'), bcrpEur = pointById('fx-pen-per-eur-bcrp-2026-12-10');
  const rate = (d: DataPoint): FxRate => ({ value: d.value as number, date: d.period.slice(0, 10), ruleOrPointId: d.id });
  const cross = eurToPen(1, rate(usd), rate(eur));

  // ---- Lima
  const asOfPe = today;
  const peBase = { monthlyGross: numIn(state, 'pe-gross-monthly', DEFAULTS['pe-gross-monthly']), eps: state.inputs['pe-eps'] === true, asOf: asOfPe, rules };
  const pension = strIn(state, 'pe-pension', 'afp-any');
  let limaLow: Result<PeruNetPay>, limaHigh: Result<PeruNetPay>;
  if (pension === 'afp-any') {
    const r = peruNetPayAcrossAfps(peBase);
    limaLow = r.ok ? { ok: true, value: r.value.low } : r; limaHigh = r.ok ? { ok: true, value: r.value.high } : r;
  } else {
    const r = peruNetPay({ ...peBase, pension: pension === 'onp' ? { system: 'ONP' } : { system: 'AFP', afp: pension as 'habitat' } });
    limaLow = r; limaHigh = r;
  }
  const limaCol = h('div', {}, h('h3', { text: 'Lima: net pay' }));
  const peExp = numIn(state, 'pe-expenses-monthly');
  if (!limaLow.ok) limaCol.append(unknownBox(limaLow.reason));
  else if (limaHigh.ok) {
    const lo = limaLow.value, hi = limaHigh.value, rs = lo.rulesUsed.map(ruleById).filter(Boolean) as Rule[];
    const ids = lo.rulesUsed;
    const t = h('table', { class: 'res' });
    t.append(
      tableRow('Gross per year incl. 2 gratificaciones + bonus', money(lo.grossAnnual, 'S/'), () => derivedRows('Twelve salaries + two gratificaciones + the extraordinary bonus (9%, or 6.75% with EPS).', ids)),
      tableRow('Income tax (5th category)', money(lo.deductions[0].annual, 'S/'), () => derivedRows('Annual income minus 7 UIT, taxed 8/14/17/20/30% by UIT band.', ids)),
      tableRow('Pension', range(Math.min(lo.deductions[1].annual, hi.deductions[1].annual), Math.max(lo.deductions[1].annual, hi.deductions[1].annual), 'S/'), () => derivedRows('ONP 13%, or AFP 10% + insurance premium + that AFP’s flow commission, on the monthly salary only.', ids)),
      tableRow('Net cash per month (gratificaciones spread over 12 months)', range(lo.netMonthly, hi.netMonthly, 'S/'), () => derivedRows('(Gross per year − tax − pension) / 12.', ids), badgeFor(rs, today)),
      tableRow('CTS deposit per month-equivalent (employer deposit, not cash)', money(lo.ctsMonthlyEquivalent, 'S/'), () => derivedRows('Annual CTS = salary + one sixth of a gratification, deposited by the employer in May and November. Spread over 12 months here. Its tax treatment and withdrawal rules are not modelled.', ids)),
    );
    if (peExp > 0) t.append(tableRow('Left after your spending (cash)', range(lo.netMonthly - peExp, hi.netMonthly - peExp, 'S/'), () => [['How', 'Net cash per month minus the spending you entered. The spending is your own input, not sourced data.']]));
    limaCol.append(t);
    const eurLo = penToEur(lo.netMonthly, rate(usd), rate(eur)).amount, eurHi = penToEur(hi.netMonthly, rate(usd), rate(eur)).amount;
    limaCol.append(h('p', { class: 'muted' }, `In euro at the cross rate: ${range(eurLo, eurHi, '€')} per month.`));
    for (const w of lo.warnings) limaCol.append(h('p', { class: 'warn', text: w }));
  }

  // ---- Ireland
  const asOfIe = strIn(state, 'ie-rules-date', 'today') === '2027' && today < '2027-01-01' ? '2027-01-01' : today;
  const ie = irelandNetPay({ grossAnnual: numIn(state, 'ie-gross-annual', DEFAULTS['ie-gross-annual']), asOf: asOfIe, household: 'single', rules });
  const ieCol = h('div', {}, h('h3', { text: 'Ireland: net pay' }));
  const ieExp = numIn(state, 'ie-expenses-monthly');
  if (!ie.ok) ieCol.append(unknownBox(ie.reason));
  else {
    const n = ie.value, rs = n.rulesUsed.map(ruleById).filter(Boolean) as Rule[];
    const t = h('table', { class: 'res' });
    t.append(
      tableRow('Gross per year', money(n.grossAnnual, '€'), () => [['Input', 'The salary you entered. Not sourced data.']]),
      tableRow('Income tax (after credits)', money(n.deductions[0].annual, '€'), () => derivedRows('20% to the standard rate band, 40% above, minus personal and employee credits.', n.rulesUsed), badgeFor(rs.filter((r) => r.series === 'ie-income-tax-bands' || r.series === 'ie-tax-credits'), today)),
      tableRow('USC', money(n.deductions[1].annual, '€'), () => derivedRows('Universal Social Charge, banded on total income.', n.rulesUsed), badgeFor(rs.filter((r) => r.series === 'ie-usc'), today)),
      tableRow('PRSI (Class A)', money(n.deductions[2].annual, '€'), () => derivedRows('PRSI rate in force on the date, on weekly earnings, less the PRSI credit where it applies.', n.rulesUsed), badgeFor(rs.filter((r) => r.series === 'ie-prsi-class-a'), today)),
      tableRow('Net per month', money(n.netMonthly, '€'), () => derivedRows('(Gross − income tax − USC − PRSI) / 12.', n.rulesUsed)),
    );
    if (ieExp > 0) t.append(tableRow('Left after your spending', money(n.netMonthly - ieExp, '€'), () => [['How', 'Net per month minus the spending you entered. The spending is your own input, not sourced data.']]));
    ieCol.append(t);
    const pen = eurToPen(n.netMonthly, rate(usd), rate(eur)).amount;
    ieCol.append(h('p', { class: 'muted', text: `In soles at the cross rate: ${money(pen, 'S/')} per month.` }));
    for (const w of n.warnings) ieCol.append(h('p', { class: 'warn', text: w }));
  }
  results.append(limaCol, ieCol);

  // ---- exchange rate and price level
  const fx = h('div', {});
  fx.append(h('h3', { text: 'Exchange rate' }));
  const rateLine = h('p', {}, '1 € = ');
  rateLine.append(numButton(`S/ ${cross.rate.toFixed(3)}`, () => [
    ['How', 'Cross rate: BCRP interbank USD/PEN (sell) multiplied by the ECB EUR/USD reference rate, both for 10 Dec 2026. Calculated by tested code.'],
    ...pointRows(usd).map(([k, v]): Row => [`USD/PEN: ${k}`, v]), ...pointRows(eur).map(([k, v]): Row => [`EUR/USD: ${k}`, v]),
  ]), h('span', { class: 'muted', text: ` (cross of BCRP and ECB, ${cross.rateDates[0]}). ` }));
  rateLine.append(h('span', { text: 'BCRP’s own euro series shows ' }), numButton(`S/ ${(bcrpEur.value as number).toFixed(3)}`, () => pointRows(bcrpEur)), h('span', { class: 'muted', text: ` (${(((bcrpEur.value as number) / cross.rate - 1) * 100).toFixed(1)}% different; shown because sources disagree).` }));
  fx.append(rateLine);

  const [pI, pP, fI, fP] = ['ppp-households-ie-2025', 'ppp-households-pe-2025', 'fx-official-ie-2025', 'fx-official-pe-2025'].map(pointById);
  const plIe = priceLevelVsUs(pI.value as number, fI.value as number), plPe = priceLevelVsUs(pP.value as number, fP.value as number);
  const ratio = priceLevelRatio({ ppp: pI.value as number, fx: fI.value as number }, { ppp: pP.value as number, fx: fP.value as number });
  fx.append(h('h3', { text: 'Price level' }));
  const pl = h('p', {}, 'Household consumption price level (United States = 100): Ireland ');
  pl.append(numButton(String(Math.round(plIe * 100)), () => [['How', 'PPP conversion factor divided by the official exchange rate (World Bank method), calculated by tested code.'], ...pointRows(pI).map(([k, v]): Row => [`PPP: ${k}`, v]), ...pointRows(fI).map(([k, v]): Row => [`Exchange rate: ${k}`, v])]));
  pl.append(' · Peru ', numButton(String(Math.round(plPe * 100)), () => [['How', 'PPP conversion factor divided by the official exchange rate (World Bank method), calculated by tested code.'], ...pointRows(pP).map(([k, v]): Row => [`PPP: ${k}`, v]), ...pointRows(fP).map(([k, v]): Row => [`Exchange rate: ${k}`, v])]));
  pl.append(h('span', { class: 'muted', text: ` → on average, household consumption costs about ${ratio.toFixed(1)}× as much in Ireland as in Peru.` }));
  fx.append(pl, h('p', { class: 'muted', text: 'What this does and does not measure: a national average over everything households buy (rent and services included), for 2025, extrapolated from the 2021 benchmark. It is not a Lima or Cork/Dublin price, and it says nothing about your own spending. Enter your own spending above instead.' }));
  fxBox.append(fx);
}
