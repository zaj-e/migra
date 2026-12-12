import { dataPoints, places, rules } from './data';
import { h, type Row } from './dom';
import { formatValue } from './format';
import { limaNet, ireNet, numIn, strIn, DEFAULTS } from './pay';
import { pointRows } from './money-panel';
import { badges, check, how as howIn, pick, rngOf, ruleBlocks, select, slider, tableRow, unknownBox, type Ctx } from './ui';
import { irelandCardIncomeHint, irelandInsuranceCost, irelandPublicOutOfPocket, peruContributionSplit, peruEpsOutpatientCopays, peruEssaludVisitCharge } from '../engine/health';

const how = (text: string) => howIn(text, 'engine/health.ts');
const nf = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 });
const eur = (n: number) => `€${nf.format(n)}`;
const pen = (n: number) => `S/ ${nf.format(n)}`;
const rg = (lo: number, hi: number, f: (n: number) => string) => (Math.round(lo) === Math.round(hi) ? f(lo) : `${f(lo)} – ${f(hi)}`);

export function mountHealth(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  const body = h('div');
  const rerender = () => render(body, ctx);
  host.append(
    h('p', { class: 'muted', text: 'How each system works, what you pay at the point of use, and private cover. Costs are ranges built from the visits you enter. No source for waiting times or quality of care has been recorded, so they are not compared. Your visits, plan and age stay in this browser.' }),
    h('div', { class: 'cols' },
      h('div', {}, h('h3', { text: 'Lima: your use of care' }),
        slider(ctx, 'health-pe-visits', 'Outpatient visits per year', 0, 30, 1, 3, rerender),
        h('p', { class: 'muted', text: 'Your plan comes from the Money panel (the EPS tick box).' })),
      h('div', {}, h('h3', { text: 'Ireland: your use of care' }),
        slider(ctx, 'health-ie-gp', 'GP visits per year', 0, 30, 1, 3, rerender),
        slider(ctx, 'health-ie-ed', 'Emergency department visits per year', 0, 6, 1, 0, rerender),
        slider(ctx, 'health-ie-rx', 'Monthly spend on prescribed medicines (€)', 0, 400, 5, 20, rerender),
        select(ctx, 'health-ie-household', 'For the card income check I am', [['alone', 'A single person living alone'], ['family', 'A single person living with family']], 'alone', rerender),
        select(ctx, 'health-ie-insurance', 'Private health insurance', [['no', 'Not buying it'], ['yes', 'Compare the cost']], 'no', rerender),
        check(ctx, 'health-ie-within9', 'I would buy it within nine months of becoming resident in Ireland', rerender),
        slider(ctx, 'health-ie-prior', 'Years of earlier private cover after age 34', 0, 30, 1, 0, rerender))),
    body,
  );
  render(body, ctx);
}

function render(body: HTMLElement, ctx: Ctx) {
  body.replaceChildren(h('div', { class: 'cols' }, lima(ctx), ireland(ctx)));
}

function lima(ctx: Ctx): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.lima;
  const col = h('div', {}, h('h3', { text: `Lima: ${places.find((p) => p.id === sel)!.name}` }));
  const monthly = numIn(state, 'pe-gross-monthly', DEFAULTS['pe-gross-monthly']);
  const visits = numIn(state, 'health-pe-visits', 3);
  const eps = state.inputs['pe-eps'] === true;
  const t = h('table', { class: 'res' });
  const split = peruContributionSplit({ monthlyGross: monthly, asOf: today, rules });
  if (!split.ok) { col.append(unknownBox(split.reason)); return col; }
  const S = split.value;
  t.append(
    tableRow('EsSalud (your employer pays)', `${pen(S.employerTotal)} a month, 9% of your pay`, () => [how('9% of the monthly salary you entered in Money. It is paid by the employer and not deducted from you; it covers you and your dependants.'), ...ruleBlocks(['pe-essalud-regular'])], [h('span', { class: 'badge stale', text: 'per-visit charge unverified' })]),
    tableRow('If your employer offers an EPS', `${pen(S.employerEps)} goes to the EPS and ${pen(S.employerEssalud)} stays with EsSalud`, () => [how('2.25% and 6.75% of your monthly salary. Whether your employer offers an EPS and which plan is a matter for the employer.'), ...ruleBlocks(['pe-eps-contribution-split'])]),
  );
  const any = pick('health-insurance-coverage-any', sel), sis = pick('health-insurance-coverage-sis-only', sel);
  if (any && sis) t.append(tableRow('People with health insurance (national)', `${any.value}% of the population; ${sis.value}% only through the SIS`, () => [...pointRows(any), ...pointRows(sis)], badges(any, sel, today)));
  const charge = peruEssaludVisitCharge();
  t.append(tableRow('EsSalud charge per visit', 'Unknown', () => [['Why', charge.ok ? '' : charge.reason], ...ruleBlocks(['pe-essalud-regular'])], [h('span', { class: 'badge stale', text: 'unverified source' })]));
  const cop = peruEpsOutpatientCopays({ visits, monthlyIncome: monthly, asOf: today, rules });
  if (cop.ok) {
    const C = cop.value.cap;
    t.append(
      tableRow(`With an EPS: copay ceiling per outpatient visit`, pen(C.outpatientMax), () => [how('2% of the monthly salary you entered (the contract says "monthly income" without saying gross or net).'), ...C.warnings.map((w): Row => ['Caveat', w]), ...ruleBlocks([C.ruleId])]),
      tableRow(`With an EPS: copays for ${visits} outpatient visits a year`, `${pen(cop.value.low)} – ${pen(cop.value.high)}`, () => [how(`Zero at best (emergency, maternity and preventive care have no copay) and the legal ceiling for every outpatient visit at worst, times ${visits} visits. Your plan\'s actual copays can be anywhere in between and are not recorded.`), ...ruleBlocks([C.ruleId])]),
      tableRow('With an EPS: copay ceiling per hospital attention', pen(C.inpatientMax), () => [how('10% of the monthly salary you entered.'), ...ruleBlocks([C.ruleId])]),
    );
  }
  for (const [label, why] of [
    ['Private clinic without insurance', 'No source for private clinic prices in Lima has been recorded (clinic price lists found were for specific insurers\' programmes, not general prices).'],
    ['Adding dependants to an EPS', 'Plan-specific and paid by you; no plan prices are recorded because they differ by employer.'],
    ['Waiting times and quality', 'No sourced figure recorded.'],
  ] as [string, string][]) t.append(tableRow(label, 'No sourced figure', () => [['Why', why]]));
  col.append(t, h('p', { class: 'muted', text: eps ? 'Your Money panel says you are in an EPS, so the EPS rows apply to you.' : 'Your Money panel says you are not in an EPS: the EPS rows show what one would involve. Without an EPS you use EsSalud.' }));
  return col;
}

function ireland(ctx: Ctx): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.ireland;
  const col = h('div', {}, h('h3', { text: `Ireland: ${places.find((p) => p.id === sel)!.name}` }));
  const t = h('table', { class: 'res' });
  const gpDp = pick('gp-visit-fee', sel);
  const gpRange = gpDp ? rngOf(gpDp) : null;
  const net = ireNet(state, today);
  const netWeekly = net.ok ? net.value.netAnnual / 52 : null;
  const alone = strIn(state, 'health-ie-household', 'alone') === 'alone';

  t.append(tableRow('Who can use public hospitals', 'People ordinarily resident', () => [how('Public in-patient and out-patient services are open to anyone who lives in Ireland and intends to stay at least a year. Public in-patient charges were abolished on 17 April 2023.'), ...ruleBlocks(['ie-hospital-charges'])]));
  if (netWeekly !== null) {
    const hint = irelandCardIncomeHint({ netWeeklyIncome: netWeekly, livingAlone: alone, asOf: today, rules });
    if (hint.ok) {
      const H = hint.value;
      t.append(tableRow('Medical card / GP visit card (free GP visits)', `Your net pay ${eur(netWeekly)} a week; basic rates ${eur(H.medicalCardLimit)} / ${eur(H.gpVisitCardLimit)}`, () => [how(`Your net weekly pay from the Money panel (${eur(netWeekly)}) compared with the HSE basic weekly rates for a single person under 66 (${alone ? 'living alone' : 'living with family'}). ${H.aboveGpVisitCardBasicRate ? 'You are above both basic rates.' : H.aboveMedicalCardBasicRate ? 'You are above the medical card rate but below the GP visit card rate.' : 'You are below both basic rates.'} The HSE decides after allowances, savings and discretion.`), ...ruleBlocks([H.ruleId])]));
    }
  }
  t.append(
    tableRow('Emergency department', '€100 without a GP referral; none with one', () => [...ruleBlocks(['ie-hospital-charges'])]),
    tableRow('Prescribed medicines', 'At most €80 a month (Drugs Payment Scheme)', () => ruleBlocks(['ie-drugs-payment-scheme'])),
  );
  if (gpDp) t.append(tableRow('Private GP visit fee', formatValue(gpDp), () => pointRows(gpDp), badges(gpDp, sel, today)));

  if (gpRange) {
    const cost = irelandPublicOutOfPocket({
      gpVisits: numIn(state, 'health-ie-gp', 3), gpFee: gpRange, edVisits: numIn(state, 'health-ie-ed', 0), monthlyPrescriptionSpend: numIn(state, 'health-ie-rx', 20),
      hasGpVisitCard: false, asOf: today, rules,
    });
    if (cost.ok) t.append(tableRow('Your yearly out-of-pocket cost, public system', rg(cost.value.low, cost.value.high, eur), () => [how('Adds GP visits at the published fee range, emergency visits (free with a GP referral, €100 without) and prescriptions (at most €80 a month), from the visits you entered. It assumes no GP visit card, which is the case when your income is above the basic rates.'), ...cost.value.lines.map((l): Row => [l.label, rg(l.low, l.high, eur)]), ...cost.value.warnings.map((w): Row => ['Not included', w]), ...ruleBlocks(['ie-hospital-charges', 'ie-drugs-payment-scheme'])], gpDp ? badges(gpDp, sel, today) : []));
    else t.append(h('tr', {}, h('td', {}, unknownBox(cost.reason))));
  } else t.append(tableRow('Your yearly out-of-pocket cost, public system', 'No GP fee source', () => [['Why', 'No GP fee figure for this place or a broader level.']]));

  if (strIn(state, 'health-ie-insurance', 'no') === 'yes') {
    const avg = pick('health-insurance-weighted-avg-premium', sel);
    const age = numIn(state, 'age', 35);
    if (avg) {
      const r = irelandInsuranceCost({ age, basePremium: avg.value as number, boughtWithinNineMonthsOfResidence: state.inputs['health-ie-within9'] === true, priorYearsOfCoverAfter34: numIn(state, 'health-ie-prior'), asOf: today, rules });
      if (r.ok) {
        const I = r.value;
        t.append(
          tableRow('Private insurance: market average premium', `${eur(avg.value as number)} per adult per year`, () => pointRows(avg), badges(avg, sel, today)),
          tableRow(`Private insurance at age ${age}: yearly cost after tax relief`, eur(I.netPremium), () => [how(`Average premium ${eur(avg.value as number)} plus a lifetime loading of ${(I.loadingShare * 100).toFixed(0)}% = ${eur(I.grossPremium)}, minus tax relief of ${eur(I.relief)}. Your age comes from the Housing panel.`), ...I.warnings.map((w): Row => ['Caveat', w]), ...ruleBlocks(I.ruleIds)], I.loadingShare > 0 ? [h('span', { class: 'badge stale', text: `loading ${(I.loadingShare * 100).toFixed(0)}% for up to ${I.loadingYearsPaid} years` })] : []),
        );
      } else t.append(h('tr', {}, h('td', {}, unknownBox(r.reason))));
    } else t.append(tableRow('Private insurance', 'No sourced premium', () => [['Why', 'No premium figure found.']]));
  }
  for (const [label, why] of [
    ['What a private plan covers and its copays', 'Plan-specific; the HIA price comparison tool lists plans. No plan benefits or copays are recorded.'],
    ['Waiting times and quality', 'No sourced figure recorded.'],
  ] as [string, string][]) t.append(tableRow(label, 'No sourced figure', () => [['Why', why]]));
  col.append(t, h('p', { class: 'muted', text: 'Dental, optical, private-patient charges and mortgage-style long-term costs are not included.' }));
  return col;
}
