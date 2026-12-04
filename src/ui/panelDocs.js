// Technical documentation tab: renders DOC_SECTIONS (Korean) with a section navigator.
import { h } from './dom.js';
import { DOC_SECTIONS } from '../docs/content.js';
import microduckImg from '../img/microduck.png';

const IMAGES = { microduck: microduckImg }; // <img data-img="key"> in the doc html

export function buildDocsPanel(app) {
  const body = h('div', { class: 'doc' });
  const nav = h('div', { class: 'docnav' });
  const buttons = {};
  function show(id) {
    const s = DOC_SECTIONS.find(x => x.id === id) || DOC_SECTIONS[0];
    body.innerHTML = `<h2>${s.title}</h2>` + s.html;
    body.querySelectorAll('img[data-img]').forEach(img => { img.src = IMAGES[img.dataset.img] || ''; });
    for (const [k, b] of Object.entries(buttons)) b.classList.toggle('active', k === s.id);
    // in-doc links of the form <a data-tab="joints"> jump to a simulator tab
    body.querySelectorAll('a[data-tab]').forEach(a => a.addEventListener('click', (ev) => { ev.preventDefault(); app.activateTab?.(a.dataset.tab); }));
    body.querySelectorAll('a[data-doc]').forEach(a => a.addEventListener('click', (ev) => { ev.preventDefault(); show(a.dataset.doc); }));
    body.querySelectorAll('a[href^="http"]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
    el.scrollTop = 0; body.scrollIntoView?.({ block: 'nearest' }); // nearest: inside a lesson page, do not scroll the whole page
  }
  for (const s of DOC_SECTIONS) { const b = h('button', { onclick: () => show(s.id) }, s.title); buttons[s.id] = b; nav.append(b); }
  const el = h('div', {}, nav, body);
  show(DOC_SECTIONS[0].id);
  app.showDoc = show;
  return { el };
}
