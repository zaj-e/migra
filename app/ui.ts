import { dataPoints, metrics, places, rules } from './data';
import { h, numButton, type Row } from './dom';
import { broaderLevelNote } from './format';
import { numIn, strIn } from './pay';
import { ruleRows } from './money-panel';
import type { State } from './state';
import { isStale, pointFreshnessMonths, pointStaleBasis } from '../engine/freshness';
import { placeIdsFor } from '../engine/places';
import type { DataPoint, Rule } from '../engine/types';

export interface Ctx { state: State; persist: () => void; today: string }
export interface Rng { low: number; central?: number; high: number }

export const nf = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 0 });
export const money = (n: number, c: string) => `${c} ${nf.format(n)}`;
export const rangeTxt = (lo: number, hi: number, c: string) => (Math.round(lo) === Math.round(hi) ? money(lo, c) : `${money(lo, c)} – ${money(hi, c)}`);
export const rngOf = (d: DataPoint): Rng => (d.range ? d.range : { low: d.value as number, high: d.value as number });
export const scale = (r: Rng, k: number): Rng => ({ low: r.low * k, central: r.central === undefined ? undefined : r.central * k, high: r.high * k });
export const mid = (r: Rng) => r.central ?? (r.low + r.high) / 2; // only for choosing a slider start, never shown as data

/** The nearest figure for a metric at the place itself, else at a broader level (never narrower, never a sibling). */
export function pick(metric: string, placeId: string): DataPoint | undefined {
  for (const id of placeIdsFor(places, placeId)) { const d = dataPoints.find((x) => x.metric === metric && x.place.id === id); if (d) return d; }
  return undefined;
}
export const ruleById = (id: string) => rules.find((r) => r.id === id);
export const tableRow = (label: string, value: string, detail?: () => Row[], extra: HTMLElement[] = []) => {
  const td = h('td', {}); td.append(detail ? numButton(value, detail) : h('span', { text: value }), ...extra);
  return h('tr', {}, h('th', { text: label }), td);
};
export function badges(dp: DataPoint | undefined, selectedId: string, today: string): HTMLElement[] {
  if (!dp) return [];
  const out: HTMLElement[] = [];
  const note = broaderLevelNote(dp.place.id, selectedId, places);
  if (note) out.push(h('span', { class: 'badge', text: note }));
  const months = pointFreshnessMonths(dp, metrics);
  if (months !== null && isStale(pointStaleBasis(dp), months, today)) out.push(h('span', { class: 'badge stale', text: `stale: data ends ${pointStaleBasis(dp)}` }));
  if (dp.verification === 'unverified') out.push(h('span', { class: 'badge stale', text: 'unverified source' }));
  return out;
}
export function ruleBlocks(ids: string[]): Row[] { return ids.flatMap((id) => { const r = ruleById(id); return r ? ruleRows(r) : []; }); }
export const how = (text: string, module = 'engine/housing.ts'): Row => ['How', `${text} Calculated by tested code (${module}), not by hand.`];
export function unknownBox(reason: string) { return h('p', { class: 'unknown', text: `Unknown: ${reason} The tool does not guess.` }); }

export function slider(ctx: Ctx, key: string, label: string, min: number, max: number, step: number, dflt: number, onChange: (rebuild?: boolean) => void, resettable = false): HTMLElement {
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
export function select(ctx: Ctx, key: string, label: string, opts: [string, string][], dflt: string, onChange: () => void) {
  const sel = h('select');
  for (const [v, t] of opts) { const o = h('option', { text: t }); o.value = v; o.selected = v === strIn(ctx.state, key, dflt); sel.append(o); }
  sel.addEventListener('change', () => { ctx.state.inputs[key] = sel.value; ctx.persist(); onChange(); });
  return h('label', { class: 'field' }, h('span', { text: label }), sel);
}
export function check(ctx: Ctx, key: string, label: string, onChange: () => void) {
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = ctx.state.inputs[key] === true;
  cb.addEventListener('change', () => { ctx.state.inputs[key] = cb.checked; ctx.persist(); onChange(); });
  return h('label', { class: 'field inline' }, cb, h('span', { text: label }));
}

