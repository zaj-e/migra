import { describe, it, expect } from 'vitest';
import { freshUntil, isStale, oldestRetrieved } from './freshness';
import { lineage, placeIdsFor } from './places';
import type { Place } from './types';

describe('freshness', () => {
  it('adds calendar months and clamps the day', () => {
    expect(freshUntil('2026-01-31', 1)).toBe('2026-02-28');
    expect(freshUntil('2026-09-12', 3)).toBe('2026-12-12');
    expect(freshUntil('2026-11-30', 3)).toBe('2027-02-28');
    expect(freshUntil('2026-12-12', 12)).toBe('2027-12-12');
  });
  it('is stale only after the policy has elapsed', () => {
    expect(isStale('2026-09-12', 3, '2026-12-12')).toBe(false);
    expect(isStale('2026-09-12', 3, '2026-12-13')).toBe(true);
    expect(isStale('2026-01-01', 12, '2026-12-12')).toBe(false);
  });
  it('picks the oldest retrieved date, null when empty', () => {
    expect(oldestRetrieved([])).toBeNull();
    expect(oldestRetrieved([{ retrieved_on: '2026-10-01' }, { retrieved_on: '2026-03-15' }, { retrieved_on: '2026-12-01' }])).toBe('2026-03-15');
  });
});

const places: Place[] = [
  { id: 'ie', name: 'Ireland', level: 'country', country: 'IE', parent: null, selectable: false },
  { id: 'ie-cork', name: 'County Cork', level: 'region', country: 'IE', parent: 'ie', selectable: false },
  { id: 'ie-cork-city', name: 'Cork city', level: 'city', country: 'IE', parent: 'ie-cork', selectable: true },
  { id: 'ie-kinsale', name: 'Kinsale', level: 'town', country: 'IE', parent: 'ie-cork', selectable: true },
];
describe('geography lineage (rule 6)', () => {
  it('Kinsale may use County Cork and Ireland figures, never Cork city', () => {
    expect(placeIdsFor(places, 'ie-kinsale')).toEqual(['ie-kinsale', 'ie-cork', 'ie']);
    expect(placeIdsFor(places, 'ie-kinsale')).not.toContain('ie-cork-city');
    expect(lineage(places, 'missing')).toEqual([]);
  });
});
