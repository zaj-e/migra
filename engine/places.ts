import type { Place } from './types';

/** The place itself followed by its ancestors, nearest first (e.g. Kinsale, County Cork, Ireland). */
export function lineage(places: Place[], id: string): Place[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const out: Place[] = [];
  let cur = byId.get(id);
  while (cur && out.length < 10) {
    out.push(cur);
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return out;
}

/**
 * Data published for `placeId` itself or for a broader level above it (rule 6).
 * Never includes data from narrower places or siblings, and never derives one level from another.
 */
export function placeIdsFor(places: Place[], placeId: string): string[] {
  return lineage(places, placeId).map((p) => p.id);
}
