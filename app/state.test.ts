import { describe, it, expect } from 'vitest';
import placesDoc from '../data/places.json';
import type { Place } from '../engine/types';
import { buildExport, defaultState, exportFileName, parseImport, sanitizeState } from './state';

const places = placesDoc.places as Place[];

describe('state export/import', () => {
  it('round-trips state and snapshots', () => {
    const s = defaultState();
    s.inputs['gross-salary-ie'] = 60000;
    s.selection.ireland = 'ie-kinsale';
    const text = JSON.stringify(buildExport(s, [{ name: 'A', saved_on: '2026-12-12', state: s }], new Date('2026-12-12T10:00:00Z')));
    const r = parseImport(text, places);
    expect(r.ok && r.value.state).toEqual(s);
    expect(r.ok && r.value.snapshots).toHaveLength(1);
  });
  it('uses the ignored file name pattern', () => {
    expect(exportFileName(new Date('2026-12-12T10:00:00Z'))).toMatch(/\.placecompare\.json$/);
  });
  it('rejects wrong places, wrong countries, bad types and foreign files', () => {
    expect(sanitizeState({ selection: { ireland: 'pe-lima-metro' } }, places).ok).toBe(false);
    expect(sanitizeState({ selection: { lima: 'ie-cork' } }, places).ok).toBe(false); // not selectable
    expect(sanitizeState({ criteria: { money: 'yes' } }, places).ok).toBe(false);
    expect(sanitizeState({ inputs: { x: { nested: 1 } } }, places).ok).toBe(false);
    expect(sanitizeState({ inputs: { 'Bad Key': 1 } }, places).ok).toBe(false);
    expect(parseImport('{"format":"other"}', places).ok).toBe(false);
    expect(parseImport('nope', places).ok).toBe(false);
  });
  it('does not pollute prototypes', () => {
    const r = parseImport('{"format":"placecompare-export","version":1,"state":{"inputs":{"__proto__":1}}}', places);
    expect(r.ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('drops unknown top-level keys', () => {
    const r = sanitizeState({ selection: {}, evil: 1 }, places);
    expect(r.ok && Object.keys(r.value)).toEqual(['selection', 'criteria', 'inputs']);
  });
});
