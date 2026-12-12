import { places } from './data';
import { h } from './dom';
import { ASPECTS, MAX_NOTE, MAX_OVERALL, RATING_LABELS, noteOf, overallKey, peopleKey, ratingOf, setNote, setRating } from './people';
import type { Ctx } from './ui';

// Everything on this panel is the user's own opinion. There are no sources, no sums, no weights, no ranking.
export function mountPeople(host: HTMLElement, ctx: Ctx): void {
  host.replaceChildren();
  const sides = [
    { label: 'Lima', id: ctx.state.selection.lima },
    { label: 'Ireland', id: ctx.state.selection.ireland },
  ];
  const name = (id: string) => places.find((p) => p.id === id)!.name;

  host.append(
    h('p', { class: 'subjective', text: 'Subjective: this is your own view, not data. There is no source, nothing here is added up, weighted or ranked, and the tool never turns it into a score or a verdict.' }),
    h('p', { class: 'muted', text: 'Ratings and notes are saved per place in this browser only, unencrypted. They are included when you export your inputs, so keep that file private; "Delete my data on this device" removes them. Choose a different place above to rate it separately.' }),
  );

  const table = h('table', { class: 'res people' });
  table.append(h('tr', {}, h('th', { text: 'Aspect' }), ...sides.map((s) => h('th', { text: `${s.label}: ${name(s.id)}` }))));
  for (const a of ASPECTS) {
    const row = h('tr', {}, h('th', {}, h('span', { text: a.label }), h('br'), h('span', { class: 'muted', text: a.hint })));
    for (const s of sides) {
      const td = h('td', {});
      const sel = h('select');
      sel.setAttribute('aria-label', `${a.label}, ${name(s.id)}: your rating`);
      const current = ratingOf(ctx.state.inputs, s.id, a.id) ?? 0;
      RATING_LABELS.forEach((t, i) => { const o = h('option', { text: t }); o.value = String(i); o.selected = i === current; sel.append(o); });
      sel.addEventListener('change', () => { setRating(ctx.state.inputs, s.id, a.id, Number(sel.value)); ctx.persist(); });
      const note = h('textarea');
      note.rows = 2; note.maxLength = MAX_NOTE; note.placeholder = 'Your note (optional)';
      note.setAttribute('aria-label', `${a.label}, ${name(s.id)}: your note`);
      note.value = noteOf(ctx.state.inputs, peopleKey(s.id, a.id, 'n'));
      note.addEventListener('input', () => { setNote(ctx.state.inputs, peopleKey(s.id, a.id, 'n'), note.value, MAX_NOTE); ctx.persist(); });
      td.append(sel, note);
      row.append(td);
    }
    table.append(row);
  }
  host.append(table);

  const cols = h('div', { class: 'cols' });
  for (const s of sides) {
    const ta = h('textarea');
    ta.rows = 5; ta.maxLength = MAX_OVERALL; ta.placeholder = 'What matters most to you here, in your own words';
    ta.setAttribute('aria-label', `${name(s.id)}: what matters most to you`);
    ta.value = noteOf(ctx.state.inputs, overallKey(s.id));
    ta.addEventListener('input', () => { setNote(ctx.state.inputs, overallKey(s.id), ta.value, MAX_OVERALL); ctx.persist(); });
    cols.append(h('label', { class: 'field' }, h('span', { text: `${s.label}: ${name(s.id)}. What matters most to me` }), ta));
  }
  host.append(cols);
}
