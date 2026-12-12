import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkData, checkPrivacy, checkAppSafety } from './lib.mjs';

const realRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TODAY = '2026-12-12';
let root;

const source = { publisher: 'Test Office', title: 'Test table', url: 'https://example.gov/table', kind: 'official', reuse_terms: 'Open licence (test)' };
const dp = (over = {}) => ({
  id: 'rent-1', criterion: 'housing', metric: 'rent-1bed', place: { id: 'ie-cork-city', level: 'city' },
  range: { low: 1500, central: 1800, high: 2100 }, unit: 'EUR/month', currency: 'EUR', period: '2026-Q3',
  source, retrieved_on: '2026-12-01', notes: 'Test fixture.', ...over,
});
const rule = (over = {}) => ({
  id: 'r1', criterion: 'money', kind: 'tax_band', series: 'ie-income-tax', place: 'ie', applies_to: ['ie-resident-employee'],
  effective_from: '2026-01-01', effective_to: '2026-12-31', parameters: { rate: 0.2 }, source: { ...source, kind: 'rule' },
  retrieved_on: '2026-12-01', notes: 'Test fixture.', ...over,
});
const write = (rel, obj) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-'));
  fs.cpSync(path.join(realRoot, 'data'), path.join(root, 'data'), { recursive: true });
  for (const d of ['points', 'rules']) { fs.rmSync(path.join(root, 'data', d), { recursive: true, force: true }); fs.mkdirSync(path.join(root, 'data', d)); }
  write('data/metrics.json', { metrics: [{ id: 'rent-1bed', criterion: 'housing', label: 'Rent, 1-bed', unit: 'EUR/month', currency_required: true, freshness_months: 3, plausible: { min: 200, max: 6000 } }] });
});

const errs = () => checkData(root, { today: TODAY }).errors;

describe('data checks', () => {
  it('passes a valid data point and valid rule', () => {
    write('data/points/t.json', { datapoints: [dp()] });
    write('data/rules/t.json', { rules: [rule()] });
    expect(errs()).toEqual([]);
  });
  it('real repository data passes', () => {
    expect(checkData(realRoot).errors).toEqual([]);
  });
  it('fails on missing source', () => {
    const d = dp(); delete d.source;
    write('data/points/t.json', { datapoints: [d] });
    expect(errs().join('\n')).toMatch(/schema/);
  });
  it('fails when source lacks reuse terms', () => {
    write('data/points/t.json', { datapoints: [dp({ source: { ...source, reuse_terms: undefined } })] });
    expect(errs().join('\n')).toMatch(/reuse_terms/);
  });
  it('fails on both value and range, or neither', () => {
    write('data/points/t.json', { datapoints: [dp({ value: 5 })] });
    expect(errs().length).toBeGreaterThan(0);
  });
  it('fails on implausible and mis-ordered ranges', () => {
    write('data/points/t.json', { datapoints: [dp({ range: { low: 9000, central: 100, high: 50 } })] });
    const e = errs().join('\n');
    expect(e).toMatch(/low <= central <= high/);
    expect(e).toMatch(/outside plausible/);
  });
  it('accepts a range without central (published low-high only) and a valid period_end', () => {
    write('data/points/t.json', { datapoints: [dp({ range: { low: 1500, high: 2100 }, period_end: '2026-09-30' })] });
    expect(errs()).toEqual([]);
  });
  it('fails when period_end is after retrieved_on or not a real date', () => {
    write('data/points/t.json', { datapoints: [dp({ id: 'a', period_end: '2026-12-31' }), dp({ id: 'b', period_end: '2026-02-30' })] });
    const e = errs().join('\n');
    expect(e).toMatch(/period_end is after retrieved_on/);
    expect(e).toMatch(/period_end is not a real date/);
  });
  it('fails on implausible conflict values', () => {
    write('data/points/t.json', { datapoints: [dp({ conflicts: [{ value: 999999, source, note: 'other source' }] })] });
    expect(errs().join('\n')).toMatch(/conflict value/);
  });
  it('fails on unknown place, wrong level, unknown metric, unit mismatch', () => {
    write('data/points/t.json', { datapoints: [
      dp({ id: 'a', place: { id: 'ie-nowhere', level: 'town' } }),
      dp({ id: 'b', place: { id: 'ie-kinsale', level: 'city' } }),
      dp({ id: 'c', metric: 'nope' }),
      dp({ id: 'd', unit: 'USD/month' }),
    ] });
    const e = errs().join('\n');
    expect(e).toMatch(/unknown place ie-nowhere/);
    expect(e).toMatch(/place level city but ie-kinsale is a town/);
    expect(e).toMatch(/unknown metric nope/);
    expect(e).toMatch(/unit "USD\/month" differs/);
  });
  it('fails on future retrieval date and duplicate ids', () => {
    write('data/points/t.json', { datapoints: [dp({ retrieved_on: '2027-01-01' }), dp()] });
    write('data/points/u.json', { datapoints: [dp()] });
    const e = errs().join('\n');
    expect(e).toMatch(/in the future/);
    expect(e).toMatch(/duplicate id/);
  });
  it('fails on impossible calendar dates', () => {
    write('data/points/t.json', { datapoints: [dp({ retrieved_on: '2026-02-30' })] });
    expect(errs().join('\n')).toMatch(/not a real date/);
  });
  it('fails when an official source is on a commercial host', () => {
    write('data/points/t.json', { datapoints: [dp({ source: { ...source, url: 'https://stats.example.com/x' } })] });
    expect(errs().join('\n')).toMatch(/looks commercial/);
  });
  it('fails on broken geography', () => {
    const places = JSON.parse(fs.readFileSync(path.join(root, 'data/places.json'), 'utf8'));
    places.places.push({ id: 'ie-ghost', name: 'Ghost', level: 'town', country: 'IE', parent: 'ie-missing', selectable: false });
    places.places.push({ id: 'ie-cross', name: 'Cross', level: 'town', country: 'IE', parent: 'pe-lima-metro', selectable: false });
    write('data/places.json', places);
    const e = errs().join('\n');
    expect(e).toMatch(/parent ie-missing does not exist/);
    expect(e).toMatch(/parent is in another country/);
  });
  it('fails on rules with overlapping effective dates for the same person type', () => {
    write('data/rules/t.json', { rules: [
      rule({ id: 'r1', effective_from: '2026-01-01', effective_to: '2026-12-31' }),
      rule({ id: 'r2', effective_from: '2026-06-01', effective_to: null }),
    ] });
    expect(errs().join('\n')).toMatch(/overlap/);
  });
  it('allows adjacent rules and overlaps across different person types', () => {
    write('data/rules/t.json', { rules: [
      rule({ id: 'r1', effective_from: '2026-01-01', effective_to: '2026-12-31' }),
      rule({ id: 'r2', effective_from: '2027-01-01', effective_to: null }),
      rule({ id: 'r3', applies_to: ['ie-non-resident'], effective_from: '2026-06-01', effective_to: null }),
    ] });
    expect(errs()).toEqual([]);
  });
  it('fails on unknown person type and end before start', () => {
    write('data/rules/t.json', { rules: [rule({ applies_to: ['martian'], effective_from: '2026-05-01', effective_to: '2026-01-01' })] });
    const e = errs().join('\n');
    expect(e).toMatch(/unknown person type martian/);
    expect(e).toMatch(/effective_to before effective_from/);
  });
});

describe('privacy guard', () => {
  it('fails on exports, files outside the layout, odd data files and secrets', () => {
    write('leak.js', 'const t = "ghp_' + 'a'.repeat(36) + '";');
    const files = ['me.placecompare.json', 'data/points/ok.json', 'data/notes.txt', 'stray.json', 'docs/x.md', 'app/main.ts'];
    write('app/main.ts', 'const k = "ghp_' + 'a'.repeat(36) + '";');
    const e = checkPrivacy(root, files).errors.join('\n');
    expect(e).toMatch(/me\.placecompare\.json: personal export/);
    expect(e).toMatch(/data\/notes\.txt: file under data\//);
    expect(e).toMatch(/stray\.json: unexpected file at repository root/);
    expect(e).toMatch(/docs\/x\.md: outside the expected repository layout/);
    expect(e).toMatch(/app\/main\.ts: looks like it contains a GitHub token/);
    expect(e).not.toMatch(/data\/points\/ok\.json/);
  });
  it('real repository passes', () => {
    expect(checkPrivacy(realRoot).errors).toEqual([]);
  });
});

describe('app safety', () => {
  it('flags missing CSP, third-party loads, innerHTML and unprefixed storage keys', () => {
    write('app/index.html', '<html><head><script src="https://cdn.example.org/x.js"></script></head></html>');
    write('app/main.ts', 'el.innerHTML = x; localStorage.setItem("salary", "1");');
    const e = checkAppSafety(root).errors.join('\n');
    expect(e).toMatch(/missing Content-Security-Policy/);
    expect(e).toMatch(/third-party origin/);
    expect(e).toMatch(/textContent/);
    expect(e).toMatch(/placecompare: prefix/);
  });
  it('real app passes', () => {
    expect(checkAppSafety(realRoot).errors).toEqual([]);
  });
});
