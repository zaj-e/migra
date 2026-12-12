import { places } from './data';
import { h, type Row } from './dom';
import { formatValue } from './format';
import { pointRows } from './money-panel';
import { badges, pick, tableRow, type Ctx } from './ui';

const ROWS: [string, string][] = [
  ['Mean temperature (annual mean; coldest to warmest month)', 'temp-mean'],
  ['Mean daily maximum, whole year', 'temp-daily-max-annual'],
  ['Mean daily minimum, whole year', 'temp-daily-min-annual'],
  ['Days with air frost per year', 'frost-days-annual'],
  ['Rainfall per year', 'rain-total-annual'],
  ['Rain days per year (at least 0.2 mm)', 'rain-days-02mm-annual'],
  ['Days with at least 5 mm of rain', 'rain-days-5mm-annual'],
  ['Sunshine, hours per day (mean, whole year)', 'sunshine-hours-per-day-annual'],
];

export function mountClimate(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  host.append(
    h('p', { class: 'muted', text: 'Official 1991–2020 climate normals: averages over 30 years, not forecasts and not this year\'s weather. Each figure comes from one weather station and says which. Where a station does not publish a measure, the panel says so instead of filling it in.' }),
    h('div', { class: 'cols' }, column(ctx, 'Lima', ctx.state.selection.lima), column(ctx, 'Ireland', ctx.state.selection.ireland)),
  );
}

function column(ctx: Ctx, label: string, sel: string): HTMLElement {
  const col = h('div', {}, h('h3', { text: `${label}: ${places.find((p) => p.id === sel)!.name}` }));
  const t = h('table', { class: 'res' });
  let station = '';
  for (const [name, metric] of ROWS) {
    const d = pick(metric, sel);
    if (d) {
      station = d.notes.split('.')[0];
      t.append(tableRow(name, formatValue(d), () => pointRows(d), badges(d, sel, ctx.today)));
    } else {
      const why = label === 'Lima'
        ? 'The only Lima-area station in the WMO normals archive (Ñaña, eastern Lima, 543 m) does not publish this measure. SENAMHI\'s own site could not be reached from the tool, so no other station was read.'
        : 'No sourced figure at this place or a broader level.';
      t.append(tableRow(name, 'No sourced figure', (): Row[] => [['Why', why]]));
    }
  }
  col.append(t);
  if (station) col.append(h('p', { class: 'muted', text: `Station: ${station}.` }));
  if (label === 'Ireland') col.append(h('p', { class: 'muted', text: 'Kinsale has no weather station with 1991–2020 normals, so it shows the County Cork figure from Cork Airport; Cork city shows the same station; Dublin shows Dublin Airport (County Dublin). The station is not in the town or the city centre.' }));
  else col.append(h('p', { class: 'muted', text: 'The Lima figures come from a foothill station inland from the coast, not from a coastal district: treat them as indicative only. Humidity, cloud cover and fog (the coastal "garúa") are not in the sources recorded.' }));
  return col;
}
