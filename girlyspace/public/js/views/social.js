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

// Recherche générale (loupe en haut) : rubriques, chansons de la section Musique et membres
const RUBRIQUES = [
  ['#/musique', 'music', 'Musique', 'Les sons GirlySpace et leur histoire', 'musique chanson chansons son sons ecouter music song'],
  ['#/move', 'move', 'Move', 'Séances et exercices', 'move sport seance seances exercice entrainement'],
  ['#/nourish', 'nourish', 'Nourish', 'Recettes', 'nourish recette recettes cuisine manger'],
  ['#/beauty', 'beauty', 'Beauty', 'Spots, onglerie et coiffures', 'beauty beaute ongles onglerie coiffure coiffures spots'],
  ['#/inspo', 'inspo', 'Inspo', 'Moodboards', 'inspo inspiration moodboard moodboards'],
  ['#/connect', 'connect', 'Connect', 'Communautés et stories', 'connect communaute communautes stories story'],
  ['#/livre', 'book', 'Le livre', 'Ce que le cœur traverse', 'livre lire book ce que le coeur traverse'],
];
const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export async function search(view, _p, q) {
  if (!requireLogin(view)) return;
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Rechercher', { back: '#/' })}
    <div class="searchbar">${icon('search')}<input class="input" id="q" type="search" placeholder="Une chanson, une artiste, une membre…" autocomplete="off" autocapitalize="off" value="${q.q || ''}" aria-label="Rechercher"></div>
    <div id="res" class="section"></div></div>`);
  const res = view.querySelector('#res');
  let songs = null;
  const songRow = s => html`<a class="card mu-row" href="#/musique/${s.id}" style="margin-bottom:8px"><div class="mu-cover">${s.youtubeId ? html`<img src="https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg" alt="" loading="lazy">` : html`<span>${icon('music')}</span>`}</div>
    <span class="mu-txt"><b>${s.title}${s.explicit ? html` <span class="mu-e" aria-label="Contenu explicite">E</span>` : ''}</b><span>${s.artist}${s.album ? ` · ${s.album}` : ''}</span></span><span class="mu-play">${icon('play')}</span></a>`;
  const head = (t, n) => html`<h3 class="section" style="margin:18px 0 8px">${t} <span class="muted small">(${n})</span></h3>`;
  const run = async v => {
    const k = norm(v.replace(/^@/, ''));
    if (k.length < 2) {
      mount(res, html`<p class="small muted center">Saisis au moins 2 caractères.</p>
        <div class="chips" style="justify-content:center;flex-wrap:wrap"><a class="chip" href="#/musique">${icon('music', 'style="width:16px;height:16px"')} Musique</a></div>`);
      return;
    }
    mount(res, state('loading'));
    try {
      songs ||= (await get('/music')).songs;
      const rub = RUBRIQUES.filter(r => norm(`${r[2]} ${r[3]} ${r[4]}`).includes(k));
      const mus = songs.filter(s => norm(`${s.title} ${s.artist} ${s.album} ${s.category} ${s.year || ''}`).includes(k));
      const { users } = await get(`/users/search?q=${encodeURIComponent(v)}`);
      if (!rub.length && !mus.length && !users.length) { mount(res, state('empty', { title: 'Aucun résultat', text: 'Essaie un autre mot : un titre, une artiste ou un nom d\'utilisatrice.' })); return; }
      mount(res, html`
        ${rub.length ? html`${head('Rubriques', rub.length)}<div class="card">${rub.map(r => html`<a class="person" href="${r[0]}" style="border-bottom:1px solid var(--ligne);color:inherit;text-decoration:none"><span class="avatar" style="background:var(--bordeaux);color:#fff">${icon(r[1], 'style="width:20px;height:20px"')}</span><span style="flex:1"><span class="n">${r[2]}</span><br><span class="u">${r[3]}</span></span></a>`)}</div>` : ''}
        ${mus.length ? html`${head('Musique', mus.length)}${mus.map(songRow)}` : ''}
        ${users.length ? html`${head('Membres', users.length)}<div class="card">${users.map(person)}</div>` : ''}`);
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
