// Net pay for the current inputs, shared by the Money and Housing panels so they can never disagree.
import { rules } from './data';
import { irelandNetPay, peruNetPay, peruNetPayAcrossAfps, type NetPay, type PeruNetPay } from '../engine/money';
import type { Result } from '../engine/types';
import type { State } from './state';

export const DEFAULTS = { 'ie-gross-annual': 60000, 'pe-gross-monthly': 8000 };
export const numIn = (s: State, k: string, d = 0): number => { const v = s.inputs[k]; return typeof v === 'number' && Number.isFinite(v) ? v : d; };
export const strIn = (s: State, k: string, d: string): string => { const v = s.inputs[k]; return typeof v === 'string' ? v : d; };

export function limaNet(state: State, today: string): { low: Result<PeruNetPay>; high: Result<PeruNetPay> } {
  const base = { monthlyGross: numIn(state, 'pe-gross-monthly', DEFAULTS['pe-gross-monthly']), eps: state.inputs['pe-eps'] === true, asOf: today, rules };
  const pension = strIn(state, 'pe-pension', 'afp-any');
  if (pension === 'afp-any') {
    const r = peruNetPayAcrossAfps(base);
    return r.ok ? { low: { ok: true, value: r.value.low }, high: { ok: true, value: r.value.high } } : { low: r, high: r };
  }
  const r = peruNetPay({ ...base, pension: pension === 'onp' ? { system: 'ONP' } : { system: 'AFP', afp: pension as 'habitat' } });
  return { low: r, high: r };
}

export function irelandAsOf(state: State, today: string): string {
  return strIn(state, 'ie-rules-date', 'today') === '2027' && today < '2027-01-01' ? '2027-01-01' : today;
}
export function ireNet(state: State, today: string, grossAnnual = numIn(state, 'ie-gross-annual', DEFAULTS['ie-gross-annual'])): Result<NetPay> {
  return irelandNetPay({ grossAnnual, asOf: irelandAsOf(state, today), household: 'single', rules });
}
