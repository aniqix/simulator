// The experiment list, the sheet it slides in on, and the bar over a locked reference board.
import { el, $ } from './site.js';
import { icon } from './icons.js';

const DONE_KEY = 'bn-done';
export function doneSet() { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch { return new Set(); } }
export function markDone(id) { const s = doneSet(); s.add(id); localStorage.setItem(DONE_KEY, JSON.stringify([...s])); }

/**
 * items: [{ id, title, group, sub }]
 */
export function renderSide({ host, items, activeId, onPick, filter = '' }) {
  host.replaceChildren();
  const f = filter.toLowerCase().trim();
  const done = doneSet();
  const groups = [...new Set(items.map(i => i.group))];
  for (const g of groups) {
    const list = items.filter(i => i.group === g && (!f || (i.title + ' ' + (i.sub || '') + ' ' + g).toLowerCase().includes(f)));
    if (!list.length) continue;
    const open = !!f || list.some(i => i.id === activeId) || g === groups[0];
    const d = el('details', { class: 'side-group', open });
    d.append(el('summary', {}, g, el('span', { class: 'count' }, String(list.length))));
    const ul = el('ul');
    for (const i of list) {
      ul.append(el('li', {}, el('button', {
        class: 'side-item' + (i.id === activeId ? ' is-active' : ''),
        onclick: () => onPick(i),
      }, el('span', { class: 't' }, i.title, done.has(i.id) ? el('span', { class: 'done', title: 'Checked and working' }, '✓') : null),
      i.sub ? el('span', { class: 's' }, i.sub) : null)));
    }
    d.append(ul);
    host.append(d);
  }
  if (!host.children.length) host.append(el('p', { class: 'empty' }, 'Nothing matches that search.'));
}

export function bindSheet() {
  const side = $('#side');
  $('#sideClose').innerHTML = icon('close');
  $('#freeBtn')?.prepend(el('span', { html: icon('board') }));
  $('#examBtn')?.prepend(el('span', { html: icon('timer') }));
  $('#sideBtn').addEventListener('click', () => side.showModal());
  $('#sideClose').addEventListener('click', () => side.close());
  side.addEventListener('click', (e) => { if (e.target === side) side.close(); });
  return side;
}

/** Says that the board is locked and offers to open it for editing. */
export function lockBar(host, onUnlock) {
  host.closest('.pane').prepend(el('div', { class: 'lock-bar' }, el('span', { class: 'lock-bar__icon', html: icon('lock') }), el('strong', {}, 'Locked circuit'),
    el('span', { class: 'lock-bar__hint' }, 'Unlock it to change or add parts on your Practice board'),
    el('button', { class: 'btn btn--sm btn--primary', type: 'button', onclick: onUnlock }, 'Unlock and edit')));
}
