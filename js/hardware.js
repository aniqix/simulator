// Transformer and DC machines page: experiments on real machines (transformers first), one tab per section.
// Address: hardware.html#<experiment>/<section>, e.g. #transformer/oc
import { mountChrome, mountFooter, $, el } from './shared/site.js';
import { EXPERIMENTS } from './hardware/registry.js';

mountChrome('hardware');
mountFooter();

const pick = $('#hwSide'), tabs = $('#hwTabs'), view = $('#hwView');
const cache = new Map();
let current = null;

pick.append(...EXPERIMENTS.map(e => el('button', { type: 'button', 'data-exp': e.id, onclick: () => { location.hash = e.id; } }, e.title)));

async function show(hash) {
  const [eid, sid] = (hash || '').replace(/^#/, '').split('/');
  const meta = EXPERIMENTS.find(e => e.id === eid) || EXPERIMENTS[0];
  if (!cache.has(meta.id)) cache.set(meta.id, (await meta.load()).default);
  const exp = cache.get(meta.id);
  const sec = exp.sections.find(s => s.id === sid) || exp.sections[0];

  if (current !== exp.id) {
    current = exp.id;
    pick.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.exp === exp.id)));
    $('#hwTitle').textContent = exp.title;
    $('#hwAim').textContent = exp.aim;
    document.title = `${exp.title} · Simulator`;
    tabs.replaceChildren(...exp.sections.map(s => el('button', { type: 'button', role: 'tab', 'data-sec': s.id, 'aria-selected': 'false', onclick: () => { location.hash = `${exp.id}/${s.id}`; } }, s.label)));
    view.replaceChildren();
  }
  tabs.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sec === sec.id)));
  tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // each section is built once and kept, so diagram progress survives switching tabs
  let pane = view.querySelector(`[data-pane="${sec.id}"]`);
  if (!pane) {
    pane = el('section', { class: 'hw-pane', 'data-pane': sec.id, role: 'tabpanel' }, ...sec.render());
    view.append(pane);
  }
  view.querySelectorAll('.hw-pane').forEach(p => { p.hidden = p !== pane; });
}

// printing the revision sheet: show every viva answer
addEventListener('beforeprint', () => document.querySelectorAll('.hw-qa').forEach(d => { d.open = true; }));
addEventListener('hashchange', () => show(location.hash));
show(location.hash);
