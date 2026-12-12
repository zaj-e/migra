import { describe, it, expect } from 'vitest';
import { broaderLevelNote, formatValue } from './format';
import placesDoc from '../data/places.json';
import type { Place } from '../engine/types';

const places = placesDoc.places as Place[];
describe('format', () => {
  it('shows ranges with unit and central value', () => {
    expect(formatValue({ range: { low: 1500, central: 1800, high: 2100 }, unit: 'EUR/month' })).toBe('1,500 – 2,100 EUR/month (central 1,800)');
    expect(formatValue({ value: 0.25, unit: 'ratio' })).toBe('0.25 ratio');
  });
  it('keeps the decimals of published figures instead of rounding them away', () => {
    expect(formatValue({ value: 25.4, unit: '%' })).toBe('25.4 %');
    expect(formatValue({ value: 14.91, unit: '°C' })).toBe('14.9 °C');
    expect(formatValue({ value: 1239, unit: 'mm/year' })).toBe('1,239 mm/year');
    expect(formatValue({ range: { low: 5.7, central: 10, high: 15.2 }, unit: '°C' })).toBe('5.7 – 15.2 °C (central 10)');
  });
  it('says when a figure is from a broader level', () => {
    expect(broaderLevelNote('ie-kinsale', 'ie-kinsale', places)).toBeNull();
    expect(broaderLevelNote('ie-cork', 'ie-kinsale', places)).toBe('County Cork figure (county/region level)');
  });
});
