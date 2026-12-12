// People and society: the user's OWN ratings and notes. Subjective, never sourced data, never totalled, ranked or weighted.
import type { InputValue } from './state';

export interface Aspect { id: string; label: string; hint: string }

export const ASPECTS: Aspect[] = [
  { id: 'family-friends', label: 'Family and friends nearby', hint: 'People you can count on, and how easy it is to see them.' },
  { id: 'belonging', label: 'Sense of community and belonging', hint: 'Whether you would feel at home and connected.' },
  { id: 'language-culture', label: 'Language and culture', hint: 'Everyday language, customs, humour, food.' },
  { id: 'welcome', label: 'Feeling welcome', hint: 'How you expect to be treated as a newcomer.' },
  { id: 'social-life', label: 'Social life and activities', hint: 'Things to do, clubs, nightlife, events.' },
  { id: 'pace', label: 'Pace of life', hint: 'Commute, crowds, noise, time for yourself.' },
  { id: 'nature-leisure', label: 'Nature and leisure', hint: 'Sea, hills, parks, sport, getting outdoors.' },
  { id: 'work-culture', label: 'Work culture', hint: 'Hours, hierarchy, flexibility, colleagues.' },
];

export const RATING_LABELS = ['Not rated', '1 – very poor', '2 – poor', '3 – mixed', '4 – good', '5 – very good'];
export const MAX_NOTE = 600;
export const MAX_OVERALL = 2000;

/** Input key for one aspect of one place, e.g. people.ie-kinsale.belonging.r (rating) or .n (note). Always inside the placecompare: namespace once stored. */
export function peopleKey(placeId: string, aspectId: string, kind: 'r' | 'n'): string {
  return `people.${placeId}.${aspectId}.${kind}`;
}
export const overallKey = (placeId: string) => `people.${placeId}.overall`;

/** A stored rating if it is a whole number from 1 to 5, otherwise null (not rated). */
export function ratingOf(inputs: Record<string, InputValue>, placeId: string, aspectId: string): number | null {
  const v = inputs[peopleKey(placeId, aspectId, 'r')];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
}
export function noteOf(inputs: Record<string, InputValue>, key: string): string {
  const v = inputs[key];
  return typeof v === 'string' ? v : '';
}
/** Store or clear a rating (0 or null clears it). Returns false for anything else, so bad values never reach storage. */
export function setRating(inputs: Record<string, InputValue>, placeId: string, aspectId: string, value: number | null): boolean {
  const key = peopleKey(placeId, aspectId, 'r');
  if (value === null || value === 0) { delete inputs[key]; return true; }
  if (!Number.isInteger(value) || value < 1 || value > 5) return false;
  inputs[key] = value;
  return true;
}
/** Store or clear a note, trimmed to the length limit. Empty clears it. */
export function setNote(inputs: Record<string, InputValue>, key: string, text: string, max: number): void {
  const t = text.slice(0, max);
  if (t.trim() === '') delete inputs[key]; else inputs[key] = t;
}
