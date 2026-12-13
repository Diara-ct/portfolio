// GirlySpace — application monopage (sans framework, sans étape de compilation).
import { get, post } from './api.js';
import { html, raw, icon, mount, state, toast, avatar, esc } from './ui.js';
import { initFx, expectPage, dock } from './fx.js';
import { initPwa } from './pwa.js';

export const store = { me: null, unread: 0, dmUnread: 0, listeners: new Set() };
export function setMe(user) { store.me = user; document.body.dataset.owner = user?.role === 'owner' ? '1' : ''; renderChrome(); }

// ---------- Navigation ----------
const NAV = [
  ['#/', 'home', 'Accueil'], ['#/move', 'move', 'Move'], ['#/nourish', 'nourish', 'Nourish'], ['#/musique', 'music', 'Musique'], ['#/connect', 'connect', 'Connect'], ['#/profil', 'user', 'Profil'],
];
const SIDE = [
  ['#/', 'home', 'Accueil'], ['#/move', 'move', 'Move'], ['#/nourish', 'nourish', 'Nourish'], ['#/beauty', 'beauty', 'Beauty'],
  ['#/connect', 'connect', 'Connect'], ['#/inspo', 'inspo', 'Inspo'], ['#/musique', 'music', 'Musique'], ['#/livre', 'book', 'Ce que le cœur traverse'],
];

function currentPath() { return (location.hash.slice(1) || '/').split('?')[0]; }
export function query() { return Object.fromEntries(new URLSearchParams((location.hash.split('?')[1]) || '')); }
export const go = path => { location.hash = path; };

function isOn(href) {
  const p = currentPath();
  const h = href.slice(1);
  if (h === '/') return p === '/';
  if (h === '/connect' && p.startsWith('/messages')) return true;
  if (h === '/profil') return ['/profil', '/amies', '/notifications', '/recherche', '/inviter', '/boutique', '/u/'].some(x => p.startsWith(x));
  return p.startsWith(h);
}

function renderChrome() {
  const me = store.me;
  mount(document.getElementById('side'), html`
    <a class="brand" href="#/"><img src="/img/logo.jpg" alt=""><span>GirlySpace</span></a>
    ${SIDE.map(([h, ic, label]) => html`<a class="nav ${isOn(h) ? 'on' : ''}" href="${h}">${icon(ic)}<span>${label}</span></a>`)}
    <div class="sep"></div>
    ${me ? html`
      <a class="nav ${isOn('#/profil') ? 'on' : ''}" href="#/profil">${avatar(me, 'sm')}<span>@${me.username}</span></a>
      <a class="nav ${currentPath().startsWith('/boutique') ? 'on' : ''}" href="#/boutique">${icon('gift')}<span>Offres et accès</span></a>
      ${me.role === 'owner' ? html`<a class="nav ${currentPath().startsWith('/admin') ? 'on' : ''}" href="#/admin">${icon('shield')}<span>Administration</span></a>` : ''}
    ` : html`<a class="nav" href="#/connexion">${icon('user')}<span>Se connecter</span></a><a class="btn sm" style="margin:8px" href="#/inscription">Créer mon compte</a>`}
  `);
  const bnav = document.getElementById('bottomnav');
  mount(bnav, html`<span class="dock-ind" aria-hidden="true"></span>${NAV.map(([h, ic, label]) => html`<a class="${isOn(h) ? 'on' : ''}" href="${h}" aria-label="${label}">${icon(ic)}<span>${label}</span></a>`)}`);
  dock(bnav, NAV.findIndex(([h]) => isOn(h)));
  mount(document.getElementById('topactions'), html`
    ${me ? html`
      <a class="iconbtn" href="#/recherche" aria-label="Rechercher">${icon('search')}</a>
      <a class="iconbtn" href="#/messages" aria-label="Messages privés">${icon('message')}${store.dmUnread ? html`<span class="badge">${store.dmUnread > 9 ? '9+' : store.dmUnread}</span>` : ''}</a>
      <a class="iconbtn" href="#/notifications" aria-label="Notifications">${icon('bell')}${store.unread ? html`<span class="badge">${store.unread > 9 ? '9+' : store.unread}</span>` : ''}</a>
      ${me.role === 'owner' ? html`<a class="iconbtn" href="#/admin" aria-label="Administration">${icon('shield')}</a>` : ''}
    ` : html`<a class="btn sm ghost" href="#/connexion">Connexion</a>`}
  `);
}

async function refreshUnread() {
  if (!store.me) return;
  try { const r = await get('/notifications'); store.unread = r.unread; store.dmUnread = r.dmUnread || 0; renderChrome(); } catch { /* silencieux */ }
}

// ---------- Routeur ----------
const routes = [];
export function route(pattern, loader) { routes.push([pattern, loader]); }
let cleanup = null;

async function render() {
  const path = currentPath();
  const view = document.getElementById('view');
  if (cleanup) { try { cleanup(); } catch { /* */ } cleanup = null; }
  renderChrome();
  for (const [re, loader] of routes) {
    const m = path.match(re);
    if (!m) continue;
    expectPage();
    mount(view, state('loading'));
    window.scrollTo(0, 0);
    try {
      const fn = await loader();
      cleanup = (await fn(view, m.slice(1).map(decodeURIComponent), query())) || null;
    } catch (e) {
      console.error(e);
      mount(view, html`<div class="wrap">${errorState(e)}</div>`);
    }
    return;
  }
  mount(view, html`<div class="wrap">${state('empty', { title: 'Page introuvable', text: 'Cette page n\'existe pas ou a été déplacée.', action: html`<a class="btn" href="#/">Retour à l'accueil</a>` })}</div>`);
}

/** Affiche l'état adapté à une erreur d'API : connexion requise, accès payant, autre appareil, erreur. */
export function errorState(e) {
  if (e.code === 'login_required') return state('login', { action: html`<div class="row" style="justify-content:center"><a class="btn" href="#/connexion?retour=${encodeURIComponent(location.hash)}">Se connecter</a><a class="btn ghost" href="#/inscription">Créer un compte</a></div>` });
  if (e.code === 'payment_required') return paywall(e.area);
  if (e.code === 'other_device') return state('denied', { title: 'Accès lié à un autre appareil', text: e.message });
  if (e.code === 'forbidden') return state('denied', { text: e.message });
  if (e.status === 404) return state('empty', { title: 'Introuvable', text: e.message, action: html`<a class="btn ghost" href="#/">Retour à l'accueil</a>` });
  return state('error', { text: e.message, action: html`<button class="btn ghost" data-reload>Réessayer</button>` });
}

const AREA_TEXT = {
  book: ['Ce que le cœur traverse', 'La lecture intégrale du livre est disponible avec l\'offre dédiée.'],
  nourish: ['NOURISH', 'Les fiches complètes des recettes, les portions ajustables et la liste de courses font partie de l\'offre NOURISH.'],
  move_home: ['MOVE — Maison', 'Les séances à domicile et le programme personnalisé à la maison font partie de l\'offre MOVE Maison.'],
  move_gym: ['MOVE — Salle', 'Les séances en salle et le programme personnalisé en salle font partie de l\'offre MOVE Salle.'],
};
export function paywall(area) {
  const [t, x] = AREA_TEXT[area] || ['Contenu réservé', 'Ce contenu fait partie d\'une offre payante.'];
  return html`<div class="paywall stack" style="align-items:center">
    <div class="state" style="padding:8px;color:#fff"><div class="ico" style="background:rgba(255,255,255,.12);color:#fff">${icon('lock')}</div></div>
    <span class="eyebrow" style="color:var(--poudre)">Accès réservé</span>
    <h2>${t}</h2><p style="max-width:460px">${x}</p>
    <div class="row" style="justify-content:center"><a class="btn light" href="#/boutique">Voir les offres</a><a class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.5)" href="#/code">J'ai un code d'accès</a></div>
  </div>`;
}

export function requireLogin(view) {
  if (store.me) return true;
  mount(view, html`<div class="wrap">${errorState({ code: 'login_required' })}</div>`);
  return false;
}

export function pageHead(title, { eyebrow, back, actions, sub } = {}) {
  return html`<div class="stack" style="gap:8px;margin-bottom:18px">
    ${back ? html`<a class="row small" href="${back}" style="gap:4px;font-weight:500">${icon('back', 'style="width:16px;height:16px"')} Retour</a>` : ''}
    <div class="row between" style="align-items:flex-end">
      <div class="stack" style="gap:6px">${eyebrow ? html`<span class="eyebrow">${eyebrow}</span>` : ''}<h1>${title}</h1></div>
      ${actions || ''}
    </div>
    ${sub ? html`<p class="muted" style="max-width:640px">${sub}</p>` : ''}
  </div>`;
}

// ---------- Déclaration des pages (chargées à la demande) ----------
const v = name => () => import(`./views/${name}.js`).then(m => m.default || m.view);
const vf = (name, fn) => () => import(`./views/${name}.js`).then(m => m[fn]);

route(/^\/$/, v('home'));
route(/^\/connexion$/, vf('auth', 'login'));
route(/^\/inscription$/, vf('auth', 'register'));
route(/^\/mot-de-passe-oublie$/, vf('auth', 'forgot'));
route(/^\/reinitialiser$/, vf('auth', 'reset'));
route(/^\/move$/, vf('move', 'home'));
route(/^\/move\/exercices$/, vf('move', 'library'));
route(/^\/move\/exercice\/([\w-]+)$/, vf('move', 'exercise'));
route(/^\/move\/seances$/, vf('move', 'sessions'));
route(/^\/move\/seance\/([\w-]+)$/, vf('move', 'session'));
route(/^\/move\/questionnaire$/, vf('move', 'questionnaire'));
route(/^\/move\/programme$/, vf('move', 'program'));
route(/^\/move\/jour\/(\d+)$/, vf('move', 'day'));
route(/^\/move\/historique$/, vf('move', 'history'));
route(/^\/nourish$/, vf('nourish', 'library'));
route(/^\/nourish\/recette\/([\w-]+)$/, vf('nourish', 'recipe'));
route(/^\/nourish\/courses$/, vf('nourish', 'shopping'));
route(/^\/beauty$/, vf('beauty', 'home'));
route(/^\/beauty\/(spots|onglerie|coiffures)$/, vf('beauty', 'section'));
route(/^\/inspo$/, vf('inspo', 'home'));
route(/^\/inspo\/moodboard\/(\d+)$/, vf('inspo', 'board'));
route(/^\/musique$/, vf('music', 'home'));
route(/^\/musique\/(\d+)$/, vf('music', 'song'));
route(/^\/musique\/artiste\/([\w-]+)$/, vf('music', 'artist'));
route(/^\/connect$/, vf('connect', 'home'));
route(/^\/connect\/(\d+)$/, vf('connect', 'chat'));
route(/^\/messages$/, vf('messages', 'inbox'));
route(/^\/messages\/([\w.]+)$/, vf('messages', 'thread'));
route(/^\/livre$/, vf('book', 'home'));
route(/^\/livre\/lire$/, vf('book', 'reader'));
route(/^\/profil$/, vf('profile', 'home'));
route(/^\/profil\/modifier$/, vf('profile', 'edit'));
route(/^\/profil\/securite$/, vf('profile', 'security'));
route(/^\/u\/([\w.]+)$/, vf('profile', 'publicProfile'));
route(/^\/amies$/, vf('social', 'friends'));
route(/^\/recherche$/, vf('social', 'search'));
route(/^\/notifications$/, vf('social', 'notifications'));
route(/^\/inviter$/, vf('social', 'invite'));
route(/^\/boutique$/, vf('shop', 'home'));
route(/^\/paiement$/, vf('shop', 'payment'));
route(/^\/code$/, vf('shop', 'code'));
route(/^\/commandes$/, vf('shop', 'orders'));
route(/^\/installer$/, v('install'));
route(/^\/admin(?:\/([\w-]+))?$/, vf('admin', 'view'));

window.addEventListener('hashchange', render);
document.addEventListener('click', e => { if (e.target.closest('[data-reload]')) render(); });

initFx();
initPwa();
(async function start() {
  try { const r = await get('/auth/me'); store.me = r.user; } catch { store.me = null; }
  setMe(store.me);
  await render();
  refreshUnread();
  setInterval(refreshUnread, 60000);
})();

export { refreshUnread, esc, raw, post };
