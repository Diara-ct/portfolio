import { html, mount, icon, state } from '../ui.js';
import { get } from '../api.js';
import { pageHead } from '../app.js';
import { gallery } from './gallery.js';

const INTRO = {
  spots: 'Les adresses beauté sélectionnées par GirlySpace.',
  onglerie: 'Carré, amande, pointue, arrondie, french et pédicure : des idées pour ta prochaine pose.',
  coiffures: 'Tissages, ponytails, tresses africaines et coupes naturelles.',
};
const ICON = { spots: 'pin', onglerie: 'star', coiffures: 'heart' };

export async function home(view) {
  const { sections, items } = await get('/beauty');
  mount(view, html`<div class="wrap">
    ${pageHead('Beauty', { eyebrow: 'Beauté', sub: 'Une sélection éditoriale, réalisée et mise à jour par GirlySpace.' })}
    <div class="grid g3">${Object.entries(sections).sort(([a], [b]) => items.filter(i => i.section === b).length - items.filter(i => i.section === a).length).map(([k, s]) => {
      const list = items.filter(i => i.section === k);
      const img = list.find(i => i.image)?.image;
      return html`<a class="card tile" href="#/beauty/${k}">
        <div class="ph" style="aspect-ratio:4/5;background:linear-gradient(160deg,#F7EBEE,#EAD3DA)">${img ? html`<img src="${img}" alt="" loading="lazy">` : html`<div style="display:grid;place-items:center;height:100%;color:var(--bordeaux-rose)">${icon(ICON[k], 'style="width:54px;height:54px;stroke-width:1.1"')}</div>`}</div>
        <div class="body"><span class="title" style="font-size:26px">${s.label}</span><span class="small muted">${INTRO[k]}</span>
          ${s.categories ? html`<div class="chips" style="margin-top:4px">${Object.values(s.categories).map(c => html`<span class="tag neutral">${c}</span>`)}</div>` : ''}
          <span class="tiny muted">${list.length ? `${list.length} publication${list.length > 1 ? 's' : ''}` : 'Bientôt disponible'}</span></div></a>`;
    })}</div>
  </div>`);
}

export async function section(view, [key], q) {
  const { sections, items } = await get('/beauty');
  const s = sections[key];
  const list = items.filter(i => i.section === key && i.image);
  const info = items.filter(i => i.section === key && !i.image);
  mount(view, html`<div class="wrap">
    ${pageHead(s.label, { eyebrow: 'Beauty', back: '#/beauty', sub: INTRO[key] })}
    <div class="section" id="gal"></div>
    ${info.length ? html`<div class="section stack">${info.map(i => html`<article class="card pad"><b>${i.title}</b>
      ${i.description ? html`<p class="small" style="margin:6px 0 0">${i.description}</p>` : ''}
      ${i.location ? html`<p class="small muted" style="margin:6px 0 0">${icon('pin', 'style="width:13px;height:13px;vertical-align:-2px"')} ${i.location}</p>` : ''}
      ${i.link ? html`<a class="small" href="${i.link}" target="_blank" rel="noopener noreferrer">Voir le lien ↗</a>` : ''}</article>`)}</div>` : ''}
  </div>`);
  const gal = view.querySelector('#gal');
  if (!list.length) { if (!info.length) mount(gal, state('empty', { title: 'Bientôt disponible', text: 'Les publications de cette rubrique arrivent très vite.' })); return; }
  const cats = s.categories || {};
  gallery(gal, {
    items: list, kind: 'beauty',
    groups: Object.entries(cats).map(([k, l]) => ({ key: k, label: l })).concat(s.categories ? [] : [{ key: '', label: s.label }]),
    groupOf: i => (s.categories ? i.category : ''),
    current: q.categorie && cats[q.categorie] ? q.categorie : '',
    onGroup: c => window.history.replaceState(null, '', `#/beauty/${key}${c ? '?categorie=' + c : ''}`),
  });
}
