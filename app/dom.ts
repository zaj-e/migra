// All text goes through textContent / createTextNode: data files can never inject markup.
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: { class?: string; text?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  for (const k of kids) el.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return el;
}

export type Row = [string, string];

/** A clickable number that expands to a definition list (source, period, notes, conflicts...). */
export function numButton(text: string, rows: () => Row[]): HTMLElement {
  const wrap = h('span', { class: 'numwrap' });
  const btn = h('button', { class: 'num', text });
  btn.type = 'button'; btn.setAttribute('aria-expanded', 'false');
  const detail = h('dl', { class: 'detail' });
  detail.hidden = true;
  btn.addEventListener('click', () => {
    if (!detail.childElementCount) for (const [k, v] of rows()) detail.append(h('dt', { text: k }), h('dd', { text: v }));
    detail.hidden = !detail.hidden;
    btn.setAttribute('aria-expanded', String(!detail.hidden));
  });
  wrap.append(btn, detail);
  return wrap;
}
