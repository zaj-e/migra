import { criteria, dataPoints, metrics, places, rules } from './data';
import { broaderLevelNote, formatValue } from './format';
import { ACTIVE_CRITERIA, buildExport, exportFileName, parseImport, type Snapshot, type State } from './state';
import { deleteAllMyData, loadSnapshots, loadState, saveSnapshots, saveState } from './storage';
import { isStale, oldestRetrieved, pointFreshnessMonths, ruleFreshnessMonths } from '../engine/freshness';
import { placeIdsFor } from '../engine/places';
import type { DataPoint, Place, Rule } from '../engine/types';

// All text goes through textContent / createTextNode: data files can never inject markup.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: { class?: string; text?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  for (const k of kids) el.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return el;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let state: State = loadState(places);
let snapshots: Snapshot[] = loadSnapshots(places);
const today = new Date().toISOString().slice(0, 10);
const placeById = (id: string): Place => places.find((p) => p.id === id) as Place;

function persist() { saveState(state); saveSnapshots(snapshots); }
function say(msg: string) { $('status').textContent = msg; }

/** Data the active criteria use for the two selected places (own level and broader levels only). */
function relevant(): { points: DataPoint[]; rules: Rule[] } {
  const ids = new Set([...placeIdsFor(places, state.selection.lima), ...placeIdsFor(places, state.selection.ireland)]);
  const on = (c: string) => state.criteria[c] === true;
  return {
    points: dataPoints.filter((d) => on(d.criterion) && ids.has(d.place.id)),
    rules: rules.filter((r) => on(r.criterion) && ids.has(r.place)),
  };
}

function renderFreshness() {
  const { points, rules: rs } = relevant();
  const oldest = oldestRetrieved([...points, ...rs]);
  $('freshness').textContent = oldest
    ? `Data for the current criteria updated as of ${oldest}`
    : 'No data loaded yet for the current criteria.';
}

function renderPickers() {
  const fill = (sel: HTMLSelectElement, country: 'PE' | 'IE', current: string) => {
    sel.replaceChildren();
    for (const p of places.filter((x) => x.country === country && x.selectable)) {
      const o = h('option', { text: p.level === 'zone' ? `${p.name} (district)` : p.name });
      o.value = p.id; o.selected = p.id === current; sel.append(o);
    }
  };
  fill($('pick-lima'), 'PE', state.selection.lima);
  fill($('pick-ireland'), 'IE', state.selection.ireland);

  const box = $('criteria-toggles');
  box.replaceChildren(h('legend', { text: 'Criteria' }));
  for (const id of ACTIVE_CRITERIA) {
    const c = criteria.find((x) => x.id === id)!;
    const cb = h('input'); cb.type = 'checkbox'; cb.checked = state.criteria[id] !== false;
    cb.addEventListener('change', () => { state.criteria[id] = cb.checked; persist(); render(); });
    box.append(h('label', {}, cb, c.label));
  }
  const later = criteria.filter((c) => c.phase > 1).map((c) => c.label).join(', ');
  box.append(h('span', { class: 'muted', text: `Planned, not built yet: ${later}.` }));
}

function pointItem(dp: DataPoint, selectedId: string): HTMLElement {
  const metric = metrics.find((m) => m.id === dp.metric);
  const li = h('li');
  const btn = h('button', { class: 'num', text: formatValue(dp) });
  btn.type = 'button'; btn.setAttribute('aria-expanded', 'false');
  li.append(h('span', { text: `${metric?.label ?? dp.metric}: ` }), btn);
  const note = broaderLevelNote(dp.place.id, selectedId, places);
  if (note) li.append(h('span', { class: 'badge', text: note }));
  const months = pointFreshnessMonths(dp, metrics);
  if (months !== null && isStale(dp.retrieved_on, months, today)) li.append(h('span', { class: 'badge stale', text: 'stale' }));

  const detail = h('dl', { class: 'detail' });
  detail.hidden = true;
  const row = (k: string, v: string) => detail.append(h('dt', { text: k }), h('dd', { text: v }));
  row('Source', `${dp.source.publisher} — ${dp.source.title} (${dp.source.kind})`);
  row('Link', dp.source.url);
  row('Period', dp.period);
  row('Retrieved on', dp.retrieved_on);
  row('Published for', `${placeById(dp.place.id)?.name ?? dp.place.id} (${dp.place.level})`);
  row('Notes', dp.notes);
  row('Reuse terms', dp.source.reuse_terms);
  for (const c of dp.conflicts ?? []) {
    row('Conflicting source', `${formatValue({ value: c.value, range: c.range, unit: dp.unit })} — ${c.source.publisher}: ${c.source.title} (${c.source.url}). ${c.note}`);
  }
  btn.addEventListener('click', () => { detail.hidden = !detail.hidden; btn.setAttribute('aria-expanded', String(!detail.hidden)); });
  li.append(detail);
  return li;
}

function renderPanels() {
  const main = $('panels');
  main.replaceChildren();
  const sides = [
    { label: 'Lima', id: state.selection.lima },
    { label: 'Ireland', id: state.selection.ireland },
  ];
  for (const cid of ACTIVE_CRITERIA) {
    if (state.criteria[cid] === false) continue;
    const crit = criteria.find((c) => c.id === cid)!;
    const mine = (id: string) => dataPoints.filter((d) => d.criterion === cid && placeIdsFor(places, id).includes(d.place.id));
    const all = sides.flatMap((s) => mine(s.id));
    const asOf = oldestRetrieved(all);
    const section = h('section', { class: 'panel' });
    section.append(h('header', {}, h('h2', { text: crit.label }), h('span', { class: 'muted', text: asOf ? `Data as of ${asOf}` : 'No data yet' })));
    if (crit.description) section.append(h('p', { class: 'muted', text: crit.description }));
    const cols = h('div', { class: 'cols' });
    for (const s of sides) {
      const col = h('div');
      col.append(h('h3', { text: `${s.label}: ${placeById(s.id).name}` }));
      const pts = mine(s.id);
      if (!pts.length) col.append(h('p', { class: 'muted', text: crit.implemented ? 'No sourced figure for this place or a broader level.' : 'Not built yet. This panel will fill in a later milestone.' }));
      else { const ul = h('ul', { class: 'points' }); pts.forEach((p) => ul.append(pointItem(p, s.id))); col.append(ul); }
      cols.append(col);
    }
    section.append(cols);
    main.append(section);
  }
}

function render() { renderFreshness(); renderPanels(); }

$('pick-lima').addEventListener('change', (e) => { state.selection.lima = (e.target as HTMLSelectElement).value; persist(); render(); });
$('pick-ireland').addEventListener('change', (e) => { state.selection.ireland = (e.target as HTMLSelectElement).value; persist(); render(); });

$('btn-export').addEventListener('click', () => {
  const now = new Date();
  const blob = new Blob([JSON.stringify(buildExport(state, snapshots, now), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a'); a.href = url; a.download = exportFileName(now); a.click();
  URL.revokeObjectURL(url);
  say(`Exported to ${a.download}. Keep this file private: do not commit or share it.`);
});
$('file-import').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const r = parseImport(await file.text(), places);
  if (!r.ok) { say(`Import failed: ${r.error}`); return; }
  state = r.value.state; snapshots = r.value.snapshots; persist(); renderPickers(); render();
  say('Imported.');
});
$('btn-delete').addEventListener('click', () => {
  if (!window.confirm('Delete all inputs and snapshots stored by this tool in this browser?')) return;
  const n = deleteAllMyData();
  state = loadState(places); snapshots = []; renderPickers(); render();
  say(`Deleted ${n} stored item(s) from this device.`);
});

renderPickers();
render();
