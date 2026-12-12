// Validation for data files. Pure-ish: takes a repo root, returns {errors, warnings}.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Ajv2020 from 'ajv/dist/2020.js';

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const listJson = (dir) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(dir, f)) : [];

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function loadAjv(root) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
  const dir = path.join(root, 'data', 'schema');
  for (const f of listJson(dir)) ajv.addSchema(readJson(f));
  return ajv;
}

const fmtAjv = (errs) => (errs ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');

/** Schema, plausibility, geography, metric references, rule dates. */
export function checkData(root, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  const rel = (p) => path.relative(root, p);
  const err = (file, msg) => errors.push(`${rel(file)}: ${msg}`);
  const ajv = loadAjv(root);
  const data = path.join(root, 'data');

  // --- registries
  const reg = {};
  const regFiles = [
    ['places', 'places.json', 'registries.schema.json#/$defs/places'],
    ['criteria', 'criteria.json', 'registries.schema.json#/$defs/criteria'],
    ['personTypes', 'person-types.json', 'registries.schema.json#/$defs/personTypes'],
    ['metrics', 'metrics.json', 'registries.schema.json#/$defs/metrics'],
  ];
  for (const [key, file, schemaRef] of regFiles) {
    const p = path.join(data, file);
    if (!fs.existsSync(p)) { err(p, 'missing registry file'); reg[key] = null; continue; }
    const doc = readJson(p);
    const validate = ajv.getSchema(schemaRef);
    if (!validate(doc)) { err(p, 'schema: ' + fmtAjv(validate.errors)); reg[key] = null; continue; }
    reg[key] = doc;
  }

  const places = new Map((reg.places?.places ?? []).map((p) => [p.id, p]));
  const criteria = new Set((reg.criteria?.criteria ?? []).map((c) => c.id));
  const personTypes = new Set((reg.personTypes?.person_types ?? []).map((c) => c.id));
  const metrics = new Map((reg.metrics?.metrics ?? []).map((m) => [m.id, m]));

  // duplicate ids in registries
  for (const [label, list, file] of [
    ['place', reg.places?.places, 'places.json'], ['criterion', reg.criteria?.criteria, 'criteria.json'],
    ['person type', reg.personTypes?.person_types, 'person-types.json'], ['metric', reg.metrics?.metrics, 'metrics.json'],
  ]) {
    const seen = new Set();
    for (const x of list ?? []) { if (seen.has(x.id)) err(path.join(data, file), `duplicate ${label} id ${x.id}`); seen.add(x.id); }
  }

  // --- geography
  const levelRank = { country: 0, region: 1, city: 2, town: 2, zone: 3 };
  for (const p of places.values()) {
    const f = path.join(data, 'places.json');
    if (p.parent === null) { if (p.level !== 'country') err(f, `${p.id}: only a country may have no parent`); continue; }
    const parent = places.get(p.parent);
    if (!parent) { err(f, `${p.id}: parent ${p.parent} does not exist`); continue; }
    if (parent.country !== p.country) err(f, `${p.id}: parent is in another country`);
    if (levelRank[parent.level] >= levelRank[p.level]) err(f, `${p.id}: level ${p.level} must be below parent level ${parent.level}`);
    // cycle check
    let cur = p, hops = 0;
    while (cur && cur.parent && hops++ < 10) cur = places.get(cur.parent);
    if (hops >= 10) err(f, `${p.id}: parent chain too deep or cyclic`);
  }

  const checkSource = (file, where, s) => {
    const host = new URL(s.url).hostname;
    if ((s.kind === 'official' || s.kind === 'rule') && /\.(com|io|co)$/.test(host)) err(file, `${where}: kind "${s.kind}" but host ${host} looks commercial`);
  };

  // --- data points
  const ids = new Set();
  for (const f of listJson(path.join(data, 'points'))) {
    const doc = readJson(f);
    const validate = ajv.getSchema('datapoint.schema.json');
    if (!validate(doc)) { err(f, 'schema: ' + fmtAjv(validate.errors)); continue; }
    for (const d of doc.datapoints) {
      const w = `datapoint ${d.id}`;
      if (ids.has(d.id)) err(f, `${w}: duplicate id`);
      ids.add(d.id);
      if (!criteria.has(d.criterion)) err(f, `${w}: unknown criterion ${d.criterion}`);
      const pl = places.get(d.place.id);
      if (!pl) err(f, `${w}: unknown place ${d.place.id}`);
      else if (pl.level !== d.place.level) err(f, `${w}: place level ${d.place.level} but ${pl.id} is a ${pl.level}`);
      if (!validDate(d.retrieved_on)) err(f, `${w}: retrieved_on is not a real date`);
      else if (d.retrieved_on > today) err(f, `${w}: retrieved_on is in the future`);
      checkSource(f, w, d.source);
      const m = metrics.get(d.metric);
      if (!m) { err(f, `${w}: unknown metric ${d.metric} (register it in data/metrics.json)`); continue; }
      if (m.criterion !== d.criterion) err(f, `${w}: metric ${m.id} belongs to ${m.criterion}`);
      if (m.unit !== d.unit) err(f, `${w}: unit "${d.unit}" differs from metric unit "${m.unit}"`);
      if (m.currency_required && !d.currency) err(f, `${w}: currency required`);
      if (!m.currency_required && d.currency) err(f, `${w}: currency given for a non-currency metric`);
      const nums = d.range ? [d.range.low, d.range.central, d.range.high].filter((n) => n !== undefined) : [d.value];
      if (d.range && !(d.range.low <= (d.range.central ?? d.range.low) && (d.range.central ?? d.range.high) <= d.range.high)) err(f, `${w}: range must satisfy low <= central <= high`);
      if (d.period_end !== undefined) {
        if (!validDate(d.period_end)) err(f, `${w}: period_end is not a real date`);
        else if (d.period_end > d.retrieved_on) err(f, `${w}: period_end is after retrieved_on`);
      }
      for (const n of nums) if (n < m.plausible.min || n > m.plausible.max) err(f, `${w}: ${n} outside plausible [${m.plausible.min}, ${m.plausible.max}] for ${m.id}`);
      for (const c of d.conflicts ?? []) {
        const cn = c.range ? [c.range.low, c.range.central, c.range.high].filter((n) => n !== undefined) : [c.value];
        for (const n of cn) if (n < m.plausible.min || n > m.plausible.max) err(f, `${w}: conflict value ${n} outside plausible range`);
        if (c.retrieved_on && !validDate(c.retrieved_on)) err(f, `${w}: conflict retrieved_on is not a real date`);
      }
    }
  }

  // --- rules
  const rules = [];
  for (const f of listJson(path.join(data, 'rules'))) {
    const doc = readJson(f);
    const validate = ajv.getSchema('rule.schema.json');
    if (!validate(doc)) { err(f, 'schema: ' + fmtAjv(validate.errors)); continue; }
    for (const r of doc.rules) {
      const w = `rule ${r.id}`;
      if (ids.has(r.id)) err(f, `${w}: duplicate id`);
      ids.add(r.id);
      if (!criteria.has(r.criterion)) err(f, `${w}: unknown criterion ${r.criterion}`);
      if (!places.has(r.place)) err(f, `${w}: unknown place ${r.place}`);
      for (const t of r.applies_to) if (!personTypes.has(t)) err(f, `${w}: unknown person type ${t}`);
      if (!validDate(r.effective_from)) err(f, `${w}: effective_from is not a real date`);
      if (r.effective_to !== null && !validDate(r.effective_to)) err(f, `${w}: effective_to is not a real date`);
      if (r.effective_to !== null && r.effective_to < r.effective_from) err(f, `${w}: effective_to before effective_from`);
      if (!validDate(r.retrieved_on)) err(f, `${w}: retrieved_on is not a real date`);
      else if (r.retrieved_on > today) err(f, `${w}: retrieved_on is in the future`);
      checkSource(f, w, r.source);
      rules.push({ ...r, _file: f });
    }
  }
  // overlap: same series + same place + shared person type + intersecting [from, to]
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i], b = rules[j];
      if (a.series !== b.series || a.place !== b.place) continue;
      const shared = a.applies_to.filter((t) => b.applies_to.includes(t));
      if (!shared.length) continue;
      const aEnd = a.effective_to ?? '9999-12-31', bEnd = b.effective_to ?? '9999-12-31';
      if (a.effective_from <= bEnd && b.effective_from <= aEnd) {
        err(a._file, `rules ${a.id} and ${b.id} (series ${a.series}) overlap in effective dates for ${shared.join(', ')}`);
      }
    }
  }
  return { errors };
}

// ---------------------------------------------------------------- privacy guard
const ALLOWED_TOP_FILES = new Set([
  'AGENTS.md', 'README.md', 'LICENSE', '.gitignore', 'package.json', 'package-lock.json', 'tsconfig.json',
  'vite.config.ts', 'vitest.config.ts', 'requirements.txt', '.nvmrc',
]);
const ALLOWED_TOP_DIRS = ['data/', 'fetch/', 'checks/', 'engine/', 'app/', '.github/'];
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bghp_[A-Za-z0-9]{30,}\b/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}\b/, 'GitHub token'],
  [/\bsk-[A-Za-z0-9_-]{30,}\b/, 'API key (sk-...)'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, 'Slack token'],
];
const TEXT_EXT = /\.(md|json|ya?ml|ts|mjs|js|py|html|css|txt|toml)$/;

export function listRepoFiles(root) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return out.split('\n').filter(Boolean).filter((f) => fs.existsSync(path.join(root, f)));
}

/** Fails on personal-export files, files outside the expected layout, and secret-looking strings. */
export function checkPrivacy(root, files = listRepoFiles(root)) {
  const errors = [];
  for (const f of files) {
    const base = path.basename(f);
    if (/\.placecompare\.json(\..*)?$/.test(base)) errors.push(`${f}: personal export/snapshot file must never be committed`);
    const top = f.includes('/');
    if (!top && !ALLOWED_TOP_FILES.has(f)) errors.push(`${f}: unexpected file at repository root`);
    if (top && !ALLOWED_TOP_DIRS.some((d) => f.startsWith(d))) errors.push(`${f}: outside the expected repository layout`);
    if (f.startsWith('data/') && !/^data\/(schema\/[\w.-]+\.json|points\/[\w.-]+\.json|rules\/[\w.-]+\.json|(places|criteria|person-types|metrics)\.json)$/.test(f)) {
      errors.push(`${f}: file under data/ is outside the expected data layout`);
    }
    if (f.startsWith('.github/') && !/^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(f)) errors.push(`${f}: unexpected file under .github/`);
    if (TEXT_EXT.test(f) && !f.startsWith('checks/') && fs.existsSync(path.join(root, f))) {
      const text = fs.readFileSync(path.join(root, f), 'utf8');
      for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) errors.push(`${f}: looks like it contains a ${label}`);
    }
  }
  return { errors };
}

// ---------------------------------------------------------------- app safety (no third parties)
export function checkAppSafety(root) {
  const errors = [];
  const html = path.join(root, 'app', 'index.html');
  if (!fs.existsSync(html)) return { errors };
  const text = fs.readFileSync(html, 'utf8');
  if (!/http-equiv="Content-Security-Policy"/i.test(text)) errors.push('app/index.html: missing Content-Security-Policy meta tag');
  const csp = /content="([^"]*default-src[^"]*)"/i.exec(text)?.[1] ?? '';
  if (/https?:\/\/|\*|unsafe-inline|unsafe-eval/.test(csp)) errors.push('app/index.html: CSP must allow only the own origin (no hosts, *, unsafe-inline, unsafe-eval)');
  // No external URLs in any app source/markup that would load resources.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(root, 'app'))) {
    if (!/\.(html|ts|css)$/.test(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    if (/(src|href)\s*=\s*["']https?:\/\//i.test(t) || /@import\s+url\(\s*["']?https?:/i.test(t) || /url\(\s*["']?https?:/i.test(t)) {
      errors.push(`${path.relative(root, f)}: loads a resource from a third-party origin`);
    }
    if (/\binnerHTML\b|\binsertAdjacentHTML\b|\bouterHTML\b|document\.write/.test(t)) errors.push(`${path.relative(root, f)}: use textContent, never HTML injection`);
    if (/\blocalStorage\.(getItem|setItem|removeItem)\(\s*["'`](?!placecompare:)/.test(t)) errors.push(`${path.relative(root, f)}: localStorage key without the placecompare: prefix`);
  }
  return { errors };
}

export function runAll(root) {
  const all = [checkData(root), checkPrivacy(root), checkAppSafety(root)];
  return { errors: all.flatMap((r) => r.errors) };
}
