import { isInstalled } from '../pwa.js';
import { html, mount, icon, state, toast, busy, confirmDialog, formData, avatar, themeColors, modal, $$ } from '../ui.js';
import { get, post, patch, del, upload } from '../api.js';
import { store, setMe, pageHead, requireLogin, go } from '../app.js';
import { reportDialog } from './connect.js';

export async function home(view) {
  if (!requireLogin(view)) return;
  const me = store.me;
  const [{ themes }, shop, friends] = await Promise.all([get('/themes'), get('/shop').catch(() => null), get('/friends').catch(() => ({ friends: [], received: [] }))]);
  const [bg, fg] = themeColors(me.theme);
  const owned = shop ? Object.entries(shop.access).filter(([, v]) => v.paid && v.access) : [];
  const AREA = { book: 'Livre « Ce que le cœur traverse »', nourish: 'NOURISH', move_home: 'MOVE Maison', move_gym: 'MOVE Salle' };
  mount(view, html`<div class="wrap narrow">
    <div class="card" style="overflow:visible">
      <div class="profile-band" style="background:linear-gradient(135deg,${bg},${bg}cc)"></div>
      <div class="pad stack center" style="margin-top:-70px;gap:8px">
        <div style="position:relative;display:inline-block">${avatar(me, 'lg')}
          <label class="iconbtn" style="position:absolute;right:-4px;bottom:-4px;background:#fff;box-shadow:var(--shadow);cursor:pointer" aria-label="Changer la photo">${icon('image')}<input type="file" id="photo" accept="image/jpeg,image/png,image/webp" hidden></label></div>
        <h2 style="margin:6px 0 0">${me.name}</h2><span class="muted">@${me.username}</span>
        ${me.bio ? html`<p class="small" style="max-width:420px;margin:4px auto 0">${me.bio}</p>` : ''}
        <div class="row" style="justify-content:center;margin-top:6px"><a class="btn soft sm" href="#/profil/modifier">${icon('edit')} Modifier le profil</a><a class="btn ghost sm" href="#/u/${me.username}">Voir mon profil public</a></div>
        ${me.photo ? html`<button class="linkbtn small" id="rmphoto">Retirer la photo</button>` : ''}
      </div>
    </div>
    <div class="card pad section stack"><h3>Couleur de profil</h3>
      <div class="swatches" role="radiogroup" aria-label="Couleur de profil">${Object.entries(themes).map(([k, t]) => html`<button class="swatch ${me.theme === k ? 'on' : ''}" data-theme="${k}" role="radio" aria-checked="${me.theme === k}" aria-label="${t.label}" title="${t.label}" style="background:${t.bg}"></button>`)}</div></div>
    <div class="card section menu-list">
      <a href="#/amies">${icon('users')} Mes amies <span class="muted small" style="margin-left:auto">${friends.friends.length}${friends.received.length ? ` · ${friends.received.length} demande(s)` : ''}</span></a>
      <a href="#/recherche">${icon('search')} Rechercher une membre</a>
      <a href="#/inviter">${icon('share')} Inviter une amie</a>
      <a href="#/inspo?onglet=moodboards">${icon('image')} Mes moodboards</a>
      <a href="#/move/historique">${icon('calendar')} Historique sportif</a>
      <a href="#/nourish/courses">${icon('cart')} Liste de courses</a>
      <a href="#/commandes">${icon('gift')} Mes achats et accès</a>
      <a href="#/code">${icon('key')} J'ai un code d'accès</a>
      ${isInstalled() ? '' : html`<a href="#/installer">${icon('download')} Installer l'app sur mon téléphone</a>`}
      <a href="#/profil/securite">${icon('shield')} Sécurité et confidentialité</a>
      ${me.role === 'owner' ? html`<a href="#/admin">${icon('settings')} Administration</a>` : ''}
      <button id="logout">${icon('logout')} Se déconnecter</button>
    </div>
    ${owned.length ? html`<div class="card pad section"><h3 style="margin-bottom:8px">Mes accès</h3><div class="chips">${owned.map(([k]) => html`<span class="tag ok">${icon('check', 'style="width:12px;height:12px"')} ${AREA[k]}</span>`)}</div></div>` : ''}
  </div>`);
  view.querySelector('#photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast('La photo dépasse 5 Mo.', 'err');
    const fd = new FormData(); fd.append('file', f);
    try { setMe((await upload('/auth/photo', fd)).user); toast('Photo mise à jour.', 'ok'); home(view); } catch (er) { toast(er.message, 'err'); }
  };
  view.querySelector('#rmphoto')?.addEventListener('click', e => busy(e.currentTarget, async () => { setMe((await del('/auth/photo')).user); home(view); }));
  $$('[data-theme]', view).forEach(b => b.onclick = () => busy(b, async () => { setMe((await patch('/auth/profile', { theme: b.dataset.theme })).user); home(view); }));
  view.querySelector('#logout').onclick = e => busy(e.currentTarget, async () => { await post('/auth/logout'); setMe(null); go('/'); toast('À bientôt ✦'); });
}

export async function edit(view) {
  if (!requireLogin(view)) return;
  const me = store.me;
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Modifier le profil', { back: '#/profil' })}
    <form class="card pad stack" id="f" novalidate>
      <div class="grid g2"><label class="field">Prénom<input class="input" name="firstName" required maxlength="60" value="${me.firstName}" autocomplete="given-name"></label><label class="field">Nom<input class="input" name="lastName" required maxlength="60" value="${me.lastName}" autocomplete="family-name"></label></div>
      <label class="field">Nom d'utilisatrice<input class="input" name="username" required maxlength="24" pattern="[A-Za-z0-9._]{3,24}" value="${me.username}" autocomplete="username"><span class="hint">Unique, 3 à 24 caractères : lettres, chiffres, point ou tiret bas.</span></label>
      <label class="field">Présentation <span class="hint">facultatif, visible sur ton profil</span><textarea class="input" name="bio" maxlength="280">${me.bio}</textarea></label>
      <h3 style="margin-top:8px">Coordonnées privées</h3><p class="small muted" style="margin:0">${icon('lock', 'style="width:13px;height:13px;vertical-align:-2px"')} Jamais affichées publiquement.</p>
      <label class="field">E-mail<input class="input" type="email" name="email" required value="${me.email}" autocomplete="email"></label>
      <label class="field">E-mail de secours <span class="hint">facultatif</span><input class="input" type="email" name="recoveryEmail" value="${me.recoveryEmail}"></label>
      <label class="field">Téléphone <span class="hint">facultatif</span><input class="input" type="tel" name="phone" value="${me.phone}" autocomplete="tel"></label>
      <h3 style="margin-top:8px">Confidentialité</h3>
      <label class="check"><input type="checkbox" name="showFullName" ${me.showFullName ? 'checked' : ''}> Afficher mon nom complet (sinon, uniquement mon prénom)</label>
      <label class="check"><input type="checkbox" name="searchable" ${me.searchable ? 'checked' : ''}> Les membres peuvent me trouver par mon nom d'utilisatrice</label>
      <div class="form-error" hidden></div>
      <div class="row" style="justify-content:flex-end"><a class="btn ghost" href="#/profil">Annuler</a><button class="btn">Enregistrer</button></div>
    </form></div>`);
  view.querySelector('#f').onsubmit = e => {
    e.preventDefault();
    const d = formData(e.target);
    d.showFullName = e.target.showFullName.checked; d.searchable = e.target.searchable.checked;
    busy(e.submitter, async () => { setMe((await patch('/auth/profile', d)).user); toast('Profil enregistré.', 'ok'); go('/profil'); }, { errorEl: view.querySelector('.form-error') });
  };
}

export async function security(view) {
  if (!requireLogin(view)) return;
  const { users: blocked } = await get('/blocks');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Sécurité et confidentialité', { back: '#/profil' })}
    <form class="card pad stack" id="pw"><h3>Changer de mot de passe</h3>
      <label class="field">Mot de passe actuel<input class="input" type="password" name="current" required autocomplete="current-password"></label>
      <label class="field">Nouveau mot de passe<input class="input" type="password" name="password" required minlength="8" autocomplete="new-password"><span class="hint">8 caractères minimum, avec au moins une lettre et un chiffre.</span></label>
      <div class="form-error" hidden></div><button class="btn" style="align-self:flex-start">Mettre à jour</button>
      <p class="tiny muted" style="margin:0">Tes autres appareils connectés seront déconnectés.</p></form>
    <div class="card pad section stack"><h3>Personnes bloquées</h3>
      ${blocked.length ? blocked.map(u => html`<div class="row between">${avatar(u, 'sm')}<span style="flex:1">${u.name} <span class="muted small">@${u.username}</span></span><button class="btn ghost sm" data-unblock="${u.id}">Débloquer</button></div>`) : html`<p class="small muted" style="margin:0">Aucune personne bloquée.</p>`}</div>
    <div class="card pad section stack"><h3>Mes données</h3><p class="small muted" style="margin:0">Ton e-mail, ton e-mail de secours et ton téléphone ne sont jamais visibles par les autres membres. GirlySpace n'accède jamais à tes contacts.</p></div>
    <div class="card pad section stack" style="border-color:#E9C6CC"><h3 style="color:var(--err)">Supprimer mon compte</h3><p class="small" style="margin:0">Ton profil, tes moodboards, tes photos, tes messages et ton suivi seront définitivement supprimés. Cette action est irréversible.</p>
      <button class="btn danger" id="delacc" style="align-self:flex-start">Supprimer mon compte</button></div>
  </div>`);
  view.querySelector('#pw').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { await post('/auth/password', formData(e.target)); e.target.reset(); toast('Mot de passe modifié.', 'ok'); }, { errorEl: e.target.querySelector('.form-error') }); };
  $$('[data-unblock]', view).forEach(b => b.onclick = () => busy(b, async () => { await del(`/blocks/${b.dataset.unblock}`); security(view); }));
  view.querySelector('#delacc').onclick = () => modal('Supprimer mon compte', html`<form class="stack"><p class="small">Pour confirmer, saisis ton mot de passe.</p><label class="field">Mot de passe<input class="input" type="password" name="password" required autocomplete="current-password"></label><div class="form-error" hidden></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn danger">Supprimer définitivement</button></div></form>`, {
    onMount(el, close) { el.querySelector('form').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { await del('/auth/account', { password: e.target.password.value }); close(); setMe(null); go('/'); toast('Ton compte a été supprimé.'); }, { errorEl: el.querySelector('.form-error') }); }; },
  });
}

/** Bouton d'état d'amitié : Ajouter / Demande envoyée / Accepter + Refuser / Amies / Retirer */
export function friendButtons(u) {
  switch (u.relation) {
    case 'self': return '';
    case 'friends': return html`<span class="tag ok">${icon('check', 'style="width:12px;height:12px"')} Amies</span><a class="btn sm" href="#/messages/${u.username}">${icon('message')} Écrire</a><button class="btn ghost sm" data-rel="remove" data-uid="${u.id}">Retirer</button>`;
    case 'sent': return html`<button class="btn soft sm" data-rel="cancel" data-uid="${u.id}" title="Annuler la demande">Demande envoyée</button>`;
    case 'received': return html`<button class="btn sm" data-rel="accept" data-uid="${u.id}">Accepter</button><button class="btn ghost sm" data-rel="decline" data-uid="${u.id}">Refuser</button>`;
    case 'blocked': return html`<span class="tag neutral">Bloquée</span>`;
    default: return html`<button class="btn sm" data-rel="add" data-uid="${u.id}">${icon('plus')} Ajouter</button>`;
  }
}
export function bindFriendButtons(root, after) {
  $$('[data-rel]', root).forEach(b => b.onclick = async () => {
    const id = b.dataset.uid, a = b.dataset.rel;
    if (a === 'remove' && !await confirmDialog('Retirer de tes amies', 'Vous ne serez plus amies. Tu pourras renvoyer une demande plus tard.', { ok: 'Retirer' })) return;
    busy(b, async () => {
      if (a === 'add') await post('/friends/request', { userId: Number(id) });
      else if (a === 'accept') await post(`/friends/${id}/accept`);
      else if (a === 'decline') await post(`/friends/${id}/decline`);
      else await del(`/friends/${id}`);
      after();
    });
  });
}

export async function publicProfile(view, [username]) {
  if (!requireLogin(view)) return;
  const { user: u, boards } = await get(`/users/${encodeURIComponent(username)}`);
  const self = u.id === store.me.id;
  const [bg] = themeColors(u.theme);
  mount(view, html`<div class="wrap narrow">
    <div class="card" style="overflow:visible"><div class="profile-band" style="background:linear-gradient(135deg,${bg},${bg}bb)"></div>
      <div class="pad stack center" style="margin-top:-70px;gap:8px">${avatar(u, 'lg')}<h2 style="margin:6px 0 0">${u.name}</h2><span class="muted">@${u.username} · ${u.friends} amie${u.friends > 1 ? 's' : ''}</span>
        ${u.bio ? html`<p class="small" style="max-width:420px;margin:4px auto 0">${u.bio}</p>` : ''}
        <div class="row" style="justify-content:center;margin-top:6px" id="rel">${self ? html`<a class="btn soft sm" href="#/profil/modifier">Modifier mon profil</a>` : friendButtons(u)}
          ${!self && u.relation !== 'blocked' ? html`<button class="iconbtn" id="more" aria-label="Plus d'options">⋯</button>` : ''}</div></div></div>
    <h3 class="section" style="margin-bottom:12px">Moodboards publics</h3>
    ${boards.length ? html`<div class="grid g2">${boards.map(b => html`<a class="card tile" href="#/inspo/moodboard/${b.id}"><div class="ph" style="aspect-ratio:4/3;background:linear-gradient(160deg,#F7EBEE,#EAD3DA)">${b.cover ? html`<img src="${b.cover}" alt="" loading="lazy">` : ''}</div><div class="body"><span class="title">${b.title}</span><span class="small muted">${b.count} image(s)</span></div></a>`)}</div>`
      : state('empty', { title: 'Aucun moodboard public' })}
  </div>`);
  bindFriendButtons(view, () => publicProfile(view, [username]));
  view.querySelector('#more')?.addEventListener('click', () => modal(u.name, html`<div class="menu-list card"><button data-a="report">${icon('flag')} Signaler le profil</button><button data-a="block">${icon('ban')} Bloquer</button></div>`, {
    onMount(el, close) {
      el.querySelector('[data-a=report]').onclick = () => { close(); reportDialog('Signaler le profil', reason => post('/reports', { type: 'user', id: u.id, reason })); };
      el.querySelector('[data-a=block]').onclick = async () => {
        close();
        if (!await confirmDialog(`Bloquer ${u.name}`, 'Elle ne pourra plus te trouver, voir ton profil ni t\'écrire, et vous ne serez plus amies.', { ok: 'Bloquer', danger: true })) return;
        await post('/blocks', { userId: u.id }).then(() => { toast('Personne bloquée.'); go('/profil'); }).catch(er => toast(er.message, 'err'));
      };
    },
  }));
}
