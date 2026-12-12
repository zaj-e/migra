// Pure state handling: defaults, export/import validation. No DOM, no storage.
import type { Place } from '../engine/types';

export const STORAGE_PREFIX = 'placecompare:';
export const EXPORT_FORMAT = 'placecompare-export';
export const EXPORT_VERSION = 1;
export const EXPORT_SUFFIX = '.placecompare.json';

export type InputValue = number | string | boolean | null;
export interface State {
  selection: { lima: string; ireland: string };
  criteria: Record<string, boolean>;
  /** Personal inputs (salary, savings, age, ...). Filled from Milestone 1. Browser-only. */
  inputs: Record<string, InputValue>;
}
export interface Snapshot { name: string; saved_on: string; state: State }
export interface ExportFile {
  format: typeof EXPORT_FORMAT; version: typeof EXPORT_VERSION; exported_on: string; state: State; snapshots: Snapshot[];
}

export const ACTIVE_CRITERIA = ['money', 'housing', 'work'] as const;

export function defaultState(): State {
  return {
    selection: { lima: 'pe-lima-metro', ireland: 'ie-cork-city' },
    criteria: { money: true, housing: true, work: true },
    inputs: {},
  };
}

const KEY_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Validate untrusted JSON into a State. Unknown keys are dropped; wrong types are errors. */
export function sanitizeState(raw: unknown, places: Place[]): Parsed<State> {
  if (!isRecord(raw)) return { ok: false, error: 'state must be an object' };
  const out = defaultState();
  const sel = raw.selection;
  if (isRecord(sel)) {
    for (const [slot, country] of [['lima', 'PE'], ['ireland', 'IE']] as const) {
      const id = sel[slot];
      if (id === undefined) continue;
      const p = places.find((x) => x.id === id);
      if (typeof id !== 'string' || !p || !p.selectable || p.country !== country) return { ok: false, error: `invalid ${slot} place` };
      out.selection[slot] = id;
    }
  }
  if (isRecord(raw.criteria)) {
    for (const k of ACTIVE_CRITERIA) {
      const v = raw.criteria[k];
      if (v === undefined) continue;
      if (typeof v !== 'boolean') return { ok: false, error: `criteria.${k} must be true or false` };
      out.criteria[k] = v;
    }
  }
  if (isRecord(raw.inputs)) {
    const entries = Object.entries(raw.inputs);
    if (entries.length > 200) return { ok: false, error: 'too many inputs' };
    for (const [k, v] of entries) {
      if (!KEY_RE.test(k)) return { ok: false, error: `invalid input name "${k.slice(0, 20)}"` };
      if (!(v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 2000))) {
        return { ok: false, error: `input ${k} has an unsupported value` };
      }
      Object.defineProperty(out.inputs, k, { value: v, enumerable: true, writable: true, configurable: true });
    }
  }
  return { ok: true, value: out };
}

export function buildExport(state: State, snapshots: Snapshot[], now: Date): ExportFile {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exported_on: now.toISOString().slice(0, 10), state, snapshots };
}

export function exportFileName(now: Date): string {
  return `my-inputs-${now.toISOString().slice(0, 10)}${EXPORT_SUFFIX}`;
}

export function parseImport(text: string, places: Place[]): Parsed<{ state: State; snapshots: Snapshot[] }> {
  if (text.length > 2_000_000) return { ok: false, error: 'file too large' };
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return { ok: false, error: 'not valid JSON' }; }
  if (!isRecord(doc) || doc.format !== EXPORT_FORMAT) return { ok: false, error: 'not a placecompare export file' };
  if (doc.version !== EXPORT_VERSION) return { ok: false, error: `unsupported version ${String(doc.version)}` };
  const st = sanitizeState(doc.state, places);
  if (!st.ok) return st;
  const snapshots: Snapshot[] = [];
  if (doc.snapshots !== undefined) {
    if (!Array.isArray(doc.snapshots) || doc.snapshots.length > 50) return { ok: false, error: 'invalid snapshots' };
    for (const s of doc.snapshots) {
      if (!isRecord(s) || typeof s.name !== 'string' || s.name.length > 80 || typeof s.saved_on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.saved_on)) {
        return { ok: false, error: 'invalid snapshot' };
      }
      const ss = sanitizeState(s.state, places);
      if (!ss.ok) return { ok: false, error: `snapshot "${s.name}": ${ss.error}` };
      snapshots.push({ name: s.name, saved_on: s.saved_on, state: ss.value });
    }
  }
  return { ok: true, value: { state: st.value, snapshots } };
}
