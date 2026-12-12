export type Level = 'country' | 'region' | 'city' | 'town' | 'zone';
export type SourceKind = 'official' | 'market' | 'rule' | 'secondary';

export interface Source {
  publisher: string;
  title: string;
  url: string;
  kind: SourceKind;
  reuse_terms: string;
}
export interface Range { low: number; central?: number; high: number }
export interface Conflict { value?: number; range?: Range; source: Source; retrieved_on?: string; note: string }

export interface Place {
  id: string; name: string; level: Level; country: 'IE' | 'PE'; parent: string | null; selectable: boolean; notes?: string;
}
export interface Criterion { id: string; label: string; phase: 1 | 2 | 3; implemented: boolean; description?: string }
export interface Metric {
  id: string; criterion: string; label: string; unit: string; currency_required: boolean;
  freshness_months: number; plausible: { min: number; max: number };
}
export interface DataPoint {
  id: string; criterion: string; metric: string; place: { id: string; level: Level };
  value?: number; range?: Range; unit: string; currency?: string; period: string; period_end?: string;
  source: Source; retrieved_on: string; notes: string; conflicts?: Conflict[]; verification?: 'verified' | 'unverified';
}
export interface Rule {
  id: string; criterion: string; kind: string; series: string; place: string; applies_to: string[];
  effective_from: string; effective_to: string | null; freshness_months?: number;
  parameters: Record<string, unknown>; source: Source; retrieved_on: string; notes: string; conflicts?: Conflict[]; verification?: 'verified' | 'unverified';
}

/** Result of any calculation that may lack a rule: never a guess. */
export type Result<T> = { ok: true; value: T } | { ok: false; unknown: true; reason: string };
