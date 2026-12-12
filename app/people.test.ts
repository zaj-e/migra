import { describe, it, expect } from 'vitest';
import placesDoc from '../data/places.json';
import type { Place } from '../engine/types';
import { ASPECTS, MAX_NOTE, noteOf, overallKey, peopleKey, ratingOf, setNote, setRating } from './people';
import { buildExport, defaultState, parseImport, sanitizeState, STORAGE_PREFIX } from './state';

const places = placesDoc.places as Place[];

describe('people and society keys', () => {
  it('every possible key is a valid stored input name (short enough, allowed characters) for every selectable place', () => {
    for (const p of places.filter((x) => x.selectable)) {
      for (const a of ASPECTS) for (const k of ['r', 'n'] as const) {
        const key = peopleKey(p.id, a.id, k);
        expect(key).toMatch(/^[a-z0-9][a-z0-9_.-]{0,63}$/);
      }
      expect(overallKey(p.id)).toMatch(/^[a-z0-9][a-z0-9_.-]{0,63}$/);
    }
  });
  it('ratings are whole numbers 1 to 5; anything else is rejected and not stored', () => {
    const inputs: Record<string, number | string | boolean | null> = {};
    expect(setRating(inputs, 'ie-kinsale', 'belonging', 4)).toBe(true);
    expect(ratingOf(inputs, 'ie-kinsale', 'belonging')).toBe(4);
    expect(setRating(inputs, 'ie-kinsale', 'belonging', 6)).toBe(false);
    expect(setRating(inputs, 'ie-kinsale', 'belonging', 2.5)).toBe(false);
    expect(ratingOf(inputs, 'ie-kinsale', 'belonging')).toBe(4);   // unchanged by the rejected values
    expect(setRating(inputs, 'ie-kinsale', 'belonging', 0)).toBe(true);
    expect(ratingOf(inputs, 'ie-kinsale', 'belonging')).toBeNull();
  });
  it('a corrupted stored rating counts as not rated', () => {
    expect(ratingOf({ [peopleKey('pe-lima-metro', 'pace', 'r')]: 9 }, 'pe-lima-metro', 'pace')).toBeNull();
    expect(ratingOf({ [peopleKey('pe-lima-metro', 'pace', 'r')]: 'high' }, 'pe-lima-metro', 'pace')).toBeNull();
  });
  it('notes are trimmed to the limit and cleared when empty', () => {
    const inputs: Record<string, number | string | boolean | null> = {};
    const key = peopleKey('ie-cork-city', 'welcome', 'n');
    setNote(inputs, key, 'x'.repeat(MAX_NOTE + 50), MAX_NOTE);
    expect(noteOf(inputs, key)).toHaveLength(MAX_NOTE);
    setNote(inputs, key, '   ', MAX_NOTE);
    expect(noteOf(inputs, key)).toBe('');
    expect(key in inputs).toBe(false);
  });
});

describe('ratings and notes survive export and import, and never become a score', () => {
  it('round-trips ratings and multi-line unicode notes', () => {
    const s = defaultState();
    setRating(s.inputs, 'pe-lima-metro', 'family-friends', 5);
    setNote(s.inputs, peopleKey('pe-lima-metro', 'family-friends', 'n'), 'Mi familia está aquí.\nSecond line — “quotes”', MAX_NOTE);
    setNote(s.inputs, overallKey('ie-kinsale'), 'What matters most to me…', 2000);
    const text = JSON.stringify(buildExport(s, [], new Date('2026-12-12T10:00:00Z')));
    const r = parseImport(text, places);
    expect(r.ok && r.value.state.inputs).toEqual(s.inputs);
  });
  it('accepts a full set of ratings and notes for many places (more than the old 200-input limit)', () => {
    const s = defaultState();
    for (const p of places.filter((x) => x.selectable)) for (const a of ASPECTS) { setRating(s.inputs, p.id, a.id, 3); setNote(s.inputs, peopleKey(p.id, a.id, 'n'), 'note', MAX_NOTE); }
    expect(Object.keys(s.inputs).length).toBeGreaterThan(200);
    expect(sanitizeState({ inputs: s.inputs }, places).ok).toBe(true);
  });
  it('the module exposes no total, average or ranking function', async () => {
    const mod = await import('./people');
    expect(Object.keys(mod).filter((k) => /total|sum|score|average|rank|winner|weight/i.test(k))).toEqual([]);
  });
  it('uses the shared storage namespace', () => { expect(STORAGE_PREFIX).toBe('placecompare:'); });
});
