import { html, mount, icon, state, toast, modal, busy, confirmDialog, avatar, fmtTime, fmtDate, $$ } from '../ui.js';
import { get, post, del, upload } from '../api.js';
import { store, pageHead, errorState, requireLogin } from '../app.js';
import { storyBar, prepare } from './stories.js';

export async function home(view) {
  const { communities } = await get('/communities');
  const cover = c => (c.cover ? html`<img src="${c.cover}" alt="" loading="lazy">` : html`<span class="cc-flag" aria-hidden="true">${c.flag}</span>`);
  mount(view, html`<div class="wrap">
    ${pageHead('Connect', { eyebrow: 'Communauté', sub: 'Une communauté par pays, des stories éphémères pour partager ton quotidien, et des conversations privées entre amies.',
      actions: store.me ? html`<a class="btn soft sm" href="#/messages">${icon('message')} Messages${store.dmUnread ? html` <span class="badge-dot">${store.dmUnread}</span>` : ''}</a>` : '' })}
    <section class="story-zone" id="stories"></section>
    <div class="row section" style="justify-content:space-between;align-items:center;margin-bottom:14px"><h2 style="margin:0">Les communautés</h2>
      ${store.me ? html`<button class="btn soft sm" id="newc">${icon('plus')} Créer une communauté</button>` : ''}</div>
    ${communities.length ? html`<div class="cgrid">${communities.map(c => html`<article class="ccard">
      <a class="cc-ph" href="${c.joined ? `#/connect/${c.id}` : `#/connect/${c.id}`}" aria-label="${c.name}">${cover(c)}</a>
      <div class="cc-body"><span class="cc-eyebrow">${c.flag} ${c.country}</span><h3>${c.name}</h3>
        <span class="cc-meta">${store.me ? html`<button type="button" data-mem="${c.id}" style="all:unset;cursor:pointer;text-decoration:underline;text-underline-offset:3px">${icon('users', 'style="width:14px;height:14px;vertical-align:-2px"')} ${c.members} membre${c.members > 1 ? 's' : ''}</button>` : `${c.members} membre${c.members > 1 ? 's' : ''}`}${c.joined ? ' · tu en fais partie' : ''}</span>
        <div class="row" style="gap:8px;margin-top:10px">${c.joined ? html`<a class="btn light sm" href="#/connect/${c.id}">${icon('connect')} Ouvrir le chat</a><button class="btn glass sm" data-leave="${c.id}">Quitter</button>`
          : store.me ? html`<button class="btn light sm" data-join="${c.id}">Rejoindre</button>` : html`<a class="btn light sm" href="#/connexion?retour=%23%2Fconnect">Se connecter pour rejoindre</a>`}</div>
      </div></article>`)}</div>` : state('empty', { title: 'Aucune communauté pour le moment' })}
    <p class="tiny muted section">Respecte les autres membres. Tu peux bloquer une personne ou signaler un message ou une story à tout moment ; un contenu signalé par plusieurs membres est automatiquement masqué. Les stories disparaissent définitivement après 24 h.</p>
  </div>`);
  if (store.me) storyBar(view.querySelector('#stories'), { communities });
  $$('[data-mem]', view).forEach(b => b.onclick = () => membersDialog(communities.find(x => String(x.id) === b.dataset.mem)));
  view.querySelector('#newc')?.addEventListener('click', () => createCommunity(communities));
  $$('[data-join]', view).forEach(b => b.onclick = () => busy(b, async () => { await post(`/communities/${b.dataset.join}/join`); location.hash = `#/connect/${b.dataset.join}`; }));
  $$('[data-leave]', view).forEach(b => b.onclick = async () => { if (await confirmDialog('Quitter la communauté', 'Tu ne verras plus les messages de ce chat. Tu pourras le rejoindre à nouveau.', { ok: 'Quitter' })) busy(b, async () => { await post(`/communities/${b.dataset.leave}/leave`); home(view); }); });
}

// Création d'une communauté commune : ouverte à toutes, nom et pays uniques (vérifiés aussi par le serveur).
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function createCommunity(communities) {
  const taken = new Set(communities.flatMap(c => [norm(c.country), norm(c.name)]));
  modal('Créer une communauté', html`<form class="stack" novalidate>
    <p class="hint" style="margin:0">La communauté sera commune : visible par toutes et ouverte à toutes les membres. Son nom et son pays doivent être différents de ceux des communautés existantes.</p>
    <label class="field">Pays<input class="input" name="country" required minlength="2" maxlength="60" placeholder="Ex. Côte d'Ivoire" autocomplete="off"><span class="hint" data-w="country"></span></label>
    <label class="field">Nom de la communauté<input class="input" name="name" required minlength="3" maxlength="80" placeholder="Ex. GirlySpace Côte d'Ivoire" autocomplete="off"><span class="hint" data-w="name"></span></label>
    <label class="field">Drapeau <span class="muted">(facultatif)</span><input class="input" name="flag" maxlength="8" placeholder="Ex. 🇨🇮" autocomplete="off"></label>
    <label class="field">Description <span class="muted">(facultatif)</span><textarea class="input" name="description" maxlength="500" rows="3" placeholder="En quelques mots, à qui s'adresse cette communauté"></textarea></label>
    <label class="field">Photo de couverture <span class="muted">(facultatif)</span><input class="input" type="file" name="cover" accept="image/jpeg,image/png,image/webp"></label>
    <div class="form-error" hidden></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn">Créer la communauté</button></div></form>`, {
    onMount(el, close) {
      const f = el.querySelector('form');
      const check = () => {
        const msgs = { country: taken.has(norm(f.country.value)) ? 'Une communauté existe déjà pour ce pays.' : '', name: taken.has(norm(f.name.value)) ? 'Ce nom est déjà utilisé par une autre communauté.' : '' };
        for (const k in msgs) { const w = el.querySelector(`[data-w=${k}]`); w.textContent = msgs[k]; w.style.color = msgs[k] ? 'var(--bordeaux)' : ''; }
        return !msgs.country && !msgs.name;
      };
      f.country.oninput = f.name.oninput = check;
      f.onsubmit = e => {
        e.preventDefault();
        const err = el.querySelector('.form-error');
        if (f.country.value.trim().length < 2 || f.name.value.trim().length < 3) { err.textContent = 'Indique le pays et un nom d\'au moins 3 caractères.'; err.hidden = false; return; }
        if (!check()) { err.textContent = 'Ce pays ou ce nom est déjà pris.'; err.hidden = false; return; }
        busy(e.submitter, async () => {
          const fd = new FormData();
          for (const k of ['country', 'name', 'flag', 'description']) fd.append(k, f[k].value.trim());
          if (f.cover.files[0]) fd.append('file', await prepare(f.cover.files[0], 1600), 'cover.jpg');
          const r = await upload('/communities', fd);
          close(); toast('Communauté créée ✦', 'ok'); location.hash = `#/connect/${r.id}`;
        }, { errorEl: err });
      };
    },
  });
}

// Membres d'une communauté : nombre total et liste (photo, prénom, pseudo, lien vers le profil)
function membersDialog(c) {
  modal(`Membres · ${c.name}`, html`<div id="mbrs">${state('loading')}</div>`, {
    async onMount(el, close) {
      const box = el.querySelector('#mbrs');
      try {
        const { total, members } = await get(`/communities/${c.id}/members`);
        mount(box, html`<p class="muted small" style="margin:0 0 10px">${total} membre${total > 1 ? 's' : ''} dans cette communauté</p>
          ${members.length ? html`<div class="stack" style="gap:2px;max-height:60vh;overflow:auto;margin:0 -14px">${members.map(m => html`<a class="person" href="#/u/${m.username}" data-go>${avatar(m)}
            <span style="flex:1;min-width:0"><span class="n">${m.me ? 'Moi' : m.name}</span><br><span class="u">@${m.username}</span></span>
            ${m.creator ? html`<span class="tiny" style="padding:3px 10px;border-radius:999px;background:var(--rose-poudre, #F3E3E7);color:var(--bordeaux);font-weight:600">Créatrice</span>` : ''}</a>`)}</div>`
            : state('empty', { title: 'Aucun membre pour le moment' })}`);
        $$('[data-go]', box).forEach(a => a.addEventListener('click', () => close()));
      } catch (er) { mount(box, html`<p class="form-error">${er.message}</p>`); }
    },
  });
}

function reportDialog(title, send) {
  modal(title, html`<form class="stack"><label class="field">Motif<textarea class="input" name="reason" required minlength="3" maxlength="500" placeholder="Explique brièvement le problème"></textarea></label><div class="form-error" hidden></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn">Envoyer le signalement</button></div></form>`, {
    onMount(el, close) { el.querySelector('form').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { await send(e.target.reason.value); close(); toast('Signalement envoyé. Merci.', 'ok'); }, { errorEl: el.querySelector('.form-error') }); }; },
  });
}

export async function chat(view, [id]) {
  if (!requireLogin(view)) return;
  const { communities } = await get('/communities');
  const c = communities.find(x => String(x.id) === id);
  if (!c) { mount(view, html`<div class="wrap">${state('empty', { title: 'Communauté introuvable' })}</div>`); return; }
  if (!c.joined) {
    mount(view, html`<div class="wrap narrow">${pageHead(c.name, { back: '#/connect' })}<div class="chero big">${c.cover ? html`<img src="${c.cover}" alt="">` : ''}<div class="chero-in"><span class="cc-eyebrow">${c.flag} ${c.country}</span><h2>${c.name}</h2><p>${c.description}</p><div class="row" style="gap:8px"><button class="btn light" id="join">Rejoindre la communauté</button><button class="btn glass" data-members>${icon('users')} ${c.members} membre${c.members > 1 ? 's' : ''}</button></div></div></div></div>`);
    view.querySelector('#join').onclick = e => busy(e.currentTarget, async () => { await post(`/communities/${c.id}/join`); chat(view, [id]); });
    view.querySelector('[data-members]').onclick = () => membersDialog(c);
    return;
  }
  mount(view, html`<div class="wrap">
    <a class="row small" href="#/connect" style="gap:4px;font-weight:500;margin-bottom:12px">${icon('back', 'style="width:16px;height:16px"')} Retour</a>
    <div class="chero">${c.cover ? html`<img src="${c.cover}" alt="">` : ''}<div class="chero-in"><span class="cc-eyebrow">${c.flag} ${c.country}</span><h1>${c.name}</h1>
      <button class="btn glass sm" data-members style="margin-top:10px">${icon('users')} Voir les ${c.members} membre${c.members > 1 ? 's' : ''}</button></div></div>
    <section class="story-zone in-chat" id="stories"></section>
    <div class="card chat"><div class="chat-list" id="list" aria-live="polite">${state('loading')}</div>
      <form class="chat-form" id="f"><textarea class="input" name="body" rows="1" maxlength="1000" placeholder="Écris un message…" aria-label="Message" required style="resize:none"></textarea><button class="btn" aria-label="Envoyer">${icon('send')}</button></form></div>
  </div>`);
  view.querySelector('[data-members]').onclick = () => membersDialog(c);
  const list = view.querySelector('#list');
  let lastId = 0, firstId = 0, msgs = [], timer, alive = true, more = true;
  const bubble = m => html`<div class="msg ${m.mine ? 'mine' : ''}" data-mid="${m.id}">
    ${m.mine ? '' : html`<a href="#/u/${m.author.username}" aria-label="Profil de ${m.author.name}">${avatar(m.author, 'sm')}</a>`}
    <div><div class="who">${m.mine ? 'Moi' : html`<a href="#/u/${m.author.username}">${m.author.name}</a>`}<span>${fmtTime(m.date)}</span><button class="more" data-more="${m.id}" aria-label="Options du message">⋯</button></div>
      <div class="bubble" style="${m.hidden ? 'font-style:italic;opacity:.6' : ''}">${m.hidden ? 'Message masqué après signalements.' : m.body}</div></div></div>`;
  const render = (stick) => {
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    let day = '';
    mount(list, msgs.length ? html`${more ? html`<button class="btn ghost sm" id="older" style="align-self:center">Messages précédents</button>` : ''}${msgs.map(m => { const d = fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' }); const sep = d !== day; day = d; return html`${sep ? html`<div class="chat-day"><span>${d}</span></div>` : ''}${bubble(m)}`; })}`
      : state('empty', { title: 'Aucun message', text: 'Lance la conversation ✦' }));
    if (stick || nearBottom) list.scrollTop = list.scrollHeight;
    list.querySelector('#older')?.addEventListener('click', async e => {
      const r = await busy(e.currentTarget, () => get(`/communities/${c.id}/messages?before=${firstId}`));
      if (!r) return;
      if (r.messages.length < 50) more = false;
      if (r.messages.length) { const h = list.scrollHeight; msgs = r.messages.concat(msgs); firstId = msgs[0].id; render(false); list.scrollTop = list.scrollHeight - h; }
      else { more = false; render(false); }
    });
  };
  const poll = async () => {
    if (!alive) return;
    try {
      const r = await get(`/communities/${c.id}/messages${lastId ? `?since=${lastId}` : ''}`);
      if (!lastId) { msgs = r.messages; firstId = msgs[0]?.id || 0; more = r.messages.length >= 50; render(true); }
      else if (r.messages.length) { const known = new Set(msgs.map(m => m.id)); msgs = msgs.concat(r.messages.filter(m => !known.has(m.id))); render(false); }
      lastId = r.lastId || lastId;
    } catch (e) { if (!lastId) mount(list, errorState(e)); }
    if (alive) timer = setTimeout(poll, document.hidden ? 15000 : 4000);
  };
  storyBar(view.querySelector('#stories'), { community: c.id, communities });
  await poll();
  const form = view.querySelector('#f');
  const ta = form.body;
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = e => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    busy(form.querySelector('button'), async () => {
      const r = await post(`/communities/${c.id}/messages`, { body });
      ta.value = '';
      if (!msgs.some(m => m.id === r.message.id)) msgs.push(r.message);
      lastId = Math.max(lastId, r.message.id); render(true);
    });
  };
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-more]'); if (!b) return;
    const m = msgs.find(x => String(x.id) === b.dataset.more);
    modal('Message', html`<div class="menu-list card">${m.mine ? html`<button data-a="delete">${icon('trash')} Supprimer mon message</button>`
      : html`<a href="#/u/${m.author.username}" data-close>${icon('user')} Voir le profil · ajouter en amie</a><a href="#/messages/${m.author.username}" data-close>${icon('message')} Message privé</a><button data-a="report">${icon('flag')} Signaler le message</button><button data-a="block">${icon('ban')} Bloquer ${m.author.name}</button>`}</div>`, {
      onMount(el, close) {
        el.querySelector('[data-a=delete]')?.addEventListener('click', ev => busy(ev.currentTarget, async () => { await del(`/communities/messages/${m.id}`); msgs = msgs.filter(x => x.id !== m.id); close(); render(false); }));
        el.querySelector('[data-a=report]')?.addEventListener('click', () => { close(); reportDialog('Signaler le message', reason => post(`/communities/messages/${m.id}/report`, { reason })); });
        el.querySelector('[data-a=block]')?.addEventListener('click', async () => {
          close();
          if (!await confirmDialog(`Bloquer ${m.author.name}`, 'Vous ne verrez plus vos messages respectifs et elle ne pourra plus te trouver ni t\'ajouter. Tu peux débloquer depuis ton profil.', { ok: 'Bloquer', danger: true })) return;
          await post('/blocks', { userId: m.author.id }).catch(er => toast(er.message, 'err'));
          msgs = msgs.filter(x => x.author.id !== m.author.id); render(false); toast('Personne bloquée.');
        });
      },
    });
  });
  return () => { alive = false; clearTimeout(timer); };
}

export { reportDialog };
