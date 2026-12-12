import type { DataPoint, Place } from '../engine/types';

// Keep the decimals a published figure carries: 2 below 10, 1 below 100, none from 100 up (so 25.4 stays 25.4 and 1,239 stays 1,239).
const nf = (n: number) => new Intl.NumberFormat('en-IE', { maximumFractionDigits: Math.abs(n) < 10 ? 2 : Math.abs(n) < 100 ? 1 : 0 }).format(n);

/** "1,500 – 2,100 EUR/month (central 1,800)" or "1,800 EUR/month". Always shows the unit; ranges stay ranges. */
export function formatValue(dp: Pick<DataPoint, 'value' | 'range' | 'unit'>): string {
  if (dp.range) return `${nf(dp.range.low)} – ${nf(dp.range.high)} ${dp.unit}${dp.range.central === undefined ? '' : ` (central ${nf(dp.range.central)})`}`;
  return `${nf(dp.value as number)} ${dp.unit}`;
}

const LEVEL_LABEL: Record<string, string> = { country: 'country', region: 'county/region', city: 'city', town: 'town', zone: 'district/zone' };

/** Null when the figure is for the selected place itself; otherwise e.g. "County Cork figure (county/region)". */
export function broaderLevelNote(dpPlaceId: string, selectedId: string, places: Place[]): string | null {
  if (dpPlaceId === selectedId) return null;
  const p = places.find((x) => x.id === dpPlaceId);
  return p ? `${p.name} figure (${LEVEL_LABEL[p.level]} level)` : `${dpPlaceId} figure`;
}
