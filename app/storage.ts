// Thin localStorage wrapper. Every key is namespaced; nothing is ever put in the URL.
import { STORAGE_PREFIX, defaultState, sanitizeState, type Snapshot, type State } from './state';
import type { Place } from '../engine/types';

const STATE_KEY = STORAGE_PREFIX + 'state';
const SNAP_KEY = STORAGE_PREFIX + 'snapshots';

export function loadState(places: Place[]): State {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const r = sanitizeState(JSON.parse(raw), places);
    return r.ok ? r.value : defaultState();
  } catch {
    return defaultState();
  }
}
export function saveState(state: State): void {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked: keep working in memory */ }
}
export function loadSnapshots(places: Place[]): Snapshot[] {
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: Snapshot[] = [];
    for (const s of arr) {
      const st = sanitizeState(s?.state, places);
      if (st.ok && typeof s.name === 'string' && typeof s.saved_on === 'string') out.push({ name: s.name.slice(0, 80), saved_on: s.saved_on, state: st.value });
    }
    return out;
  } catch { return []; }
}
export function saveSnapshots(snaps: Snapshot[]): void {
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(snaps)); } catch { /* ignore */ }
}
/** Removes only this app's keys; other GitHub Pages projects on the same origin are untouched. */
export function deleteAllMyData(): number {
  const mine: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(STORAGE_PREFIX)) mine.push(k);
  }
  mine.forEach((k) => localStorage.removeItem(k));
  return mine.length;
}
