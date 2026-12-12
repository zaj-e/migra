import { criteria, dataPoints, places, rules } from './data';
import { h } from './dom';
import { mountMoney } from './money-panel';
import { mountHousing } from './housing-panel';
import { mountWork } from './work-panel';
import { mountHealth } from './health-panel';
import { mountClimate } from './climate-panel';
import { mountSafety } from './safety-panel';
import { mountPeople } from './people-panel';
import { buildExport, exportFileName, parseImport, type Snapshot, type State } from './state';
import { deleteAllMyData, loadSnapshots, loadState, saveSnapshots, saveState } from './storage';
import { oldestRetrieved } from '../engine/freshness';
import { placeIdsFor } from '../engine/places';
import type { DataPoint, Rule } from '../engine/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ACTIVE_CRITERIA = criteria.filter((c) => c.implemented).map((c) => c.id);
let state: State = loadState(places);
let snapshots: Snapshot[] = loadSnapshots(places);
const today = new Date().toISOString().slice(0, 10);

function persist() { saveState(state); saveSnapshots(snapshots); }
function say(msg: string) { $('status').textContent = msg; }

/** Data the active criteria use for the two selected places (own level and broader levels only). */
function relevant(): { points: DataPoint[]; rules: Rule[] } {
  const ids = new Set([...placeIdsFor(places, state.selection.lima), ...placeIdsFor(places, state.selection.ireland)]);
  const on = (c: string) => ACTIVE_CRITERIA.includes(c);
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

}

function renderPanels() {
  const main = $('panels');
  main.replaceChildren();
  for (const cid of ACTIVE_CRITERIA) {
    const crit = criteria.find((c) => c.id === cid)!;
    const section = h('section', { class: 'panel' });
    const rs = rules.filter((r) => r.criterion === cid);
    const pts = dataPoints.filter((d) => d.criterion === cid);
    const asOf = oldestRetrieved([...rs, ...pts]);
    section.append(h('header', {}, h('h2', { text: crit.label }), h('span', { class: cid === 'people' ? 'badge' : 'muted', text: cid === 'people' ? 'Subjective: your own view' : asOf ? `Data as of ${asOf}` : 'No data yet' })));
    if (cid === 'money') {
      const host = h('div');
      section.append(host);
      mountMoney(host, { state, persist, today });
    } else if (cid === 'housing') {
      const host = h('div');
      section.append(host);
      mountHousing(host, { state, persist, today });
    } else if (cid === 'people') {
      const host = h('div');
      section.append(host);
      mountPeople(host, { state, persist, today });
    } else if (cid === 'climate') {
      const host = h('div');
      section.append(host);
      mountClimate(host, { state, persist, today });
    } else if (cid === 'safety') {
      const host = h('div');
      section.append(host);
      mountSafety(host, { state, persist, today });
    } else if (cid === 'healthcare') {
      const host = h('div');
      section.append(host);
      mountHealth(host, { state, persist, today });
    } else if (cid === 'work') {
      const host = h('div');
      section.append(host);
      mountWork(host, { state, persist, today });
    }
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
