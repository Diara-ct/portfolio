import { html, mount, icon, state, toast, busy, avatar, fmtDate } from '../ui.js';
import { get, post } from '../api.js';
import { requireLogin, pageHead, refreshUnread } from '../app.js';
import { friendButtons, bindFriendButtons } from './profile.js';

const person = u => html`<div class="person" style="border-bottom:1px solid var(--ligne)"><a href="#/u/${u.username}" style="display:flex;gap:12px;align-items:center;flex:1;color:inherit;text-decoration:none">${avatar(u)}<span><span class="n">${u.name}</span><br><span class="u">@${u.username}</span></span></a><div class="row" style="gap:6px">${friendButtons(u)}</div></div>`;

export async function friends(view) {
  if (!requireLogin(view)) return;
  const r = await get('/friends');
  const sec = (title, list, rel) => (list.length ? html`<h3 class="section" style="margin-bottom:8px">${title} <span class="muted small">(${list.length})</span></h3><div class="card">${list.map(u => person({ ...u, relation: rel }))}</div>` : '');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Mes amies', { back: '#/profil', actions: html`<a class="btn sm" href="#/recherche">${icon('search')} Rechercher</a>` })}
    ${sec('Demandes reçues', r.received, 'received')}
    ${r.friends.length ? sec('Amies', r.friends, 'friends') : state('empty', { title: 'Pas encore d\'amies', text: 'Recherche une membre par son nom d\'utilisatrice ou invite tes amies.', action: html`<div class="row" style="justify-content:center"><a class="btn" href="#/recherche">Rechercher</a><a class="btn ghost" href="#/inviter">Inviter</a></div>` })}
    ${sec('Demandes envoyées', r.sent, 'sent')}
  </div>`);
  bindFriendButtons(view, () => friends(view));
}

export async function search(view, _p, q) {
  if (!requireLogin(view)) return;
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Rechercher une membre', { back: '#/amies' })}
    <div class="searchbar">${icon('search')}<input class="input" id="q" type="search" placeholder="Nom d'utilisatrice" autocomplete="off" autocapitalize="off" value="${q.q || ''}" aria-label="Nom d'utilisatrice"></div>
    <div id="res" class="section"></div></div>`);
  const res = view.querySelector('#res');
  const run = async v => {
    if (v.replace(/^@/, '').length < 2) { mount(res, html`<p class="small muted center">Saisis au moins 2 caractères.</p>`); return; }
    mount(res, state('loading'));
    try {
      const { users } = await get(`/users/search?q=${encodeURIComponent(v)}`);
      mount(res, users.length ? html`<div class="card">${users.map(person)}</div>` : state('empty', { title: 'Aucun résultat', text: 'Vérifie l\'orthographe du nom d\'utilisatrice.' }));
      bindFriendButtons(res, () => run(v));
    } catch (e) { mount(res, state('error', { text: e.message })); }
  };
  let t; const inp = view.querySelector('#q');
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => run(inp.value.trim()), 300); });
  inp.focus();
  run(inp.value.trim());
}

const NOTIF_LINK = n => (n.type.startsWith('friend') && n.actor ? `#/u/${n.actor.username}` : n.type.startsWith('order') ? '#/commandes' : n.type === 'access_granted' ? '#/profil' : n.type.startsWith('story_') ? '#/connect' : '#/');

export async function notifications(view) {
  if (!requireLogin(view)) return;
  const { notifications: list } = await get('/notifications');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Notifications', { back: '#/profil' })}
    ${list.length ? html`<div class="card">${list.map(n => html`<a class="person" href="${NOTIF_LINK(n)}" style="border-bottom:1px solid var(--ligne);color:inherit;text-decoration:none;${n.read ? '' : 'background:var(--poudre-soft)'}">
      ${n.actor ? avatar(n.actor) : html`<span class="avatar" style="background:var(--bordeaux);color:#fff">${icon(n.type.startsWith('order') ? 'gift' : 'key', 'style="width:20px;height:20px"')}</span>`}
      <span style="flex:1"><span class="small">${n.actor ? html`<b>${n.actor.name}</b> ` : ''}${n.text}${n.data?.product ? html` : <b>${n.data.product}</b>` : ''}</span><br><span class="tiny muted">${fmtDate(n.date, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></span></a>`)}</div>`
      : state('empty', { title: 'Aucune notification' })}
  </div>`);
  if (list.some(n => !n.read)) post('/notifications/read').then(refreshUnread).catch(() => {});
}

export async function invite(view) {
  if (!requireLogin(view)) return;
  const { link, text } = await get('/invite');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Inviter une amie', { back: '#/profil' })}
    <div class="card pad stack center" style="gap:14px">
      <span style="color:var(--bordeaux)">${icon('gift', 'style="width:46px;height:46px;stroke-width:1.2"')}</span>
      <h2>Partage GirlySpace</h2><p class="muted" style="margin:0">Envoie ton lien personnel. Ton amie pourra créer son compte et t'ajouter.</p>
      <div class="row" style="width:100%"><input class="input" id="link" value="${link}" readonly aria-label="Lien d'invitation" style="flex:1"><button class="btn soft" id="copy">${icon('copy')} Copier</button></div>
      ${navigator.share ? html`<button class="btn" id="share">${icon('share')} Partager…</button>` : ''}
      <p class="tiny muted" style="margin:0">GirlySpace n'accède jamais à ton carnet d'adresses : c'est toi qui choisis avec qui partager ce lien.</p>
    </div></div>`);
  view.querySelector('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(link); } catch { view.querySelector('#link').select(); document.execCommand('copy'); }
    toast('Lien copié ✦', 'ok');
  };
  view.querySelector('#share')?.addEventListener('click', e => busy(e.currentTarget, () => navigator.share({ title: 'GirlySpace', text, url: link }).catch(() => {})));
}
