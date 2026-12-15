// Messages privés entre amies.
import { html, mount, icon, state, toast, busy, confirmDialog, avatar, fmtTime, fmtDate, modal } from '../ui.js';
import { get, post, del } from '../api.js';
import { pageHead, errorState, requireLogin, refreshUnread } from '../app.js';
import { ago } from './stories.js';

export async function inbox(view) {
  if (!requireLogin(view)) return;
  const [{ conversations }, { friends }] = await Promise.all([get('/dm'), get('/friends')]);
  const talking = new Set(conversations.map(c => c.user.id));
  const others = (friends || []).filter(f => !talking.has(f.id));
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Messages', { eyebrow: 'Connect', back: '#/connect', sub: 'Tes conversations privées avec tes amies.' })}
    ${conversations.length ? html`<div class="card">${conversations.map(c => html`<a class="person dm-row ${c.unread ? 'unread' : ''}" href="#/messages/${c.user.username}">
      ${avatar(c.user)}<span style="flex:1;min-width:0"><span class="row" style="justify-content:space-between;gap:8px"><span class="n">${c.user.name}</span><span class="tiny muted">${ago(c.last.date)}</span></span>
      <span class="small muted dm-last">${c.last.mine ? 'Moi : ' : ''}${c.last.body}</span></span>${c.unread ? html`<span class="badge-dot" aria-label="${c.unread} non lu(s)">${c.unread}</span>` : ''}</a>`)}</div>`
      : state('empty', { title: 'Aucune conversation', text: 'Ajoute des membres en amies (depuis leur story, le chat de ta communauté ou la recherche) pour discuter en privé.' })}
    ${others.length ? html`<h3 class="section" style="margin-bottom:10px">Écrire à une amie</h3><div class="card">${others.map(f => html`<a class="person" href="#/messages/${f.username}">${avatar(f)}<span style="flex:1"><span class="n">${f.name}</span><br><span class="u">@${f.username}</span></span>${icon('message')}</a>`)}</div>` : ''}
  </div>`);
}

export async function thread(view, [username]) {
  if (!requireLogin(view)) return;
  let r;
  try { r = await get(`/dm/${encodeURIComponent(username)}`); } catch (e) { mount(view, html`<div class="wrap">${errorState(e)}</div>`); return; }
  const u = r.user;
  mount(view, html`<div class="wrap narrow">
    ${pageHead(u.name, { back: '#/messages', eyebrow: `@${u.username}` })}
    <div class="card chat dm">
      <a class="dm-head" href="#/u/${u.username}">${avatar(u)}<span><b>${u.name}</b><small>${u.relation === 'friends' ? 'Amie · conversation privée' : 'Vous n\'êtes plus amies'}</small></span></a>
      <div class="chat-list" id="list" aria-live="polite">${state('loading')}</div>
      ${r.canWrite ? html`<form class="chat-form" id="f"><textarea class="input" name="body" rows="1" maxlength="2000" placeholder="Écris à ${u.name}…" aria-label="Message" required style="resize:none"></textarea><button class="btn" aria-label="Envoyer">${icon('send')}</button></form>`
        : html`<div class="chat-form center small muted" style="justify-content:center">Ajoutez-vous en amies pour vous écrire. <a href="#/u/${u.username}">Voir le profil</a></div>`}
    </div></div>`);
  const list = view.querySelector('#list');
  let msgs = r.messages, lastId = r.lastId, alive = true, timer;
  const render = stick => {
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    let day = '';
    mount(list, msgs.length ? html`${msgs.map(m => { const d = fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' }); const sep = d !== day; day = d;
      return html`${sep ? html`<div class="chat-day"><span>${d}</span></div>` : ''}<div class="msg ${m.mine ? 'mine' : ''}" data-mid="${m.id}"><div><div class="bubble">${m.body}</div><div class="who">${fmtTime(m.date)}${m.mine ? html`<button class="more" data-more="${m.id}" aria-label="Options">⋯</button>` : ''}</div></div></div>`; })}`
      : state('empty', { title: 'Nouvelle conversation', text: `Dis bonjour à ${u.name} ✦` }));
    if (stick || near) list.scrollTop = list.scrollHeight;
  };
  render(true);
  refreshUnread();
  const poll = async () => {
    if (!alive) return;
    try {
      const n = await get(`/dm/${encodeURIComponent(username)}?since=${lastId}`);
      if (n.messages.length) { const known = new Set(msgs.map(m => m.id)); msgs = msgs.concat(n.messages.filter(m => !known.has(m.id))); render(false); }
      lastId = n.lastId || lastId;
    } catch { /* réessai au prochain tour */ }
    if (alive) timer = setTimeout(poll, document.hidden ? 15000 : 3500);
  };
  timer = setTimeout(poll, 3500);
  const form = view.querySelector('#f');
  if (form) {
    form.body.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
    form.onsubmit = e => {
      e.preventDefault();
      const body = form.body.value.trim(); if (!body) return;
      busy(form.querySelector('button'), async () => {
        const res = await post(`/dm/${encodeURIComponent(username)}`, { body });
        form.body.value = '';
        if (!msgs.some(m => m.id === res.message.id)) msgs.push(res.message);
        lastId = Math.max(lastId, res.message.id); render(true);
      });
    };
  }
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-more]'); if (!b) return;
    const m = msgs.find(x => String(x.id) === b.dataset.more);
    modal('Message', html`<div class="menu-list card"><button data-a="delete">${icon('trash')} Supprimer mon message</button></div>`, {
      onMount(el, close) {
        el.querySelector('[data-a=delete]').onclick = async ev => {
          close();
          if (!await confirmDialog('Supprimer le message', 'Il sera supprimé pour vous deux.', { danger: true, ok: 'Supprimer' })) return;
          busy(ev.currentTarget, async () => { await del(`/dm/messages/${m.id}`); msgs = msgs.filter(x => x.id !== m.id); render(false); toast('Message supprimé.'); });
        };
      },
    });
  });
  return () => { alive = false; clearTimeout(timer); };
}
