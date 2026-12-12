import { places } from './data';
import { h, type Row } from './dom';
import { formatValue } from './format';
import { pointRows } from './money-panel';
import { badges, pick, tableRow, type Ctx } from './ui';

const GROUPS: { title: string; note: string; rows: [string, string][] }[] = [
  { title: 'Homicide (the most comparable indicator)', note: 'Same source, same definition and the same five years for both countries (World Bank, from UNODC). National figures: they say nothing about Lima versus Cork or Dublin.', rows: [['Intentional homicides per 100,000 people', 'homicide-rate']] },
  { title: 'Victim of crime in the last 12 months (surveys: NOT directly comparable)', note: 'Each country runs its own survey with different questions, age groups, areas and methods. Use each number to judge change and context within its own country, not to rank the two.', rows: [['People who were a victim of crime', 'victimisation-any-crime-pct']] },
  { title: 'Feelings of safety (surveys: NOT comparable)', note: 'These are opinions, and the two questions are different.', rows: [['Feel very or fairly safe walking locally (Ireland)', 'feel-safe-walking-local-pct'], ['Perceive insecurity walking alone at night in the neighbourhood (Peru)', 'perceive-insecurity-night-pct']] },
];

export function mountSafety(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  host.append(h('p', { class: 'muted', text: 'Official statistics only, with their limits stated on each number. There is no ranking and no score: crime is measured differently in each country, so only the homicide row is like for like.' }));
  for (const g of GROUPS) {
    const sec = h('div', { class: 'fx' }, h('h3', { text: g.title }), h('p', { class: 'muted', text: g.note }));
    const cols = h('div', { class: 'cols' });
    for (const [label, sel] of [['Lima', ctx.state.selection.lima], ['Ireland', ctx.state.selection.ireland]] as const) {
      const col = h('div', {}, h('h3', { text: `${label}: ${places.find((p) => p.id === sel)!.name}` }));
      const t = h('table', { class: 'res' });
      for (const [name, metric] of g.rows) {
        const d = pick(metric, sel);
        if (d) t.append(tableRow(name, formatValue(d), () => pointRows(d), badges(d, sel, ctx.today)));
        else if (g.rows.length === 1) t.append(tableRow(name, 'No sourced figure', (): Row[] => [['Why', 'No figure at this place or a broader level.']]));
      }
      if (!t.childElementCount) t.append(tableRow('Not recorded', '–', (): Row[] => [['Why', 'This question is asked in the other country only.']]));
      col.append(t);
      cols.append(col);
    }
    sec.append(cols);
    host.append(sec);
  }
  host.append(h('p', { class: 'muted', text: 'Not recorded: city or district crime rates. CSO publishes Irish police-recorded crime by Garda region and division as counts, and INEI publishes no district-level survey figure for Lima; counts without population and without a comparable Peruvian measure would mislead, so they are left out. Safety is also about traffic, health and personal circumstances, which are not covered.' }));
}
