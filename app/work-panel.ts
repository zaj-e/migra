import { dataPoints, places, rules } from './data';
import { h, numButton, type Row } from './dom';
import { formatValue } from './format';
import { numIn, strIn } from './pay';
import { pointRows, ruleRows } from './money-panel';
import { badges, check, how as howIn, pick, rngOf, ruleBlocks, select, slider, tableRow, type Ctx } from './ui';
import { criticalSkillsChecks, earliestEmployerChange, lenderAcceptance, percentChange, stamp4EarliestDate, type Status } from '../engine/work';
import { placeIdsFor } from '../engine/places';
import type { DataPoint } from '../engine/types';

const nf = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 });
const how = (text: string) => howIn(text, 'engine/work.ts');
const STATUS_TEXT: Record<Status, string> = { pass: 'Meets', fail: 'Does not meet', depends: 'Depends on the source', unknown: 'Unknown' };
const ROLES: Record<string, { label: string; ie: string | null; pe: string | null }> = {
  devops: { label: 'DevOps Engineer', ie: 'salary-annual-devops-engineer', pe: 'salary-monthly-devops-engineer-pen' },
  platform: { label: 'Platform Engineer', ie: null, pe: null },
};
const company = (d: DataPoint) => { const w = d.id.split('-')[2]; return w[0].toUpperCase() + w.slice(1); };

export function mountWork(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  const body = h('div');
  const rerender = () => render(body, ctx);
  host.append(
    h('p', { class: 'muted', text: 'Pick the role you are comparing. Figures are for that role, or say plainly when none exists. Permit rules are recorded for a Peruvian national moving to Ireland on a Critical Skills Employment Permit; other permit types are not covered.' }),
    select(ctx, 'work-role', 'Role', [['devops', 'DevOps Engineer'], ['platform', 'Platform Engineer']], 'devops', rerender),
    body,
  );
  render(body, ctx);
}

function none(label: string, why: string) { return tableRow(label, 'No sourced figure', () => [['Why', why]]); }

function render(body: HTMLElement, ctx: Ctx) {
  body.replaceChildren();
  const { state } = ctx;
  const role = ROLES[strIn(state, 'work-role', 'devops')] ?? ROLES.devops;
  const cols = h('div', { class: 'cols' });
  cols.append(lima(ctx, role), ireland(ctx, role));
  body.append(cols, permits(ctx));
}

// ------------------------------------------------------------------ Lima
function lima(ctx: Ctx, role: (typeof ROLES)[string]): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.lima;
  const col = h('div', {}, h('h3', { text: `Lima: ${places.find((p) => p.id === sel)!.name}` }));
  const t = h('table', { class: 'res' });
  const pay = role.pe ? pick(role.pe, sel) : undefined;
  if (pay) {
    const r = rngOf(pay);
    t.append(tableRow(`${role.label} salary per month`, `${formatValue(pay)}`, () => pointRows(pay), badges(pay, sel, today)));
    const mine = numIn(state, 'pe-gross-monthly', 8000);
    t.append(h('tr', {}, h('td', { class: 'muted', text: `Your gross monthly salary input (from Money): S/ ${nf.format(mine)}, ${mine < r.low ? 'below' : mine > r.high ? 'above' : 'within'} that range.` })));
  } else t.append(none(`${role.label} salary`, role.pe ? 'No salary figure for this role at this place or a broader level.' : 'No salary figure for Platform Engineer in Lima has been found from any source.'));
  t.append(
    none('Demand for this role', 'No official, recruiter or job-site series for demand in Lima or Peru has been recorded. Indeed Hiring Lab does not cover Peru, and the Peruvian press and recruiter surveys found were not dated reliably enough to cite. It will be added only with a source.'),
    none('Hiring and layoff trend', 'No sourced series for Lima or Peru yet. MTPE formal-employment data (planilla electrónica) and ManpowerGroup\'s employment outlook are candidates to check.'),
    none('Seniority levels', 'No source splits salaries by seniority for Lima.'),
  );
  col.append(t, h('p', { class: 'muted', text: 'Work permits: not modelled for Lima. The permit rules recorded below are for a Peruvian national moving to Ireland.' }));
  return col;
}

// ------------------------------------------------------------------ Ireland
function ireland(ctx: Ctx, role: (typeof ROLES)[string]): HTMLElement {
  const { state, today } = ctx;
  const sel = state.selection.ireland;
  const col = h('div', {}, h('h3', { text: `Ireland: ${places.find((p) => p.id === sel)!.name}` }));
  const t = h('table', { class: 'res' });
  const salaryRow = (label: string, metric: string) => {
    const d = pick(metric, sel);
    if (!d) return none(label, 'No recruiter figure at this place or a broader level.');
    return tableRow(label, `${formatValue(d)} (all levels)`, () => pointRows(d), badges(d, sel, today));
  };
  if (role.ie) {
    t.append(salaryRow(`${role.label} salary per year`, role.ie));
    const d = pick(role.ie, sel);
    if (d) {
      const mine = numIn(state, 'ie-gross-annual', 60000), r = rngOf(d);
      t.append(h('tr', {}, h('td', { class: 'muted', text: `Your gross annual salary input (from Money): €${nf.format(mine)}, ${mine < r.low ? 'below' : mine > r.high ? 'above' : 'within'} that range.` })));
    }
  } else t.append(none(`${role.label} salary`, 'Neither Morgan McKinley nor any other source read publishes a Platform Engineer salary for Ireland. The related roles below are the nearest published figures; they are different jobs.'));
  t.append(
    salaryRow('Related: Site Reliability Engineer per year', 'salary-annual-sre'),
    salaryRow('Related: Cloud Engineer per year', 'salary-annual-cloud-engineer'),
    none('Salary by seniority', 'The recruiter guide combines all levels in one range. No source split junior, mid and senior for these roles has been recorded.'),
    none('Demand for this role', 'No role-level demand series (job counts for DevOps or Platform roles in Cork or Dublin) has been recorded. The figures below are national and cover the whole sector or all occupations.'),
  );
  // sector employment and postings (national), year-on-year computed by code
  const emp = pick('ict-sector-employment', sel), empPrior = pick('ict-sector-employment-prior-year', sel);
  if (emp && empPrior) {
    const ch = percentChange(empPrior.value as number, emp.value as number);
    t.append(tableRow('Employees in information and communication (national)', `${nf.format(emp.value as number)}${ch.ok ? `, ${ch.value >= 0 ? '+' : ''}${ch.value.toFixed(1)}% on a year earlier` : ''}`, () => [how(`Change on the same quarter a year earlier: ${nf.format(empPrior.value as number)} to ${nf.format(emp.value as number)}.`), ...pointRows(emp), ...pointRows(empPrior)], badges(emp, sel, today)));
  }
  const earn = pick('ict-sector-weekly-earnings', sel);
  if (earn) t.append(tableRow('Average weekly earnings, whole sector', formatValue(earn), () => pointRows(earn), badges(earn, sel, today)));
  const idx = pick('job-postings-index-total', sel), idxPrior = pick('job-postings-index-total-prior-year', sel);
  if (idx && idxPrior) {
    const ch = percentChange(idxPrior.value as number, idx.value as number);
    t.append(tableRow('Job postings on Indeed, all occupations (national)', `index ${idx.value}${ch.ok ? `, ${ch.value >= 0 ? '+' : ''}${ch.value.toFixed(1)}% on a year earlier` : ''}`, () => [how(`Change on a year earlier: ${idxPrior.value} to ${idx.value}, calculated by tested code. 100 = the 1 Feb 2020 level.`), ...pointRows(idx), ...pointRows(idxPrior)], badges(idx, sel, today)));
  }
  // layoffs: events for this place and broader levels
  const ids = placeIdsFor(places, sel);
  const cuts = dataPoints.filter((d) => d.metric === 'announced-job-cuts' && ids.includes(d.place.id)).sort((a, b) => (b.period_end ?? '').localeCompare(a.period_end ?? ''));
  t.append(h('tr', {}, h('th', { text: 'Announced job cuts in 2026 (selected employers only)' }), h('td', {}, ...cuts.flatMap((d) => [numButton(`${company(d)}: ${formatValue(d)}`, () => pointRows(d)), h('br')]))));
  t.append(h('tr', {}, h('td', { class: 'muted', text: 'These are company announcements, often global programmes, not a count of layoffs in the sector, and they do not show hiring.' })));
  col.append(t);

  // occupations list
  const csol = rules.find((r) => r.id === 'ie-csol-ict-occupations')!;
  const l = h('table', { class: 'res' });
  l.append(tableRow('On the Critical Skills Occupations List?', 'Unknown for this role', () => [how('ICT groups 2133 to 2137 and 2139 are listed; DevOps and Platform Engineer are not named, so it depends on the job\'s duties.'), ...ruleRows(csol)], badges(undefined, sel, today)));
  col.append(l);
  return col;
}

// ------------------------------------------------------------------ permits
function permits(ctx: Ctx): HTMLElement {
  const { state } = ctx;
  const wrap = h('div', { class: 'fx' }, h('h3', { text: 'Moving to Ireland: Critical Skills Employment Permit (a Peruvian national)' }));
  const out = h('div');
  const redo = () => fill(out, ctx);
  wrap.append(
    h('p', { class: 'muted', text: 'A checklist of the published conditions for each answer you give. It does not decide eligibility: the Department of Enterprise does.' }),
    h('div', { class: 'cols' },
      h('div', {},
        slider(ctx, 'ie-offer-salary', 'Gross annual salary of the Irish job offer (€), optional: starts from your Ireland salary input', 20000, 200000, 500, numIn(state, 'ie-gross-annual', 60000), redo),
        select(ctx, 'csep-degree', 'Relevant degree or higher?', [['unknown', 'Not sure'], ['yes', 'Yes'], ['no', 'No']], 'unknown', redo),
        select(ctx, 'csep-csol', 'Is the job on the Critical Skills Occupations List?', [['unknown', 'Not known (default for DevOps and Platform)'], ['yes', 'Yes (confirmed)'], ['no', 'No']], 'unknown', redo),
        check(ctx, 'csep-graduate', 'I got my qualification in the last 12 months', redo),
        select(ctx, 'csep-offer-years', 'Length of the job offer', [['unknown', 'Not sure'], ['2', '2 years or more'], ['1', 'Less than 2 years']], 'unknown', redo)),
      h('div', {}, h('label', { class: 'field' }, h('span', { text: 'Planned start of employment in Ireland (YYYY-MM-DD), optional' }), (() => {
        const i = h('input'); i.type = 'text'; i.placeholder = '2027-03-01'; i.value = strIn(state, 'ie-start-date', ''); i.maxLength = 10;
        i.addEventListener('input', () => { if (/^\d{4}-\d{2}-\d{2}$/.test(i.value) && !Number.isNaN(Date.parse(i.value))) { state.inputs['ie-start-date'] = i.value; ctx.persist(); redo(); } else if (i.value === '') { delete state.inputs['ie-start-date']; ctx.persist(); redo(); } });
        return i; })())),
    ),
    out,
  );
  fill(out, ctx);
  return wrap;
}

function fill(out: HTMLElement, ctx: Ctx) {
  out.replaceChildren();
  const { state, today } = ctx;
  const tri = (k: string) => (strIn(state, k, 'unknown') === 'yes' ? true : strIn(state, k, 'unknown') === 'no' ? false : null);
  const offerYears = strIn(state, 'csep-offer-years', 'unknown');
  const salary = numIn(state, 'ie-offer-salary', numIn(state, 'ie-gross-annual', 60000));
  const res = criticalSkillsChecks({
    offeredSalary: salary, hasRelevantDegree: tri('csep-degree'), graduatedWithin12Months: state.inputs['csep-graduate'] === true,
    jobOfferYears: offerYears === 'unknown' ? null : Number(offerYears), onCsol: tri('csep-csol'), asOf: today, rules,
  });
  const t = h('table', { class: 'res' });
  if (!res.ok) { out.append(h('p', { class: 'unknown', text: `Unknown: ${res.reason} The tool does not guess.` })); return; }
  for (const c of res.value.checks) {
    t.append(tableRow(c.label, STATUS_TEXT[c.status], () => [['Result', `${STATUS_TEXT[c.status]}. ${c.detail}`], how('Compares your answers with the published thresholds and conditions.'), ...ruleBlocks(res.value.ruleIds)],
      c.status === 'depends' ? [h('span', { class: 'badge stale', text: 'sources differ' })] : []));
  }
  const start = strIn(state, 'ie-start-date', '');
  const chg = start ? earliestEmployerChange({ employmentStart: start, asOf: today, rules }) : null;
  const s4 = start ? stamp4EarliestDate({ employmentStart: start, asOf: today, rules }) : null;
  const cond = rules.find((r) => r.id === 'ie-csep-conditions')!, st4 = rules.find((r) => r.id === 'ie-stamp4-after-critical-skills')!;
  t.append(tableRow('Earliest new permit with another employer', chg?.ok ? chg.value.date : `${(cond.parameters as { min_months_with_first_employer: number }).min_months_with_first_employer} months after you start`, () => [how('Start date plus the minimum months with the first employer.'), ...ruleRows(cond)]));
  t.append(tableRow('Earliest Stamp 4 application (no permit needed after)', s4?.ok ? s4.value.date : `${(st4.parameters as { months_from_start_of_employment: number }).months_from_start_of_employment} months after you start`, () => [how('Start date plus 21 months. Conditions apply (kept permit and registration conditions, good character).'), ...ruleRows(st4)], [h('span', { class: 'badge stale', text: 'sources differ' })]));
  const fees = cond.parameters as { application_fee_eur: number; irp_registration_fee_eur: number; months_to_find_job_after_redundancy: number };
  t.append(tableRow('Fees and redundancy', `€${nf.format(fees.application_fee_eur)} permit + €${nf.format(fees.irp_registration_fee_eur)} registration; ${fees.months_to_find_job_after_redundancy} months to find a new job if made redundant`, () => ruleRows(cond)));
  const lender = lenderAcceptance({ asOf: today, rules });
  if (!lender.ok) t.append(tableRow('Will Irish lenders lend to a Stamp 1 permit holder?', 'Unknown', () => [['Why', lender.reason], ...(lender.evidence ?? []).map((e): Row => ['Evidence found (not a rule)', e]), ...ruleRows(rules.find((r) => r.id === 'ie-lender-acceptance-permit-holders')!)], [h('span', { class: 'badge stale', text: 'unverified source' })]));
  out.append(t, ...res.value.warnings.map((w) => h('p', { class: 'warn', text: w })));
}
