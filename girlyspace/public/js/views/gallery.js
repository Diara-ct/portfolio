// Galerie façon Pinterest : rubriques, épingles en colonnes équilibrées, visionneuse plein écran,
// enregistrement dans un moodboard et sur le téléphone.
import { html, mount, icon, toast, modal, busy, $$, IN_IOS_APP } from '../ui.js';
import { get, post } from '../api.js';
import { store } from '../app.js';

const cols = w => (w >= 1200 ? 5 : w >= 900 ? 4 : w >= 600 ? 3 : 2);

/** Répartit les épingles dans la colonne la moins haute (ordre de lecture conservé, comme Pinterest). */
function pins(items, n, label) {
  const c = Array.from({ length: n }, () => ({ h: 0, list: [] }));
  items.forEach(it => { const col = c.reduce((a, b) => (b.h < a.h ? b : a)); col.list.push(it); col.h += (it.ratio || 1.3) + 0.08; });
  return html`<div class="pgrid" style="--n:${n}">${c.map(col => html`<div class="pcol">${col.list.map(it => html`
    <figure class="gpin" data-id="${it.id}" tabindex="0" role="button" aria-label="Ouvrir la photo">
      <div class="gimg" style="aspect-ratio:1/${it.ratio || 1.3}"><img src="${it.image}" alt="${label(it)}" loading="lazy" decoding="async" draggable="false"></div>
      <div class="gtools">
        <button class="gsave" data-save="${it.id}">Enregistrer</button>
        <button class="gdl" data-dl="${it.id}" aria-label="Enregistrer sur mon téléphone">${icon('download')}</button>
      </div>
    </figure>`)}</div>`)}</div>`;
}

/**
 * @param host  élément conteneur
 * @param opts  { items, groups: [{ key, label }], groupOf(item), kind: 'inspo'|'beauty', current, onGroup(key) }
 */
export function gallery(host, opts) {
  const { items, groups, groupOf, kind } = opts;
  let current = opts.current || '';
  const labelOf = it => groups.find(g => g.key === groupOf(it))?.label || '';
  const byGroup = groups.map(g => ({ ...g, list: items.filter(i => groupOf(i) === g.key) })).filter(g => g.list.length);
  let width = 0;

  const draw = () => {
    width = host.clientWidth || window.innerWidth;
    const n = cols(width);
    const list = current ? items.filter(i => groupOf(i) === current) : items;
    mount(host, html`
      <nav class="gchips" aria-label="Rubriques"><button class="${!current ? 'on' : ''}" data-g="">Tout <i>${items.length}</i></button>${byGroup.map(g => html`<button class="${current === g.key ? 'on' : ''}" data-g="${g.key}">${g.label} <i>${g.list.length}</i></button>`)}</nav>
      ${current || byGroup.length < 2
        ? html`<section class="gsec">${pins(list, n, labelOf)}</section>`
        : byGroup.map(g => html`<section class="gsec">
            <header class="ghead"><div><span class="eyebrow">${g.list.length} idée${g.list.length > 1 ? 's' : ''}</span><h2>${g.label}</h2></div><button class="btn ghost sm" data-g="${g.key}">Tout voir ${icon('next')}</button></header>
            ${pins(g.list.slice(0, n * 3), n, labelOf)}</section>`)}`);
  };
  draw();

  host.addEventListener('click', e => {
    const g = e.target.closest('[data-g]');
    if (g) { current = g.dataset.g; opts.onGroup?.(current); draw(); host.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const s = e.target.closest('[data-save]');
    if (s) { e.stopPropagation(); saveToBoard(kind, find(s.dataset.save)); return; }
    const d = e.target.closest('[data-dl]');
    if (d) { e.stopPropagation(); busy(d, () => saveToPhone(find(d.dataset.dl), kind)); return; }
    const p = e.target.closest('.gpin');
    if (p) open(p);
  });
  host.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList?.contains('gpin')) open(e.target); });
  const find = id => items.find(i => String(i.id) === String(id));
  const open = p => {
    const shown = current ? items.filter(i => groupOf(i) === current) : items;
    lightbox(shown, shown.findIndex(i => String(i.id) === p.dataset.id), { kind, labelOf, related: it => items.filter(i => groupOf(i) === groupOf(it) && i.id !== it.id) });
  };
  const ro = new ResizeObserver(() => { const w = host.clientWidth; if (w && cols(w) !== cols(width)) draw(); });
  ro.observe(host);
}

/** Visionneuse plein écran : glisser / flèches, actions, « Plus d'idées comme ça ». */
function lightbox(list, index, { kind, labelOf, related }) {
  let i = Math.max(0, index);
  const el = document.createElement('div');
  el.className = 'glb';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  document.body.appendChild(el);
  document.body.classList.add('noscroll');
  const close = () => { el.classList.add('out'); document.removeEventListener('keydown', key); document.body.classList.remove('noscroll'); setTimeout(() => el.remove(), 220); };
  const go = d => { i = (i + d + list.length) % list.length; draw(d); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);

  const draw = dir => {
    const it = list[i];
    const more = related(it).slice(0, 12);
    mount(el, html`
      <div class="glb-bg" style="background-image:url('${it.image}')"></div>
      <header class="glb-top"><button class="glb-x" data-x aria-label="Fermer">${icon('x')}</button><span>${labelOf(it)}</span><span class="tiny">${i + 1} / ${list.length}</span></header>
      <div class="glb-scroll">
        <div class="glb-stage ${dir > 0 ? 'from-r' : dir < 0 ? 'from-l' : ''}">
          <button class="glb-nav prev" data-nav="-1" aria-label="Précédente">${icon('back')}</button>
          <img src="${it.image}" alt="${labelOf(it)}" draggable="false">
          <button class="glb-nav next" data-nav="1" aria-label="Suivante">${icon('next')}</button>
        </div>
        <div class="glb-actions">
          <button class="btn" data-save>${icon('heart')} Enregistrer dans un moodboard</button>
          <button class="btn ghost" data-dl>${icon('download')} Sur mon téléphone</button>
        </div>
        ${more.length ? html`<h3 class="glb-more">Plus d'idées comme ça</h3><div class="glb-rel">${more.map(r => html`<button data-rel="${r.id}" style="aspect-ratio:1/${r.ratio || 1.3}"><img src="${r.image}" alt="" loading="lazy"></button>`)}</div>` : ''}
      </div>`);
    const img = $$('.glb-stage img', el)[0];
    let x0 = null;
    img.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    img.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); });
  };
  el.addEventListener('click', e => {
    if (e.target.closest('[data-x]')) return close();
    const n = e.target.closest('[data-nav]');
    if (n) return go(Number(n.dataset.nav));
    if (e.target.closest('[data-save]')) return saveToBoard(kind, list[i]);
    const d = e.target.closest('[data-dl]');
    if (d) return busy(d, () => saveToPhone(list[i], kind));
    const r = e.target.closest('[data-rel]');
    if (r) {
      const at = list.findIndex(x => String(x.id) === r.dataset.rel);
      if (at >= 0) { i = at; draw(1); el.querySelector('.glb-scroll').scrollTo({ top: 0, behavior: 'smooth' }); }
    }
  });
  draw(0);
}

/** Ajout à un moodboard (avec création express). */
export async function saveToBoard(kind, item) {
  if (!item) return;
  if (!store.me) { toast('Connecte-toi pour enregistrer dans tes moodboards.'); location.hash = `#/connexion?retour=${encodeURIComponent(location.hash)}`; return; }
  const { boards } = await get('/moodboards');
  const add = async id => {
    await post(`/moodboards/${id}/${kind}`, kind === 'beauty' ? { beautyId: item.id } : { inspoId: item.id });
    toast('Enregistrée dans ton moodboard ✦', 'ok');
  };
  modal('Enregistrer dans…', html`<div class="gboard">
    <div class="gb-prev"><img src="${item.image}" alt=""></div>
    <div class="stack">${boards.map(b => html`<button class="opt" data-b="${b.id}">${b.cover ? html`<img class="gb-cov" src="${b.cover}" alt="">` : html`<span class="gb-cov">${icon('image')}</span>`}<span>${b.title}<small>${b.count} image${b.count > 1 ? 's' : ''} · ${b.visibility === 'public' ? 'Public' : 'Privé'}</small></span></button>`)}
      <form class="gb-new" id="gbn"><input class="input" name="title" required maxlength="80" placeholder="${boards.length ? 'Nouveau moodboard…' : 'Nom de ton premier moodboard'}"><button class="btn sm">${icon('plus')} Créer</button></form>
      <p class="tiny muted">Les nouveaux moodboards sont privés : visibles par toi seule.</p>
      <div class="form-error" hidden></div></div></div>`, {
    onMount(el, close) {
      $$('[data-b]', el).forEach(b => b.onclick = () => busy(b, async () => { await add(b.dataset.b); close(); }, { errorEl: el.querySelector('.form-error') }));
      el.querySelector('#gbn').onsubmit = e => {
        e.preventDefault();
        busy(e.submitter, async () => { const r = await post('/moodboards', { title: e.target.title.value, visibility: 'private' }); await add(r.board.id); close(); }, { errorEl: el.querySelector('.form-error') });
      };
    },
  });
}

/** Enregistrement sur l'appareil : feuille de partage (iPhone → « Enregistrer l'image ») ou téléchargement. */
export async function saveToPhone(item, kind = 'photo') {
  const res = await fetch(item.image, { mode: 'cors' });
  if (!res.ok) throw new Error('Téléchargement impossible.');
  const blob = await res.blob();
  const name = `girlyspace-${kind}-${item.id}.jpg`;
  const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'GirlySpace' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(IN_IOS_APP ? 'Image prête : choisis « Enregistrer l\'image ».' : 'Image enregistrée ✦', 'ok');
}
