import { html, mount, icon, state, toast, busy, confirmDialog, fmtMin, $$ } from '../ui.js';
import { get, post, patch, del } from '../api.js';
import { store, pageHead, errorState, requireLogin, go } from '../app.js';

const CAT = { AFRICAN: 'Africaine', ASIAN: 'Asiatique', EUROPEAN: 'Européenne', AMERICAN: 'Américaine', 'MEDITERRANEAN & MIDDLE EASTERN': 'Méditerranée et Moyen-Orient', VEGETARIAN: 'Végétarienne', DESSERTS: 'Desserts' };
let metaCache = null;
const filters = { q: '', category: '', maxTime: '', difficulty: '', diet: [], without: [], favorites: false };

async function toggleFav(btn, slug) {
  if (!store.me) { go(`/connexion?retour=${encodeURIComponent(location.hash)}`); return; }
  const on = btn.classList.contains('on');
  const r = await busy(btn, () => (on ? del(`/nourish/recipes/${slug}/favorite`) : post(`/nourish/recipes/${slug}/favorite`)));
  if (r) { btn.classList.toggle('on', r.favorite); btn.setAttribute('aria-pressed', r.favorite); toast(r.favorite ? 'Ajoutée à tes favoris.' : 'Retirée de tes favoris.'); }
}

export async function library(view) {
  const meta = metaCache ||= await get('/nourish/meta');
  mount(view, html`<div class="wrap">
    ${pageHead('Nourish', { eyebrow: 'Cuisine', sub: '76 recettes du monde entier, pensées pour 2 personnes et ajustables à ton nombre de convives.', actions: store.me ? html`<a class="btn soft sm" href="#/nourish/courses">${icon('cart')} Ma liste de courses</a>` : '' })}
    <div class="stack">
      <div class="searchbar">${icon('search')}<input class="input" id="q" type="search" placeholder="Rechercher une recette, un pays, un ingrédient…" value="${filters.q}" aria-label="Rechercher une recette"></div>
      <div class="chips" id="cats"><button class="chip ${!filters.category ? 'on' : ''}" data-c="">Toutes</button>${meta.categories.map(c => html`<button class="chip ${filters.category === c ? 'on' : ''}" data-c="${c}">${CAT[c] || c}</button>`)}</div>
      <details class="card" style="padding:12px 16px"><summary style="cursor:pointer;font-weight:500;color:var(--bordeaux)">Filtres</summary>
        <div class="grid g2" style="margin-top:12px">
          <label class="field">Temps total maximum<select class="input" id="time"><option value="">Peu importe</option>${[20, 30, 45, 60, 90].map(m => html`<option value="${m}" ${String(filters.maxTime) === String(m) ? 'selected' : ''}>${fmtMin(m)}</option>`)}</select></label>
          <label class="field">Difficulté<select class="input" id="diff"><option value="">Toutes</option>${['Facile', 'Moyenne', 'Difficile'].map(d => html`<option ${filters.difficulty === d ? 'selected' : ''}>${d}</option>`)}</select></label>
        </div>
        <p class="small" style="margin:14px 0 6px;font-weight:500">Régime</p>
        <div class="chips" id="diets">${Object.entries(meta.diets).map(([k, l]) => html`<button class="chip ${filters.diet.includes(k) ? 'on' : ''}" data-d="${k}">${l}</button>`)}</div>
        <p class="small" style="margin:14px 0 6px;font-weight:500">Sans cet allergène</p>
        <div class="chips" id="allerg">${Object.entries(meta.allergens).map(([k, l]) => html`<button class="chip ${filters.without.includes(k) ? 'on' : ''}" data-a="${k}">${l}</button>`)}</div>
        <p class="tiny muted" style="margin-top:10px">Filtres basés sur les allergènes déclarés dans chaque recette. Vérifie toujours les étiquettes de tes produits.</p>
      </details>
      ${store.me ? html`<label class="check" style="align-self:flex-start"><input type="checkbox" id="favs" ${filters.favorites ? 'checked' : ''}> Mes favoris uniquement</label>` : ''}
    </div>
    <div id="access"></div>
    <div id="list" class="grid g3 section"></div>
  </div>`);
  const list = view.querySelector('#list');
  const load = async () => {
    mount(list, state('loading'));
    const p = new URLSearchParams();
    if (filters.q) p.set('q', filters.q);
    if (filters.category) p.set('category', filters.category);
    if (filters.maxTime) p.set('maxTime', filters.maxTime);
    if (filters.difficulty) p.set('difficulty', filters.difficulty);
    if (filters.diet.length) p.set('diet', filters.diet.join(','));
    if (filters.without.length) p.set('without', filters.without.join(','));
    if (filters.favorites) p.set('favorites', '1');
    let r;
    try { r = await get(`/nourish/recipes?${p}`); } catch (e) { return mount(list, errorState(e)); }
    mount(view.querySelector('#access'), r.access === true ? '' : html`<div class="notice info section">${icon('lock')}<span>Tu peux parcourir le catalogue. Les fiches complètes, les portions ajustables et la liste de courses font partie de l'offre NOURISH. <a href="#/boutique">Voir les offres</a></span></div>`);
    if (!r.recipes.length) return mount(list, html`<div style="grid-column:1/-1">${state('empty', { title: filters.favorites ? 'Aucun favori' : 'Aucune recette trouvée', text: filters.favorites ? 'Touche le cœur sur une recette pour la retrouver ici.' : 'Essaie d\'autres mots ou retire un filtre.' })}</div>`);
    mount(list, html`${r.recipes.map(x => html`<div class="card tile" style="position:relative">
      <a href="#/nourish/recette/${x.slug}" style="color:inherit;text-decoration:none">
        <div class="ph"><img src="${x.image}" alt="${x.title}" loading="lazy" decoding="async">${r.access === true ? '' : html`<span class="tag lock">${icon('lock', 'style="width:12px;height:12px"')}</span>`}</div>
        <div class="body"><span class="tiny muted" style="text-transform:uppercase;letter-spacing:.1em">${x.origin || CAT[x.category]}</span><span class="title">${x.title}</span>
        <div class="meta"><span>${icon('clock')} ${x.totalMin ? fmtMin(x.totalMin) : '—'}</span><span>${icon('chef')} ${x.difficulty}</span><span>${icon('users')} ${x.servings} ${x.servingLabel || 'pers.'}</span></div></div></a>
      <button class="fav ${x.favorite ? 'on' : ''}" data-fav="${x.slug}" aria-pressed="${x.favorite}" aria-label="Favori : ${x.title}">${icon('heart')}</button>
    </div>`)}`);
    $$('[data-fav]', list).forEach(b => b.addEventListener('click', () => toggleFav(b, b.dataset.fav)));
  };
  const chipToggle = (sel, attr, arr) => view.querySelector(sel).addEventListener('click', e => {
    const b = e.target.closest(`[${attr}]`); if (!b) return;
    const k = b.getAttribute(attr); const i = arr.indexOf(k);
    i < 0 ? arr.push(k) : arr.splice(i, 1);
    b.classList.toggle('on', i < 0); load();
  });
  view.querySelector('#cats').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; filters.category = b.dataset.c; $$('#cats .chip', view).forEach(c => c.classList.toggle('on', c === b)); load(); });
  chipToggle('#diets', 'data-d', filters.diet);
  chipToggle('#allerg', 'data-a', filters.without);
  view.querySelector('#time').onchange = e => { filters.maxTime = e.target.value; load(); };
  view.querySelector('#diff').onchange = e => { filters.difficulty = e.target.value; load(); };
  view.querySelector('#favs')?.addEventListener('change', e => { filters.favorites = e.target.checked; load(); });
  let t; view.querySelector('#q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { filters.q = e.target.value.trim(); load(); }, 250); });
  await load();
}

// Mise en forme légère : regroupe ingrédients et étapes par section, sans modifier le texte.
function grouped(items) {
  const out = []; let cur = null;
  for (const it of items) { if (!cur || cur.group !== (it.group || '')) out.push(cur = { group: it.group || '', items: [] }); cur.items.push(it); }
  return out;
}

export async function recipe(view, [slug], q) {
  let servings = Number(q.portions) || null;
  const draw = async () => {
    let r;
    try { r = (await get(`/nourish/recipes/${slug}${servings ? `?servings=${servings}` : ''}`)).recipe; }
    catch (e) {
      // Aperçu public si l'accès n'est pas encore ouvert
      if (e.code === 'payment_required' || e.code === 'login_required' || e.code === 'other_device') {
        const list = await get(`/nourish/recipes?q=`).catch(() => null);
        const x = list?.recipes.find(y => y.slug === slug);
        mount(view, html`<div class="wrap">${pageHead(x?.title || 'Recette', { eyebrow: x ? CAT[x.category] : 'Nourish', back: '#/nourish' })}
          ${x ? html`<div class="recipe-hero" style="max-height:320px"><img src="${x.image}" alt="${x.title}"></div><p class="section muted">${x.description}</p>` : ''}
          ${errorState(e)}</div>`);
        return;
      }
      throw e;
    }
    servings = r.servings;
    const unitLabel = r.servingLabel || (r.servings > 1 ? 'personnes' : 'personne');
    const n = r.nutrition;
    mount(view, html`<div class="wrap">
      ${pageHead(r.title, { eyebrow: `${CAT[r.category] || r.category}${r.origin ? ' · ' + r.origin : ''}`, back: '#/nourish' })}
      <div class="two-col">
        <div class="sticky stack">
          <div class="recipe-hero"><img src="${r.image}" alt="${r.title}"><button class="fav ${r.favorite ? 'on' : ''}" id="fav" aria-pressed="${r.favorite}" aria-label="Favori">${icon('heart')}</button></div>
          <div class="facts">
            ${r.prepText ? html`<div class="fact"><b>${r.prepText}</b><span>Préparation</span></div>` : ''}
            ${r.cookText ? html`<div class="fact"><b>${r.cookText}</b><span>Cuisson</span></div>` : ''}
            ${r.restText ? html`<div class="fact"><b>${r.restText}</b><span>Repos</span></div>` : ''}
            ${r.totalText || r.totalMin ? html`<div class="fact"><b>${r.totalText || fmtMin(r.totalMin)}</b><span>Total</span></div>` : ''}
            <div class="fact"><b>${r.difficulty}</b><span>Difficulté</span></div>
          </div>
          <div class="card pad stack" style="gap:10px">
            <div class="row between"><span class="small" style="font-weight:500">Portions</span>
              <div class="stepper"><button id="minus" aria-label="Moins" ${servings <= 1 ? 'disabled' : ''}>−</button><b aria-live="polite">${servings} ${unitLabel}</b><button id="plus" aria-label="Plus" ${servings >= 24 ? 'disabled' : ''}>+</button></div></div>
            ${servings !== r.baseServings ? html`<p class="tiny muted" style="margin:0">Quantités recalculées depuis la recette de base (${r.baseServings} ${unitLabel}). Les temps de cuisson peuvent varier selon la quantité.</p>` : ''}
            ${r.yield ? html`<p class="small muted" style="margin:0">Rendement : ${r.yield}</p>` : ''}
            <button class="btn" id="cart">${icon('cart')} Ajouter à ma liste de courses</button>
          </div>
          <div class="card pad stack" style="gap:10px">
            <div class="row between"><h3>Valeurs nutritionnelles</h3>${n.available ? html`<span class="tag ${n.verified ? 'ok' : 'neutral'}">${n.verified ? 'Vérifiées' : 'Estimation'}</span>` : ''}</div>
            ${n.available ? html`<div class="nutri"><div><b>${n.perServing.kcal}</b><span>kcal</span></div><div><b>${n.perServing.protein} g</b><span>protéines</span></div><div><b>${n.perServing.carbs} g</b><span>glucides</span></div><div><b>${n.perServing.fat} g</b><span>lipides</span></div></div>
              <p class="tiny muted" style="margin:0">Par portion de la recette de base. ${n.method || ''}</p>`
              : html`<p class="small muted" style="margin:0">Valeurs nutritionnelles non disponibles pour cette recette : certaines quantités ne permettent pas une estimation fiable.</p>`}
          </div>
        </div>
        <div class="stack" style="gap:26px">
          ${r.description ? html`<p style="font:400 21px/1.5 var(--serif);margin:0">${r.description}</p>` : ''}
          <section><h2 style="margin-bottom:6px">Ingrédients</h2><ul class="ing">${grouped(r.ingredients).map(g => html`${g.group ? html`<li class="grp">${g.group}</li>` : ''}${g.items.map(i => html`<li>${i.text}</li>`)}`)}</ul></section>
          ${r.utensils.length ? html`<section class="info-block"><h3 style="margin-bottom:6px">Ustensiles</h3><p class="muted" style="margin:0">${r.utensils.join(' · ')}</p></section>` : ''}
          <section><h2 style="margin-bottom:14px">Préparation</h2>${grouped(r.steps).map(g => html`${g.group ? html`<h3 style="color:var(--bordeaux-rose);margin:8px 0 12px">${g.group}</h3>` : ''}<ol class="steps restart">${g.items.map(s => html`<li>${s.text}</li>`)}</ol>`)}</section>
          ${r.presentation ? html`<section class="info-block"><h3 style="margin-bottom:6px">Présentation</h3><p style="margin:0">${r.presentation}</p></section>` : ''}
          ${r.tips ? html`<section class="info-block"><h3 style="margin-bottom:6px">Conseils</h3><p style="margin:0">${r.tips}</p></section>` : ''}
          ${r.allergenText.length ? html`<section class="card pad"><h3 style="margin-bottom:6px">Allergènes</h3><p class="small" style="margin:0">${r.allergenText.join(' · ')}</p></section>` : ''}
        </div>
      </div></div>`);
    view.querySelector('#fav').onclick = e => toggleFav(e.currentTarget, slug);
    const setServ = v => { servings = v; window.history.replaceState(null, '', `#/nourish/recette/${slug}?portions=${v}`); draw(); };
    view.querySelector('#minus').onclick = () => setServ(Math.max(1, servings - 1));
    view.querySelector('#plus').onclick = () => setServ(Math.min(24, servings + 1));
    view.querySelector('#cart').onclick = e => busy(e.currentTarget, async () => {
      await post('/nourish/shopping/recipe', { slug, servings });
      toast(`Ingrédients ajoutés pour ${servings} ${unitLabel}.`, 'ok');
    });
  };
  await draw();
}

export async function shopping(view) {
  if (!requireLogin(view)) return;
  const draw = async () => {
    const { items } = await get('/nourish/shopping');
    const todo = items.filter(i => !i.checked), done = items.filter(i => i.checked);
    const row = i => html`<label class="check" style="padding:12px 16px;border-bottom:1px solid var(--ligne);margin:0"><input type="checkbox" data-ids="${i.ids.join(',')}" ${i.checked ? 'checked' : ''}>
      <span style="flex:1"><span style="${i.checked ? 'text-decoration:line-through;color:var(--gris)' : ''}">${i.label}</span>${i.recipes.length ? html`<br><span class="tiny muted">${i.recipes.join(' · ')}</span>` : ''}</span>
      <button class="iconbtn" data-rm="${i.ids.join(',')}" aria-label="Retirer">${icon('x')}</button></label>`;
    mount(view, html`<div class="wrap narrow">
      ${pageHead('Liste de courses', { eyebrow: 'Nourish', back: '#/nourish' })}
      ${!items.length ? state('empty', { title: 'Ta liste est vide', text: 'Depuis une recette, touche « Ajouter à ma liste de courses ».', action: html`<a class="btn" href="#/nourish">Voir les recettes</a>` }) : html`
        <p class="small muted">Les ingrédients identiques sont additionnés uniquement quand leurs unités sont compatibles (g et kg, ml et l…).</p>
        <div class="card">${todo.map(row)}${!todo.length ? html`<p class="pad small muted" style="margin:0">Tout est coché ✦</p>` : ''}</div>
        ${done.length ? html`<h3 class="section" style="margin-bottom:8px">Déjà pris</h3><div class="card">${done.map(row)}</div>` : ''}
        <div class="row section"><button class="btn ghost sm" id="clearDone" ${done.length ? '' : 'disabled'}>Retirer les articles cochés</button><button class="btn ghost sm" id="clearAll">${icon('trash')} Vider la liste</button>
          ${navigator.share ? html`<button class="btn soft sm" id="share">${icon('share')} Partager</button>` : html`<button class="btn soft sm" id="copy">${icon('copy')} Copier</button>`}</div>`}
    </div>`);
    $$('[data-ids]', view).forEach(c => c.addEventListener('change', async () => { await patch('/nourish/shopping/check', { ids: c.dataset.ids.split(','), checked: c.checked }).catch(e => toast(e.message, 'err')); draw(); }));
    $$('[data-rm]', view).forEach(b => b.addEventListener('click', ev => { ev.preventDefault(); busy(b, async () => { await post('/nourish/shopping/remove', { ids: b.dataset.rm.split(',') }); draw(); }); }));
    view.querySelector('#clearDone')?.addEventListener('click', e => busy(e.currentTarget, async () => { await del('/nourish/shopping?checked=1'); draw(); }));
    view.querySelector('#clearAll')?.addEventListener('click', async e => { if (await confirmDialog('Vider la liste', 'Tous les articles seront retirés.', { danger: true, ok: 'Vider' })) busy(e.target, async () => { await del('/nourish/shopping'); draw(); }); });
    const text = () => 'Ma liste de courses GirlySpace\n' + todo.map(i => '• ' + i.label).join('\n');
    view.querySelector('#share')?.addEventListener('click', () => navigator.share({ title: 'Liste de courses', text: text() }).catch(() => {}));
    view.querySelector('#copy')?.addEventListener('click', () => navigator.clipboard.writeText(text()).then(() => toast('Liste copiée.')));
  };
  await draw();
}
