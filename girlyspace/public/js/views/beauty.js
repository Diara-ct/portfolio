import { html, mount, icon, state } from '../ui.js';
import { get } from '../api.js';
import { pageHead } from '../app.js';

const INTRO = {
  spots: 'Les adresses beauté sélectionnées par GirlySpace.',
  onglerie: 'French, carré, arrondie, amande, pointue : des idées pour ta prochaine pose.',
  coiffures: 'Tresses africaines et tissages pour t\'inspirer.',
};
const ICON = { spots: 'pin', onglerie: 'star', coiffures: 'heart' };

export async function home(view) {
  const { sections, items } = await get('/beauty');
  mount(view, html`<div class="wrap">
    ${pageHead('Beauty', { eyebrow: 'Beauté', sub: 'Une sélection éditoriale, réalisée et mise à jour par GirlySpace.' })}
    <div class="grid g3">${Object.entries(sections).map(([k, s]) => {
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
  let cat = q.categorie && s.categories?.[q.categorie] ? q.categorie : '';
  const draw = () => {
    const list = items.filter(i => i.section === key && (!cat || i.category === cat));
    mount(view, html`<div class="wrap">
      ${pageHead(s.label, { eyebrow: 'Beauty', back: '#/beauty', sub: INTRO[key] })}
      ${s.categories ? html`<div class="chips" id="cats"><button class="chip ${!cat ? 'on' : ''}" data-c="">Tout</button>${Object.entries(s.categories).map(([k, l]) => html`<button class="chip ${cat === k ? 'on' : ''}" data-c="${k}">${l}</button>`)}</div>` : ''}
      <div class="section">${list.length ? html`<div class="masonry">${list.map(i => html`<article class="pin">
          ${i.image ? html`<img src="${i.image}" alt="${i.title}" loading="lazy">` : ''}
          <div class="cap"><b>${i.title}</b>${s.categories ? html`<span class="tag neutral" style="margin:4px 0">${s.categories[i.category] || ''}</span>` : ''}
            ${i.description ? html`<p class="small" style="margin:6px 0 0">${i.description}</p>` : ''}
            ${i.location ? html`<p class="small muted" style="margin:6px 0 0">${icon('pin', 'style="width:13px;height:13px;vertical-align:-2px"')} ${i.location}</p>` : ''}
            ${i.link ? html`<a class="small" href="${i.link}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px">Voir le lien ↗</a>` : ''}
            ${i.credit ? html`<p class="tiny muted" style="margin:6px 0 0">© ${i.credit}</p>` : ''}</div></article>`)}</div>`
        : state('empty', { title: 'Bientôt disponible', text: 'Les publications de cette rubrique arrivent très vite.' })}</div>
    </div>`);
    view.querySelector('#cats')?.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; cat = b.dataset.c; window.history.replaceState(null, '', `#/beauty/${key}${cat ? '?categorie=' + cat : ''}`); draw(); });
  };
  draw();
}
