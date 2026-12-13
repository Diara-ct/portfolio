// Administration — l'accès est vérifié côté serveur sur chaque route (/api/admin/*).
import { html, mount, icon, state, toast, modal, busy, confirmDialog, formData, fmtMoney, fmtDate, $$ } from '../ui.js';
import { get, post, put, patch, del, upload } from '../api.js';
import { store, requireLogin, pageHead } from '../app.js';

const TABS = [
  ['apercu', 'Aperçu'], ['membres', 'Membres'], ['offres', 'Offres et prix'], ['commandes', 'Commandes'], ['codes', 'Codes d\'accès'], ['comptes', 'Comptes'],
  ['signalements', 'Signalements'], ['livre', 'Livre'], ['recettes', 'Recettes'], ['exercices', 'Exercices'], ['seances', 'Séances'],
  ['beauty', 'Beauty'], ['inspo', 'Inspo'], ['communautes', 'Communautés'], ['musique', 'Musique'], ['reglages', 'Réglages'],
];
const money = (amount, cur) => (cur === 'XOF' ? fmtMoney(amount, 'XOF') : fmtMoney(amount / 100, 'EUR'));
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const yes = (k, v) => html`<label class="check"><input type="checkbox" name="${k}" ${v ? 'checked' : ''}> Publié</label>`;
function formModal(title, body, submit, { wide = true } = {}) {
  modal(title, html`<form class="stack" id="mf">${body}<div class="form-error" hidden></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn">Enregistrer</button></div></form>`, {
    wide,
    onMount(el, close) { el.querySelector('form').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { await submit(e.target); close(); toast('Enregistré.', 'ok'); }, { errorEl: el.querySelector('.form-error') }); }; },
  });
}

export async function view(root, [tab = 'apercu']) {
  if (!requireLogin(root)) return;
  if (store.me.role !== 'owner') { mount(root, html`<div class="wrap">${state('denied', { title: 'Accès réservé', text: 'Cet espace est réservé à la propriétaire de GirlySpace.' })}</div>`); return; }
  mount(root, html`<div class="wrap admin">
    ${pageHead('Administration', { eyebrow: 'GirlySpace' })}
    <nav class="admin-tabs" aria-label="Rubriques">${TABS.map(([k, l]) => html`<a class="chip ${k === tab ? 'on' : ''}" href="#/admin/${k}">${l}</a>`)}</nav>
    <div class="section" id="pane">${state('loading')}</div></div>`);
  const pane = root.querySelector('#pane');
  const fn = PANES[tab];
  if (!fn) { mount(pane, state('empty', { title: 'Rubrique inconnue' })); return; }
  const reload = () => fn(pane, reload);
  await reload();
}

const PANES = {
  async apercu(el) {
    const o = await get('/admin/overview');
    const P = o.providers;
    const chk = (ok, label) => html`<div class="row between"><span class="small">${label}</span><span class="tag ${ok ? 'ok' : 'warn'}">${ok ? 'Configuré' : 'À configurer'}</span></div>`;
    mount(el, html`<div class="kpis">
      <a class="card kpi" href="#/admin/membres"><b>${o.users}</b><span>comptes</span></a><div class="card kpi"><b>${o.paidOrders}</b><span>commandes payées</span></div>
      <a class="card kpi" href="#/admin/commandes"><b>${o.waveToValidate}</b><span>transferts Wave à vérifier</span></a><a class="card kpi" href="#/admin/signalements"><b>${o.openReports}</b><span>signalements ouverts</span></a>
      ${o.revenue.map(r => html`<div class="card kpi"><b style="font-size:24px">${money(r.total, r.currency === 'XOF' ? 'XOF' : 'EUR')}</b><span>encaissé (${r.currency.toUpperCase()})</span></div>`)}</div>
      <div class="grid g2 section">
        <div class="card pad stack"><h3>Services</h3>${chk(P.stripe, 'Stripe — clé secrète')}${chk(P.stripeWebhook, 'Stripe — webhook')}${chk(P.wave, 'Wave — API marchande')}${chk(P.waveWebhook, 'Wave — webhook')}${chk(P.mail, 'E-mails (réinitialisation de mot de passe)')}
          <p class="tiny muted" style="margin:0">Les clés se configurent dans les variables d'environnement du serveur (voir README).</p></div>
        <div class="card pad stack"><h3>À faire</h3>
          ${o.unpricedProducts ? html`<div class="notice warn">${icon('alert')}<span>${o.unpricedProducts} offre(s) sans prix : elles restent invisibles tant que tu n'as pas fixé et validé un prix. <a href="#/admin/offres">Fixer les prix</a></span></div>` : ''}
          <div class="notice info">${icon('book')}<span>${o.bookChapters} chapitre(s) du livre en ligne. <a href="#/admin/livre">Importer le manuscrit</a></span></div>
          ${o.waveToValidate ? html`<div class="notice warn">${icon('clock')}<span>${o.waveToValidate} transfert(s) Wave à vérifier. <a href="#/admin/commandes">Voir</a></span></div>` : ''}</div></div>`);
  },

  async membres(el) {
    const m = await get('/admin/members');
    const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const max = Math.max(1, ...m.byMonth.map(r => r.n));
    const bar = (label, n, top) => html`<div class="row" style="gap:10px;align-items:center"><span class="small" style="width:132px;flex:0 0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${label}</span>
      <span style="flex:1;height:10px;border-radius:99px;background:rgba(135,63,86,.1);overflow:hidden"><span style="display:block;height:100%;width:${Math.round(n / top * 100)}%;background:linear-gradient(90deg,#B5677F,#873F56);border-radius:99px"></span></span><b class="small" style="width:34px;text-align:right">${n}</b></div>`;
    const ctop = Math.max(1, ...m.byCommunity.map(r => r.n));
    mount(el, html`<div class="kpis">
      <div class="card kpi"><b>${m.total}</b><span>membres inscrites</span></div>
      <div class="card kpi"><b>${m.today}</b><span>nouvelles aujourd'hui</span></div>
      <div class="card kpi"><b>${m.week}</b><span>nouvelles sur 7 jours</span></div>
      <div class="card kpi"><b>${m.month}</b><span>nouvelles sur 30 jours</span></div>
      <div class="card kpi"><b>${m.active7}</b><span>actives sur 7 jours</span></div>
      <div class="card kpi"><b>${m.active30}</b><span>actives sur 30 jours</span></div>
      <div class="card kpi"><b>${m.paid}</b><span>avec un accès payant</span></div>
      <div class="card kpi"><b>${m.total - m.paid}</b><span>sans accès payant</span></div></div>
      <p class="tiny muted">Ton compte de propriétaire n'est pas compté. « Actives » : membres qui ont ouvert l'application pendant la période.</p>
      <div class="grid g2 section">
        <div class="card pad stack"><h3>Inscriptions par mois</h3>${m.byMonth.length ? m.byMonth.map(r => { const [y, mo] = r.month.split('-'); return bar(`${MOIS[Number(mo) - 1]} ${y}`, r.n, max); }) : html`<p class="muted small">Aucune inscription pour le moment.</p>`}</div>
        <div class="card pad stack"><h3>Membres par communauté</h3>${m.byCommunity.length ? m.byCommunity.map(r => bar(`${r.flag} ${r.name.replace(/^GirlySpace\s+/i, '')}`, r.n, ctop)) : html`<p class="muted small">Aucune communauté.</p>`}</div>
        <div class="card pad stack"><h3>Accès payants</h3>${m.byAccess.length ? m.byAccess.map(r => html`<div class="row between"><span class="small">${m.areas[r.key] || r.key}</span><b>${r.n}</b></div>`) : html`<p class="muted small">Aucun accès payant pour le moment.</p>`}</div>
        <div class="card pad stack"><h3>Dernières inscrites</h3>${m.latest.length ? m.latest.map(u => html`<div class="row between"><span class="small"><b>${u.first_name}</b> · @${u.username}</span><span class="tiny muted">${fmtDate(u.created_at)}</span></div>`) : html`<p class="muted small">Personne pour le moment.</p>`}
          <a class="btn ghost sm" href="#/admin/comptes">Voir et rechercher tous les comptes</a></div>
      </div>`);
  },

  async offres(el, reload) {
    const { products, areas } = await get('/admin/products');
    const form = (p = {}) => html`
      <label class="field">Nom<input class="input" name="name" required maxlength="80" value="${p.name || ''}"></label>
      <label class="field">Description<textarea class="input" name="description" maxlength="600">${p.description || ''}</textarea></label>
      <div class="field">Accès accordés${Object.entries(areas).map(([k, l]) => html`<label class="check"><input type="checkbox" name="g_${k}" ${p.grants?.includes(k) ? 'checked' : ''}> ${l}</label>`)}</div>
      <div class="grid g2"><label class="field">Prix en euros<input class="input" name="priceEur" type="number" min="0" step="0.01" value="${p.priceEur ?? ''}" placeholder="non fixé"></label>
        <label class="field">Prix en francs CFA (Wave)<input class="input" name="priceXof" type="number" min="0" step="1" value="${p.priceXof ?? ''}" placeholder="non fixé"></label></div>
      <label class="field">Facturation<select class="input" name="billing">${[['one_time', 'Paiement unique'], ['monthly', 'Abonnement mensuel'], ['yearly', 'Abonnement annuel']].map(([k, l]) => html`<option value="${k}" ${p.billing === k ? 'selected' : ''}>${l}</option>`)}</select></label>
      <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Offre active (visible et achetable)</label>
      <p class="tiny muted" style="margin:0">Une offre ne peut être activée qu'avec au moins un prix. Les prix ne sont jamais fixés automatiquement.</p>`;
    const body = f => {
      const d = formData(f);
      return { name: d.name, description: d.description, priceEur: d.priceEur === '' ? null : Number(d.priceEur), priceXof: d.priceXof === '' ? null : Number(d.priceXof), billing: d.billing, active: f.active.checked, grants: Object.keys(areas).filter(k => f[`g_${k}`].checked) };
    };
    mount(el, html`<div class="row between" style="margin-bottom:12px"><p class="small muted" style="margin:0">Fixe et valide toi-même chaque prix. Rien n'est en vente tant qu'une offre n'est pas active.</p><button class="btn sm" id="new">${icon('plus')} Nouvelle offre</button></div>
      <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Offre</th><th>Accès</th><th>Prix</th><th>Statut</th><th></th></tr></thead><tbody>
      ${products.map(p => html`<tr><td><b>${p.name}</b><br><span class="tiny muted">${p.id}</span></td><td class="small">${p.grants.map(g => areas[g]).join(', ')}</td>
        <td class="small">${p.priceEur != null ? fmtMoney(p.priceEur, 'EUR') : html`<span class="muted">€ non fixé</span>`}<br>${p.priceXof != null ? fmtMoney(p.priceXof, 'XOF') : html`<span class="muted">F CFA non fixé</span>`}<br><span class="tiny muted">${p.billing === 'one_time' ? 'unique' : p.billing === 'monthly' ? 'mensuel' : 'annuel'}</span></td>
        <td><span class="tag ${p.active ? 'ok' : 'neutral'}">${p.active ? 'Active' : 'Inactive'}</span></td><td><button class="btn soft sm" data-edit="${p.id}">Modifier</button></td></tr>`)}
      </tbody></table></div></div>`);
    el.querySelector('#new').onclick = () => formModal('Nouvelle offre', form(), async f => { await post('/admin/products', body(f)); reload(); });
    $$('[data-edit]', el).forEach(b => b.onclick = () => { const p = products.find(x => x.id === b.dataset.edit); formModal(`Modifier : ${p.name}`, form(p), async f => { await patch(`/admin/products/${p.id}`, body(f)); reload(); }); });
  },

  async commandes(el, reload) {
    const { orders } = await get('/admin/orders');
    const pending = orders.filter(o => o.status === 'awaiting_validation');
    const row = o => html`<tr><td>${o.id}<br><span class="tiny muted">${fmtDate(o.date)}</span></td><td class="small">${o.user ? html`@${o.user.username}<br><span class="tiny muted">${o.user.first_name} ${o.user.last_name}</span>` : '—'}</td>
      <td class="small">${o.product}<br><span class="tiny muted">${o.provider}</span></td><td class="small">${money(o.amount, o.currency)}</td><td><span class="tag ${o.status === 'paid' ? 'ok' : o.status === 'awaiting_validation' ? 'warn' : 'neutral'}">${o.statusLabel}</span>${o.customerRef ? html`<br><span class="tiny">Réf. : <b>${o.customerRef}</b></span>` : ''}</td>
      <td>${o.status === 'awaiting_validation' ? html`<div class="row" style="gap:4px"><button class="btn sm" data-ok="${o.id}">Valider</button><button class="btn ghost sm" data-ko="${o.id}">Refuser</button></div>` : ''}</td></tr>`;
    mount(el, html`${pending.length ? html`<div class="notice warn" style="margin-bottom:12px">${icon('alert')}<span>Vérifie dans ton application Wave que chaque transfert a bien été reçu (montant et identifiant) <b>avant</b> de valider. La validation active immédiatement l'accès.</span></div>` : ''}
      ${orders.length ? html`<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>N°</th><th>Cliente</th><th>Offre</th><th>Montant</th><th>Statut</th><th></th></tr></thead><tbody>${pending.concat(orders.filter(o => o.status !== 'awaiting_validation')).map(row)}</tbody></table></div></div>` : state('empty', { title: 'Aucune commande' })}`);
    $$('[data-ok]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Valider le transfert', 'Confirmes-tu avoir reçu ce transfert Wave ? L\'accès sera activé.', { ok: 'Valider' })) busy(b, async () => { await post(`/admin/orders/${b.dataset.ok}/validate`); reload(); }); });
    $$('[data-ko]', el).forEach(b => b.onclick = () => formModal('Refuser le transfert', html`<label class="field">Motif (facultatif)<input class="input" name="reason" maxlength="200" placeholder="Transfert non retrouvé"></label>`, async f => { await post(`/admin/orders/${b.dataset.ko}/reject`, { reason: f.reason.value }); reload(); }, { wide: false }));
  },

  async codes(el, reload) {
    const [{ codes }, { products }] = await Promise.all([get('/admin/codes'), get('/admin/products')]);
    mount(el, html`<div class="card pad stack" style="margin-bottom:14px"><h3>Générer des codes</h3><p class="small muted" style="margin:0">Codes à 6 chiffres, uniques, utilisables une seule fois, liés au compte et à l'appareil qui les utilisent. Ils ne s'affichent qu'une fois : copie-les immédiatement.</p>
      <form class="row" id="gen" style="align-items:flex-end"><label class="field" style="flex:2;min-width:200px">Offre<select class="input" name="productId">${products.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select></label>
        <label class="field" style="width:110px">Nombre<input class="input" type="number" name="count" min="1" max="200" value="1"></label><label class="field" style="flex:1;min-width:160px">Libellé<input class="input" name="label" maxlength="80" placeholder="ex. Cadeau, Partenaire…"></label><button class="btn">Générer</button></form>
      <div class="form-error" hidden></div><div id="out"></div></div>
      ${codes.length ? html`<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Offre</th><th>Libellé</th><th>Statut</th><th>Utilisé par</th><th></th></tr></thead><tbody>
      ${codes.map(c => html`<tr><td>${c.hint}</td><td class="small">${c.product}</td><td class="small">${c.label || ''}</td><td><span class="tag ${c.status === 'unused' ? 'ok' : 'neutral'}">${{ unused: 'Disponible', redeemed: 'Utilisé', revoked: 'Révoqué' }[c.status]}</span></td>
        <td class="small">${c.username ? html`@${c.username}<br><span class="tiny muted">${fmtDate(c.redeemedAt)}</span>` : ''}</td><td>${c.status === 'unused' ? html`<button class="btn ghost sm" data-rv="${c.id}">Révoquer</button>` : ''}</td></tr>`)}</tbody></table></div></div>` : ''}`);
    el.querySelector('#gen').onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        const r = await post('/admin/codes', formData(e.target));
        const out = el.querySelector('#out');
        mount(out, html`<div class="notice warn" style="margin-top:12px">${icon('alert')}<span>Ces ${r.codes.length} code(s) pour « ${r.product} » ne seront plus jamais affichés. Copie-les maintenant.</span></div><div class="codes-out" style="margin-top:10px">${r.codes.map(c => html`<div>${c}</div>`)}</div><button class="btn soft sm" id="cp" style="margin-top:10px">${icon('copy')} Copier les codes</button>`);
        out.querySelector('#cp').onclick = () => navigator.clipboard.writeText(r.codes.join('\n')).then(() => toast('Codes copiés.'));
      }, { errorEl: el.querySelector('.form-error') });
    };
    $$('[data-rv]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Révoquer le code', 'Ce code ne pourra plus être utilisé.', { ok: 'Révoquer', danger: true })) busy(b, async () => { await post(`/admin/codes/${b.dataset.rv}/revoke`); reload(); }); });
  },

  async comptes(el) {
    mount(el, html`<div class="searchbar">${icon('search')}<input class="input" id="q" type="search" placeholder="Nom d'utilisatrice, e-mail ou nom" aria-label="Rechercher un compte"></div><div id="res" class="section"></div>`);
    const res = el.querySelector('#res');
    const load = async q => {
      const { users } = await get(`/admin/users?q=${encodeURIComponent(q)}`);
      mount(res, users.length ? html`<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Compte</th><th>E-mail</th><th>Inscription</th><th></th></tr></thead><tbody>${users.map(u => html`<tr><td><b>@${u.username}</b>${u.role === 'owner' ? html` <span class="tag">Propriétaire</span>` : ''}<br><span class="tiny muted">${u.first_name} ${u.last_name}</span></td><td class="small">${u.email}</td><td class="small">${fmtDate(u.created_at)}</td><td><button class="btn soft sm" data-u="${u.id}">Gérer</button></td></tr>`)}</tbody></table></div></div>` : state('empty', { title: 'Aucun compte' }));
      $$('[data-u]', res).forEach(b => b.onclick = () => userModal(Number(b.dataset.u), () => load(q)));
    };
    let t; el.querySelector('#q').oninput = e => { clearTimeout(t); t = setTimeout(() => load(e.target.value.trim()), 250); };
    await load('');
  },

  async signalements(el, reload) {
    const { reports } = await get('/admin/reports');
    mount(el, reports.length ? html`<div class="stack">${reports.map(r => html`<div class="card pad stack" style="gap:6px;${r.status === 'open' ? '' : 'opacity:.6'}">
      <div class="row between"><span class="tag ${r.status === 'open' ? 'warn' : 'neutral'}">${{ message: 'Message', user: 'Profil', moodboard: 'Moodboard' }[r.type]} · ${r.status === 'open' ? 'Ouvert' : 'Traité'}</span><span class="tiny muted">${fmtDate(r.date)} · par @${r.reporter || '—'}</span></div>
      <p class="small" style="margin:0"><b>Motif :</b> ${r.reason}</p>
      ${r.target ? html`<p class="small muted" style="margin:0">${r.target.author ? `@${r.target.author}` : ''}${r.target.text ? ` — « ${r.target.text} »` : ''}${r.target.hidden ? ' (masqué)' : ''}</p>` : html`<p class="small muted" style="margin:0">Contenu supprimé.</p>`}
      <div class="row" style="gap:6px">${r.type === 'message' && r.target ? html`<button class="btn soft sm" data-hide="${r.targetId}" data-h="${r.target.hidden ? 0 : 1}">${r.target.hidden ? 'Rétablir le message' : 'Masquer le message'}</button>` : ''}
        ${r.type === 'moodboard' && r.target && !r.target.hidden ? html`<button class="btn soft sm" data-unpub="${r.targetId}">Rendre le moodboard privé</button>` : ''}
        ${r.status === 'open' ? html`<button class="btn ghost sm" data-close-r="${r.id}">Marquer comme traité</button>` : ''}</div></div>`)}</div>` : state('empty', { title: 'Aucun signalement' }));
    $$('[data-hide]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/admin/messages/${b.dataset.hide}/hide`, { hidden: b.dataset.h === '1' }); reload(); }));
    $$('[data-unpub]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/admin/moodboards/${b.dataset.unpub}/unpublish`); reload(); }));
    $$('[data-close-r]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/admin/reports/${b.dataset.closeR}/close`); reload(); }));
  },

  async livre(el, reload) {
    const { meta, chapters, source } = await get('/admin/book');
    const chForm = (c = {}) => html`<div class="grid g2"><label class="field">Partie<input class="input" name="part" maxlength="120" value="${c.part || ''}" list="parts"></label><label class="field">Sur-titre <span class="hint">ex. Chapitre 4</span><input class="input" name="kicker" maxlength="60" value="${c.kicker || ''}"></label></div>
      <label class="field">Titre du chapitre<input class="input" name="title" required maxlength="200" value="${c.title || ''}"></label>
      <datalist id="parts">${(meta.parts || []).map(p => html`<option value="${p}">`)}</datalist>
      <label class="field">Texte du chapitre <span class="hint">colle le texte exact du manuscrit. Sépare les pages par une ligne contenant uniquement ---. Citation : ligne commençant par « > ». Italique : *texte*.</span>
        <textarea class="input" name="text" required style="min-height:320px;font-family:var(--serif);font-size:17px">${(c.pages || []).join('\n\n---\n\n')}</textarea></label>
      <label class="check"><input type="checkbox" name="free" ${c.is_free ? 'checked' : ''}> Chapitre offert (lisible sans achat)</label>`;
    const chBody = f => ({ part: f.part.value, kicker: f.kicker.value, title: f.title.value, text: f.text.value, free: f.free.checked });
    mount(el, html`<div class="grid g2" style="align-items:start">
      <form class="card pad stack" id="meta"><h3>Informations du livre</h3>
        <label class="field">Titre<input class="input" name="title" value="${meta.title || ''}"></label><label class="field">Autrice<input class="input" name="author" value="${meta.author || ''}"></label>
        <label class="field">Accroche<textarea class="input" name="tagline">${meta.tagline || ''}</textarea></label>
        <label class="field">Titre de la présentation<input class="input" name="presentationTitle" value="${meta.presentationTitle || ''}"></label>
        <label class="field">Présentation<textarea class="input" name="presentation">${meta.presentation || ''}</textarea></label>
        <label class="field">Citation<input class="input" name="quote" value="${meta.quote || ''}"></label>
        <label class="field">Parties <span class="hint">une par ligne</span><textarea class="input" name="parts">${(meta.parts || []).join('\n')}</textarea></label>
        <div class="form-error" hidden></div><button class="btn" style="align-self:flex-start">Enregistrer</button></form>
      <div class="stack">
        <div class="card pad stack"><h3>Couverture officielle</h3><p class="small muted" style="margin:0">${meta.coverUploadId ? 'Couverture importée ✓' : 'Couverture officielle du livre affichée par défaut. Tu peux la remplacer.'}</p><label class="btn soft sm" style="align-self:flex-start">${icon('image')} Importer la couverture<input type="file" id="cover" accept="image/jpeg,image/png,image/webp" hidden></label></div>
        <div class="card pad stack"><h3>Version PDF (facultative)</h3><p class="small muted" style="margin:0">${meta.pdfUploadId ? 'PDF importé ✓ — téléchargeable uniquement par les personnes ayant acheté le livre.' : 'Aucun PDF.'}</p>
          <div class="row"><label class="btn soft sm">${icon('download')} Importer un PDF<input type="file" id="pdf" accept="application/pdf" hidden></label>${meta.pdfUploadId ? html`<button class="btn ghost sm" id="rmpdf">Retirer le PDF</button>` : ''}</div></div>
      </div></div>
      <div class="card pad stack section"><h3>Manuscrit complet</h3>
        <p class="small" style="margin:0">${source === 'manuscrit' ? html`<span class="tag ok">Manuscrit complet en ligne</span>` : source === 'admin' ? html`<span class="tag neutral">Chapitres modifiés manuellement</span>` : html`<span class="tag warn">Seul l'extrait gratuit est en ligne</span>`}</p>
        <p class="small muted" style="margin:0">Importe le fichier <b>book.json</b> du livre : les ${meta.chapterCount || 24} chapitres, l'avant-propos, les mots de fin et les remerciements sont mis en page automatiquement, sans modifier le texte. L'avant-propos et le chapitre 1 restent offerts. Le texte payant n'est envoyé qu'aux lectrices ayant l'accès.</p>
        <label class="btn soft sm" style="align-self:flex-start">${icon('book')} Importer le manuscrit (book.json)<input type="file" id="manus" accept="application/json,.json" hidden></label></div>
      <div class="row between section"><h3>Chapitres (${chapters.length})</h3><button class="btn sm" id="addch">${icon('plus')} Ajouter un chapitre</button></div>
      <div class="notice info" style="margin-bottom:10px">${icon('info')}<span>Le texte est affiché exactement tel que tu le saisis : aucune modification, aucun ajout automatique.</span></div>
      <div class="card">${chapters.map((c, i) => html`<div class="person" style="border-bottom:1px solid var(--ligne);justify-content:space-between"><span><span class="n">${c.kicker ? c.kicker + ' · ' : ''}${c.title}</span><br><span class="u">${c.part || 'Sans partie'} · ${c.pages.length} page(s)${c.is_free ? ' · offert' : ''}</span></span>
        <div class="row" style="gap:4px"><button class="iconbtn" data-mv="${c.id}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Monter">↑</button><button class="iconbtn" data-mv="${c.id}" data-d="1" ${i < chapters.length - 1 ? '' : 'disabled'} aria-label="Descendre">↓</button><button class="btn soft sm" data-ed="${c.id}">Modifier</button><button class="iconbtn" data-rm="${c.id}" aria-label="Supprimer">${icon('trash')}</button></div></div>`)}</div>`);
    el.querySelector('#meta').onsubmit = e => { e.preventDefault(); const d = formData(e.target); d.parts = lines(d.parts); busy(e.submitter, async () => { await put('/admin/book', d); toast('Enregistré.', 'ok'); }, { errorEl: e.target.querySelector('.form-error') }); };
    const up = (inp, url) => inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); toast('Envoi…'); try { await upload(url, fd); toast('Fichier importé.', 'ok'); reload(); } catch (er) { toast(er.message, 'err'); } };
    el.querySelector('#manus').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      let blocks; try { blocks = JSON.parse(await f.text()); } catch { return toast('Ce fichier n\'est pas un JSON valide.', 'err'); }
      if (!await confirmDialog('Importer le manuscrit', 'Les chapitres actuels seront remplacés par ceux du manuscrit, et la progression de lecture remise à zéro.', { ok: 'Importer' })) return;
      try { const r = await post('/admin/book/import', { blocks }); toast(`Manuscrit importé : ${r.chapters} chapitres, ${r.pages} pages.`, 'ok'); reload(); } catch (er) { toast(er.message, 'err'); }
    };
    up(el.querySelector('#cover'), '/admin/book/cover'); up(el.querySelector('#pdf'), '/admin/book/pdf');
    el.querySelector('#rmpdf')?.addEventListener('click', e => busy(e.currentTarget, async () => { await del('/admin/book/pdf'); reload(); }));
    el.querySelector('#addch').onclick = () => formModal('Nouveau chapitre', chForm(), async f => { await post('/admin/book/chapters', chBody(f)); reload(); });
    $$('[data-ed]', el).forEach(b => b.onclick = () => { const c = chapters.find(x => String(x.id) === b.dataset.ed); formModal(`Modifier : ${c.title}`, chForm(c), async f => { await patch(`/admin/book/chapters/${c.id}`, chBody(f)); reload(); }); });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer le chapitre', 'Le chapitre sera supprimé de l\'application.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/book/chapters/${b.dataset.rm}`); reload(); }); });
    $$('[data-mv]', el).forEach(b => b.onclick = () => busy(b, async () => {
      const order = chapters.map(c => c.id); const i = order.indexOf(Number(b.dataset.mv)); const j = i + Number(b.dataset.d);
      [order[i], order[j]] = [order[j], order[i]];
      for (const [pos, id] of order.entries()) await patch(`/admin/book/chapters/${id}`, { position: pos });
      reload();
    }));
  },

  async recettes(el, reload) {
    const { recipes, categories } = await get('/admin/recipes');
    let q = '';
    const form = (r = {}) => html`<div class="notice warn">${icon('alert')}<span>Le contenu culinaire ne doit pas être modifié sans ta validation : chaque enregistrement est journalisé.</span></div>
      <div class="grid g2"><label class="field">Titre<input class="input" name="title" required value="${r.title || ''}"></label><label class="field">Catégorie<select class="input" name="category">${categories.map(c => html`<option ${r.category === c ? 'selected' : ''}>${c}</option>`)}</select></label>
      <label class="field">Origine<input class="input" name="origin" value="${r.origin || ''}"></label><label class="field">Difficulté<input class="input" name="difficulty" value="${r.difficulty || ''}"></label>
      <label class="field">Portions de base<input class="input" type="number" name="servings" min="1" max="24" value="${r.servings || 2}"></label><label class="field">Unité des portions <span class="hint">vide = personnes</span><input class="input" name="servingLabel" value="${r.servingLabel || ''}"></label>
      <label class="field">Préparation (texte)<input class="input" name="prepText" value="${r.prepText || ''}"></label><label class="field">Préparation (minutes)<input class="input" type="number" name="prepMin" min="0" value="${r.prepMin || 0}"></label>
      <label class="field">Cuisson (texte)<input class="input" name="cookText" value="${r.cookText || ''}"></label><label class="field">Cuisson (minutes)<input class="input" type="number" name="cookMin" min="0" value="${r.cookMin || 0}"></label>
      <label class="field">Repos (texte)<input class="input" name="restText" value="${r.restText || ''}"></label><label class="field">Repos (minutes)<input class="input" type="number" name="restMin" min="0" value="${r.restMin || 0}"></label></div>
      <label class="field">Description<textarea class="input" name="description">${r.description || ''}</textarea></label>
      <label class="field">Ingrédients <span class="hint">un par ligne ; section : [Nom de section] au début de la ligne</span><textarea class="input" name="ingredientLines" style="min-height:180px">${(r.ingredientLines || []).join('\n')}</textarea></label>
      <label class="field">Étapes <span class="hint">une par ligne ; section : [Nom de section] au début de la ligne</span><textarea class="input" name="steps" style="min-height:180px">${(r.steps || []).map(s => (s.group ? `[${s.group}] ` : '') + s.text).join('\n')}</textarea></label>
      <label class="field">Ustensiles <span class="hint">un par ligne</span><textarea class="input" name="utensils">${(r.utensils || []).join('\n')}</textarea></label>
      <label class="field">Présentation<textarea class="input" name="presentation">${r.presentation || ''}</textarea></label><label class="field">Conseils<textarea class="input" name="tips">${r.tips || ''}</textarea></label>
      <label class="field">Allergènes <span class="hint">un par ligne</span><textarea class="input" name="allergens">${(r.allergens || []).join('\n')}</textarea></label>
      <fieldset class="field" style="border:1px solid var(--ligne);border-radius:14px;padding:12px"><legend class="small">Valeurs nutritionnelles vérifiées (par portion) — laisser vide pour l'estimation automatique</legend>
        <div class="grid g4">${['kcal', 'protein', 'carbs', 'fat'].map(k => html`<label class="field">${{ kcal: 'kcal', protein: 'Protéines (g)', carbs: 'Glucides (g)', fat: 'Lipides (g)' }[k]}<input class="input" type="number" min="0" step="0.1" name="n_${k}" value="${r.nutritionOverride?.[k] ?? ''}"></label>`)}</div></fieldset>
      ${yes('published', r.published ?? false)}`;
    const body = f => {
      const d = formData(f);
      const steps = lines(d.steps).map(l => { const m = l.match(/^\[(.+?)\]\s*(.*)$/); return m ? { group: m[1], text: m[2] } : { group: null, text: l }; });
      const n = ['kcal', 'protein', 'carbs', 'fat'].map(k => d[`n_${k}`]);
      return { title: d.title, category: d.category, origin: d.origin, difficulty: d.difficulty, servings: Number(d.servings), servingLabel: d.servingLabel, prepText: d.prepText, cookText: d.cookText, restText: d.restText, prepMin: d.prepMin, cookMin: d.cookMin, restMin: d.restMin, description: d.description, presentation: d.presentation, tips: d.tips,
        ingredientLines: lines(d.ingredientLines), steps, utensils: lines(d.utensils), allergens: lines(d.allergens), published: f.published.checked,
        nutritionOverride: n.every(x => x !== '') ? { kcal: n[0], protein: n[1], carbs: n[2], fat: n[3] } : null };
    };
    const draw = () => {
      const list = recipes.filter(r => !q || r.title.toLowerCase().includes(q));
      mount(el, html`<div class="row between" style="margin-bottom:12px"><div class="searchbar" style="flex:1">${icon('search')}<input class="input" id="q" type="search" value="${q}" placeholder="Rechercher" aria-label="Rechercher"></div><button class="btn sm" id="new">${icon('plus')} Nouvelle recette</button></div>
        <p class="small muted">${recipes.length} recettes · ${recipes.filter(r => r.published).length} publiées</p>
        <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th></th><th>Recette</th><th>Catégorie</th><th>Statut</th><th></th></tr></thead><tbody>${list.map(r => html`<tr>
          <td style="width:64px">${r.image ? html`<img src="${r.image}" alt="" style="width:56px;height:42px;object-fit:cover;border-radius:8px" loading="lazy">` : ''}</td><td><b>${r.title}</b><br><span class="tiny muted">${r.servings} ${r.servingLabel || 'pers.'}</span></td><td class="small">${r.category}</td>
          <td><span class="tag ${r.published ? 'ok' : 'neutral'}">${r.published ? 'Publiée' : 'Masquée'}</span></td>
          <td><div class="row" style="gap:4px"><button class="btn soft sm" data-ed="${r.slug}">Modifier</button><label class="iconbtn" title="Changer la photo" aria-label="Changer la photo">${icon('image')}<input type="file" data-img="${r.slug}" accept="image/jpeg,image/png,image/webp" hidden></label><button class="iconbtn" data-rm="${r.slug}" aria-label="Supprimer">${icon('trash')}</button></div></td></tr>`)}</tbody></table></div></div>`);
      el.querySelector('#q').oninput = e => { q = e.target.value.toLowerCase(); const pos = e.target.selectionStart; draw(); const i = el.querySelector('#q'); i.focus(); i.setSelectionRange(pos, pos); };
      el.querySelector('#new').onclick = () => formModal('Nouvelle recette', form(), async f => { await post('/admin/recipes', body(f)); reload(); });
      $$('[data-ed]', el).forEach(b => b.onclick = () => { const r = recipes.find(x => x.slug === b.dataset.ed); formModal(`Modifier : ${r.title}`, form(r), async f => { await put(`/admin/recipes/${r.slug}`, body(f)); reload(); }); });
      $$('[data-img]', el).forEach(inp => inp.onchange = async () => { const fd = new FormData(); fd.append('file', inp.files[0]); try { await upload(`/admin/recipes/${inp.dataset.img}/image`, fd); toast('Photo mise à jour.', 'ok'); reload(); } catch (er) { toast(er.message, 'err'); } });
      $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer la recette', 'Préfère « masquer » si tu veux pouvoir la republier. La suppression est définitive.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/recipes/${b.dataset.rm}`); reload(); }); });
    };
    draw();
  },

  async exercices(el, reload) {
    const { exercises } = await get('/admin/exercises');
    mount(el, html`<div class="notice info" style="margin-bottom:12px">${icon('info')}<span>Chaque exercice est démontré par une animation. Importe une vraie vidéo (MP4, 80 Mo max.) pour la remplacer : elle s'affichera automatiquement sur la fiche et dans les séances.</span></div>
      <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Exercice</th><th>Groupe</th><th>Vidéo</th><th>Statut</th><th></th></tr></thead><tbody>${exercises.map(e => html`<tr>
        <td><b>${e.name}</b><br><span class="tiny muted">${e.id}</span></td><td class="small">${e.group}</td><td>${e.video ? html`<span class="tag ok">Vidéo</span>` : html`<span class="tag neutral">Animation</span>`}</td><td><span class="tag ${e.published ? 'ok' : 'neutral'}">${e.published ? 'Publié' : 'Masqué'}</span></td>
        <td><div class="row" style="gap:4px"><button class="btn soft sm" data-ed="${e.id}">Modifier</button><label class="btn ghost sm">${icon('play')} Vidéo<input type="file" data-vid="${e.id}" accept="video/mp4,video/quicktime,video/webm" hidden></label>${e.video ? html`<button class="iconbtn" data-rmv="${e.id}" aria-label="Retirer la vidéo">${icon('trash')}</button>` : ''}</div></td></tr>`)}</tbody></table></div></div>`);
    $$('[data-ed]', el).forEach(b => b.onclick = () => {
      const e = exercises.find(x => x.id === b.dataset.ed);
      formModal(`Modifier : ${e.name}`, html`<label class="field">Nom<input class="input" name="name" value="${e.name}"></label><label class="field">Muscles<input class="input" name="muscles" value="${e.muscles}"></label>
        <label class="field">Description<textarea class="input" name="description">${e.description}</textarea></label><label class="field">Volume conseillé<input class="input" name="reps" value="${e.reps}"></label>
        <label class="field">Niveau<select class="input" name="level">${[['debutante', 'Débutante'], ['intermediaire', 'Intermédiaire'], ['avancee', 'Avancée']].map(([k, l]) => html`<option value="${k}" ${e.level === k ? 'selected' : ''}>${l}</option>`)}</select></label>
        <label class="field">Consignes <span class="hint">une par ligne</span><textarea class="input" name="cues">${e.cues.join('\n')}</textarea></label><label class="field">Erreurs fréquentes <span class="hint">une par ligne</span><textarea class="input" name="mistakes">${e.mistakes.join('\n')}</textarea></label>
        <label class="field">Variante plus facile<input class="input" name="easier" value="${e.easier}"></label><label class="field">Variante plus difficile<input class="input" name="harder" value="${e.harder}"></label>${yes('published', e.published)}`,
      async f => { const d = formData(f); await put(`/admin/exercises/${e.id}`, { ...d, cues: lines(d.cues), mistakes: lines(d.mistakes), published: f.published.checked }); reload(); });
    });
    $$('[data-vid]', el).forEach(inp => inp.onchange = async () => { const f = inp.files[0]; if (!f) return; if (f.size > 80 * 1024 * 1024) return toast('La vidéo dépasse 80 Mo.', 'err'); const fd = new FormData(); fd.append('file', f); toast('Envoi de la vidéo…'); try { await upload(`/admin/exercises/${inp.dataset.vid}/video`, fd); toast('Vidéo importée.', 'ok'); reload(); } catch (er) { toast(er.message, 'err'); } });
    $$('[data-rmv]', el).forEach(b => b.onclick = () => busy(b, async () => { await del(`/admin/exercises/${b.dataset.rmv}/video`); reload(); }));
  },

  async seances(el, reload) {
    const [{ sessions }, { exercises }] = await Promise.all([get('/admin/sessions'), get('/admin/exercises')]);
    const names = Object.fromEntries(exercises.map(e => [e.id, e.name]));
    mount(el, html`<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Séance</th><th>Lieu</th><th>Durée</th><th>Statut</th><th></th></tr></thead><tbody>${sessions.map(s => html`<tr><td><b>${s.name}</b><br><span class="tiny muted">${s.exercises.map(x => names[x.id] || x.id).join(' · ')}</span></td><td class="small">${s.place === 'home' ? 'Maison' : 'Salle'}</td><td class="small">${s.duration} min</td><td><span class="tag ${s.published ? 'ok' : 'neutral'}">${s.published ? 'Publiée' : 'Masquée'}</span></td><td><button class="btn soft sm" data-ed="${s.id}">Modifier</button></td></tr>`)}</tbody></table></div></div>`);
    $$('[data-ed]', el).forEach(b => b.onclick = () => {
      const s = sessions.find(x => x.id === b.dataset.ed);
      formModal(`Modifier : ${s.name}`, html`<label class="field">Nom<input class="input" name="name" value="${s.name}"></label><label class="field">Objectif<textarea class="input" name="goal">${s.goal}</textarea></label>
        <div class="grid g2"><label class="field">Ciblage<input class="input" name="group" value="${s.group}"></label><label class="field">Durée (min)<input class="input" type="number" name="duration" min="10" max="120" value="${s.duration}"></label></div>
        <label class="field">Exercices <span class="hint">une ligne par exercice : identifiant | séries | répétitions | repos (s) | note</span><textarea class="input" name="ex" style="min-height:200px;font-family:ui-monospace,monospace;font-size:13px">${s.exercises.map(x => [x.id, x.sets, x.reps, x.rest, x.note || ''].join(' | ')).join('\n')}</textarea></label>
        <details><summary class="small">Identifiants disponibles</summary><p class="tiny muted">${exercises.map(e => `${e.id} (${e.name})`).join(' · ')}</p></details>${yes('published', s.published)}`,
      async f => {
        const ex = lines(f.ex.value).map(l => { const [id, sets, reps, rest, note] = l.split('|').map(x => x.trim()); return { id, sets: Number(sets), reps, rest: Number(rest), note: note || undefined }; });
        await put(`/admin/sessions/${s.id}`, { name: f.name.value, goal: f.goal.value, group: f.group.value, duration: Number(f.duration.value), exercises: ex, published: f.published.checked }); reload();
      });
    });
  },

  async beauty(el, reload) {
    const { sections, items } = await get('/admin/beauty');
    const form = (it = {}) => html`<label class="field">Section<select class="input" name="section" id="sec">${Object.entries(sections).map(([k, s]) => html`<option value="${k}" ${it.section === k ? 'selected' : ''}>${s.label}</option>`)}</select></label>
      <label class="field" id="catf">Catégorie<select class="input" name="category"></select></label>
      <label class="field">Titre<input class="input" name="title" maxlength="120" value="${it.title || ''}"></label><label class="field">Description<textarea class="input" name="description" maxlength="1000">${it.description || ''}</textarea></label>
      <label class="field">Adresse (spots)<input class="input" name="location" maxlength="200" value="${it.location || ''}"></label><label class="field">Lien (https://…)<input class="input" name="link" maxlength="300" value="${it.link || ''}"></label>
      <label class="field">Crédit photo<input class="input" name="credit" maxlength="200" value="${it.credit || ''}"><span class="hint">N'utilise que des images dont tu possèdes les droits ou une autorisation (les images Pinterest ne sont pas libres de droits).</span></label>
      <label class="field">Photo${it.image ? ' (laisser vide pour garder l\'actuelle)' : ''}<input class="input" type="file" name="file" accept="image/jpeg,image/png,image/webp"></label>${yes('published', it.published ?? true)}`;
    const wire = (it = {}) => {
      const m = document.querySelector('.modal'); const sec = m.querySelector('#sec'); const cat = m.querySelector('[name=category]');
      const fill = () => { const c = sections[sec.value].categories; m.querySelector('#catf').hidden = !c; mount(cat, c ? html`${Object.entries(c).map(([k, l]) => html`<option value="${k}" ${it.category === k ? 'selected' : ''}>${l}</option>`)}` : html`<option value=""></option>`); };
      sec.onchange = fill; fill();
    };
    const fd = f => { const d = new FormData(f); d.set('published', f.published.checked ? '1' : '0'); if (!f.file.files.length) d.delete('file'); return d; };
    mount(el, html`<div class="row between" style="margin-bottom:12px"><p class="small muted" style="margin:0">Trois rubriques fixes : Spots, Onglerie (French, Carré, Arrondie, Amande, Pointue), Coiffures (Tresses africaines, Tissage).</p><button class="btn sm" id="new">${icon('plus')} Ajouter</button></div>
      ${items.length ? html`<div class="grid g4">${items.map(i => html`<div class="card tile"><div class="ph">${i.image ? html`<img src="${i.image}" alt="" loading="lazy">` : ''}</div><div class="body"><span class="tiny muted">${sections[i.section].label}${i.category ? ' · ' + sections[i.section].categories[i.category] : ''}</span><b>${i.title || '(sans titre)'}</b>
        <span class="tag ${i.published ? 'ok' : 'neutral'}" style="align-self:flex-start">${i.published ? 'Publié' : 'Masqué'}</span><div class="row" style="gap:4px"><button class="btn soft sm" data-ed="${i.id}">Modifier</button><button class="iconbtn" data-rm="${i.id}" aria-label="Supprimer">${icon('trash')}</button></div></div></div>`)}</div>` : state('empty', { title: 'Aucune publication' })}`);
    el.querySelector('#new').onclick = () => { formModal('Ajouter à Beauty', form(), async f => { await upload('/admin/beauty', fd(f)); reload(); }); wire(); };
    $$('[data-ed]', el).forEach(b => b.onclick = () => { const it = items.find(x => String(x.id) === b.dataset.ed); formModal('Modifier', form(it), async f => { await upload(`/admin/beauty/${it.id}`, fd(f), 'PATCH'); reload(); }); wire(it); });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer', 'Cette publication sera supprimée.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/beauty/${b.dataset.rm}`); reload(); }); });
  },

  async inspo(el, reload) {
    const { items } = await get('/admin/inspo');
    const form = (it = {}) => html`<label class="field">Titre<input class="input" name="title" maxlength="120" value="${it.title || ''}"></label><label class="field">Thème<input class="input" name="theme" maxlength="60" value="${it.theme || ''}" list="themes"><datalist id="themes">${['Poses', 'Outfits', 'Idées de stories', 'Ongles', 'Coiffures', 'Maquillage', 'Lifestyle'].map(t => html`<option value="${t}">`)}</datalist></label>
      <label class="field">Description<textarea class="input" name="description" maxlength="1000">${it.description || ''}</textarea></label>
      <label class="field">Crédit<input class="input" name="credit" maxlength="200" value="${it.credit || ''}"><span class="hint">Uniquement des images libres de droits ou dont tu as l'autorisation.</span></label>
      <label class="field">Image${it.image ? ' (laisser vide pour garder l\'actuelle)' : ''}<input class="input" type="file" name="file" accept="image/jpeg,image/png,image/webp" ${it.id ? '' : 'required'}></label>${yes('published', it.published ?? true)}`;
    const fd = f => { const d = new FormData(f); d.set('published', f.published.checked ? '1' : '0'); if (!f.file.files.length) d.delete('file'); return d; };
    mount(el, html`<div class="row between" style="margin-bottom:12px"><p class="small muted" style="margin:0">Bibliothèque éditoriale visible par toutes les membres, qui peuvent l'ajouter à leurs moodboards.</p><button class="btn sm" id="new">${icon('plus')} Ajouter</button></div>
      ${items.length ? html`<div class="grid g4">${items.map(i => html`<div class="card tile"><div class="ph">${i.image ? html`<img src="${i.image}" alt="" loading="lazy">` : ''}</div><div class="body"><b>${i.title || '(sans titre)'}</b><span class="tag ${i.published ? 'ok' : 'neutral'}" style="align-self:flex-start">${i.published ? 'Publiée' : 'Masquée'}</span>
        <div class="row" style="gap:4px"><button class="btn soft sm" data-ed="${i.id}">Modifier</button><button class="iconbtn" data-rm="${i.id}" aria-label="Supprimer">${icon('trash')}</button></div></div></div>`)}</div>` : state('empty', { title: 'Aucune inspiration' })}`);
    el.querySelector('#new').onclick = () => formModal('Nouvelle inspiration', form(), async f => { await upload('/admin/inspo', fd(f)); reload(); });
    $$('[data-ed]', el).forEach(b => b.onclick = () => { const it = items.find(x => String(x.id) === b.dataset.ed); formModal('Modifier', form(it), async f => { await upload(`/admin/inspo/${it.id}`, fd(f), 'PATCH'); reload(); }); });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer', 'Elle sera aussi retirée des moodboards.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/inspo/${b.dataset.rm}`); reload(); }); });
  },

  async communautes(el, reload) {
    const { communities } = await get('/admin/communities');
    const form = (c = {}) => html`<div class="grid g2"><label class="field">Pays<input class="input" name="country" required maxlength="60" value="${c.country || ''}"></label><label class="field">Drapeau (émoji)<input class="input" name="flag" maxlength="8" value="${c.flag || ''}"></label></div>
      <label class="field">Nom affiché<input class="input" name="name" required maxlength="80" value="${c.name || ''}"></label><label class="field">Description<textarea class="input" name="description" maxlength="500">${c.description || ''}</textarea></label>
      <p class="tiny muted" style="margin:0">Une seule communauté par pays (sans tenir compte des majuscules ni des espaces).</p>`;
    mount(el, html`<div class="row" style="justify-content:flex-end;margin-bottom:12px"><button class="btn sm" id="new">${icon('plus')} Nouvelle communauté</button></div>
      <div class="card">${communities.map(c => html`<div class="person" style="border-bottom:1px solid var(--ligne);justify-content:space-between"><span>${c.cover ? html`<img src="${c.cover}" alt="" style="width:46px;height:46px;border-radius:12px;object-fit:cover;vertical-align:middle;margin-right:6px">` : ''}<span style="font-size:24px">${c.flag}</span> <span class="n">${c.name}</span> <span class="u">${c.country}</span></span><div class="row" style="gap:4px"><label class="btn ghost sm" title="Photo de couverture (ex. drapeau du pays)">${icon('camera')} Photo<input type="file" accept="image/jpeg,image/png,image/webp" data-cover="${c.id}" hidden></label>${c.cover ? html`<button class="btn ghost sm" data-uncover="${c.id}">Retirer la photo</button>` : ''}<button class="btn soft sm" data-ed="${c.id}">Modifier</button><button class="iconbtn" data-rm="${c.id}" aria-label="Supprimer">${icon('trash')}</button></div></div>`)}</div>`);
    $$('[data-cover]', el).forEach(inp => inp.onchange = () => { const f = inp.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); busy(inp.parentElement, async () => { await upload(`/admin/communities/${inp.dataset.cover}/cover`, fd); toast('Photo de couverture mise à jour.', 'ok'); reload(); }); });
    $$('[data-uncover]', el).forEach(b => b.onclick = () => busy(b, async () => { await del(`/admin/communities/${b.dataset.uncover}/cover`); reload(); }));
    el.querySelector('#new').onclick = () => formModal('Nouvelle communauté', form(), async f => { await post('/admin/communities', formData(f)); reload(); }, { wide: false });
    $$('[data-ed]', el).forEach(b => b.onclick = () => { const c = communities.find(x => String(x.id) === b.dataset.ed); formModal('Modifier', form(c), async f => { await patch(`/admin/communities/${c.id}`, formData(f)); reload(); }, { wide: false }); });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer la communauté', 'Tous ses messages seront supprimés.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/communities/${b.dataset.rm}`); reload(); }); });
  },

  async musique(el, reload) {
    const [{ songs: allSongs }, auto, pub] = await Promise.all([get('/admin/songs'), get('/admin/music/autofill'), get('/music')]);
    const cur = sessionStorage.getItem('gs-adm-artist') || '';
    const songs = cur ? allSongs.filter(x => x.artist === cur) : allSongs;
    const form = (x = {}) => html`<div class="grid g2"><label class="field">Titre<input class="input" name="title" required maxlength="120" value="${x.title || ''}"></label><label class="field">Artiste<input class="input" name="artist" required maxlength="120" value="${x.artist || ''}"></label></div>
      <div class="grid g2"><label class="field">Album<input class="input" name="album" maxlength="120" value="${x.album || ''}"></label><label class="field">Année<input class="input" name="year" type="number" min="1900" max="2100" value="${x.year || ''}"></label></div>
      <label class="field">Catégorie <span class="hint">ex. Confiance en soi, Pour ta séance, Chill</span><input class="input" name="category" maxlength="60" value="${x.category || ''}"></label>
      <label class="field">Lien de la vidéo YouTube officielle<input class="input" name="youtube" placeholder="https://www.youtube.com/watch?v=…" value="${x.youtubeId ? `https://www.youtube.com/watch?v=${x.youtubeId}` : ''}"><span class="hint">Choisis une vidéo de la chaîne officielle de l'artiste ou de sa maison de disques (Vevo, label), pas un compte de fan.</span></label>
      <label class="field">Présentation en français<textarea class="input" name="aboutFr" rows="5" maxlength="4000">${x.about?.fr || ''}</textarea></label>
      <label class="field">Présentation en anglais<textarea class="input" name="aboutEn" rows="5" maxlength="4000">${x.about?.en || ''}</textarea></label>
      <label class="field">Présentation en espagnol<textarea class="input" name="aboutEs" rows="5" maxlength="4000">${x.about?.es || ''}</textarea></label>
      <p class="tiny muted" style="margin:0">Écris l'histoire et le message de la chanson avec tes mots. Ne recopie pas les paroles ni leur traduction : elles appartiennent aux artistes.</p>
      <label class="check"><input type="checkbox" name="explicit" ${x.explicit ? 'checked' : ''}> Contenu explicite</label>
      <label class="check"><input type="checkbox" name="published" ${x.published !== false ? 'checked' : ''}> Publiée</label>`;
    const data = f => { const d = formData(f); d.explicit = f.explicit.checked; d.published = f.published.checked; return d; };
    mount(el, html`<div class="card pad stack" style="margin-bottom:16px"><h3>Remplissage automatique</h3>
        ${auto.hasKey ? html`<p class="small muted" style="margin:0">Les vinyles se remplissent depuis les chaînes YouTube officielles des artistes : clips, audios et visualizers officiels uniquement, moitié anciennes et moitié récentes, les plus écoutées.</p>`
          : html`<div class="notice warn">${icon('alert')}<span>Ajoute la clé YouTube dans Render (variable <b>YOUTUBE_API_KEY</b>) pour activer le remplissage automatique.</span></div>`}
        ${auto.running ? html`<div class="notice info">${icon('clock')}<span>Remplissage en cours… <a href="#/admin/musique" id="refresh">Actualiser</a></span></div>` : ''}
        ${auto.log?.length ? html`<details ${auto.running ? 'open' : ''}><summary class="small" style="cursor:pointer;font-weight:600">Rapport${auto.finishedAt ? ` du ${new Date(auto.finishedAt).toLocaleString('fr-FR')}` : ''} (${auto.log.length} ligne${auto.log.length > 1 ? 's' : ''})</summary><ul class="small" style="margin:8px 0 0;padding-left:18px">${auto.log.map(l => html`<li>${l}</li>`)}</ul></details>` : ''}
        ${auto.hasKey ? html`<form class="row" id="addart" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="field" style="flex:1 1 180px;margin:0">Ajouter un artiste<input class="input" name="name" required maxlength="80" placeholder="Nom exact de l'artiste"></label>
          <label class="field" style="width:96px;margin:0">Chansons<input class="input" name="count" type="number" min="1" max="50" value="20"></label><button class="btn sm" ${auto.running ? 'disabled' : ''}>${icon('music')} Remplir</button></form>` : ''}
      </div>
      <div class="card pad stack" style="margin-bottom:16px"><h3>Vinyles (${pub.artists.length})</h3>
        ${pub.artists.map(a => html`<div class="row between" style="gap:8px"><span class="small"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${a.color};vertical-align:-1px;margin-right:6px"></span><b>${a.name}</b> · ${a.count} chanson${a.count > 1 ? 's' : ''}</span>
          <span class="row" style="gap:6px">${a.image ? html`<img src="${a.image}" alt="" style="width:38px;height:38px;border-radius:8px;object-fit:cover">` : ''}<label class="btn soft sm" style="cursor:pointer">Pochette<input type="file" accept="image/jpeg,image/png,image/webp" data-cov="${a.slug}" hidden></label><button class="btn ghost sm" data-bio="${a.slug}">Bio</button><a class="btn ghost sm" href="#/musique/artiste/${a.slug}">Voir</a><button class="iconbtn" data-rmart="${a.slug}" data-n="${a.name}" aria-label="Supprimer le vinyle">${icon('trash')}</button></span></div>`)}
      </div>
      <div class="row" style="justify-content:space-between;margin-bottom:12px;gap:8px;flex-wrap:wrap"><select class="input" id="fart" style="max-width:240px"><option value="">Toutes les chansons (${allSongs.length})</option>${[...new Set(allSongs.map(x => x.artist))].map(n => html`<option value="${n}" ${n === cur ? 'selected' : ''}>${n}</option>`)}</select>
        <button class="btn sm" id="new">${icon('plus')} Nouvelle chanson</button></div>
      <div class="card">${songs.length ? songs.map(x => html`<div class="person" style="border-bottom:1px solid var(--ligne);gap:12px;flex-wrap:wrap">
        <span style="width:56px;height:56px;flex:0 0 auto;border-radius:12px;overflow:hidden;background:linear-gradient(150deg,#A06275,#581F32);display:grid;place-items:center;color:#fff">${x.youtubeId ? html`<img src="https://i.ytimg.com/vi/${x.youtubeId}/hqdefault.jpg" alt="" style="width:100%;height:100%;object-fit:cover">` : icon('music', 'style="width:24px;height:24px"')}</span>
        <span style="flex:1;min-width:0"><span class="n">${x.title}</span><br><span class="u">${x.artist}${x.category ? ` · ${x.category}` : ''}</span><br>
          ${x.youtubeId ? html`<span class="tag ok">Vidéo ajoutée</span>` : html`<span class="tag warn">Lien YouTube à ajouter</span>`} ${x.published ? '' : html`<span class="tag neutral">Brouillon</span>`}</span>
        <span class="row" style="gap:6px;flex:1 1 100%;justify-content:flex-end"><a class="btn ghost sm" href="#/musique/${x.id}">Voir</a><button class="btn soft sm" data-ed="${x.id}">Modifier</button><button class="iconbtn" data-rm="${x.id}" aria-label="Supprimer">${icon('trash')}</button></span></div>`)
        : html`<div class="pad">${state('empty', { title: 'Aucune chanson' })}</div>`}</div>`);
    el.querySelector('#new').onclick = () => formModal('Nouvelle chanson', form(), async f => { await post('/admin/songs', data(f)); reload(); });
    el.querySelector('#fart').onchange = e => { sessionStorage.setItem('gs-adm-artist', e.target.value); reload(); };
    el.querySelector('#refresh')?.addEventListener('click', e => { e.preventDefault(); reload(); });
    el.querySelector('#addart')?.addEventListener('submit', e => { e.preventDefault(); const f = e.target; busy(e.submitter, async () => { await post('/admin/music/autofill', { name: f.name.value.trim(), count: Number(f.count.value) }); toast('Remplissage lancé. Actualise dans une minute.', 'ok'); reload(); }); });
    $$('[data-bio]', el).forEach(b => b.onclick = async () => {
      const { artist: x } = await get(`/admin/music/artist/${b.dataset.bio}`);
      formModal(`Biographie · ${x.name}`, html`<label class="field">Français<textarea class="input" name="bioFr" rows="5" maxlength="3000">${x.bio_fr}</textarea></label>
        <label class="field">Anglais<textarea class="input" name="bioEn" rows="5" maxlength="3000">${x.bio_en}</textarea></label>
        <label class="field">Espagnol<textarea class="input" name="bioEs" rows="5" maxlength="3000">${x.bio_es}</textarea></label>`, async f => { await patch(`/admin/music/artist/${x.slug}`, formData(f)); });
    });
    $$('[data-cov]', el).forEach(inp => inp.onchange = () => { const f = inp.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); toast('Envoi de la pochette…'); upload(`/admin/music/artist/${inp.dataset.cov}/cover`, fd).then(() => { toast('Pochette mise à jour.', 'ok'); reload(); }).catch(er => toast(er.message, 'err')); });
    $$('[data-rmart]', el).forEach(b => b.onclick = async () => { if (await confirmDialog(`Supprimer le vinyle ${b.dataset.n}`, 'Toutes ses chansons seront retirées de la section Musique.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/music/artist/${b.dataset.rmart}`); reload(); }); });
    if (auto.running) setTimeout(() => { if (el.isConnected && location.hash.startsWith('#/admin/musique')) reload(); }, 8000);
    $$('[data-ed]', el).forEach(b => b.onclick = () => { const x = songs.find(y => String(y.id) === b.dataset.ed); formModal('Modifier la chanson', form(x), async f => { await patch(`/admin/songs/${x.id}`, data(f)); reload(); }); });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (await confirmDialog('Supprimer la chanson', 'Elle disparaîtra de la section Musique.', { danger: true, ok: 'Supprimer' })) busy(b, async () => { await del(`/admin/songs/${b.dataset.rm}`); reload(); }); });
  },

  async reglages(el) {
    const s = await get('/admin/settings');
    mount(el, html`<form class="stack" id="f" style="max-width:640px">
      <div class="card pad stack"><h3>Contenus payants</h3><p class="small muted" style="margin:0">Décoche une rubrique pour la rendre gratuite pour toutes.</p>
        ${Object.entries(s.areas).map(([k, l]) => html`<label class="check"><input type="checkbox" name="pw_${k}" ${s.paywall[k] ? 'checked' : ''}> ${l} — payant</label>`)}</div>
      <div class="card pad stack"><h3>Wave</h3><label class="field">Numéro Wave de réception<input class="input" name="waveNumber" value="${s.waveNumber}"></label>
        <label class="check"><input type="checkbox" name="waveManual" ${s.waveManual ? 'checked' : ''}> Proposer le paiement Wave par transfert (validation manuelle)</label></div>
      <div class="card pad stack"><h3>Accueil</h3><label class="field">Message d'accueil (facultatif)<textarea class="input" name="intro" maxlength="1000">${s.home.intro || ''}</textarea></label></div>
      <div class="form-error" hidden></div><button class="btn" style="align-self:flex-start">Enregistrer</button></form>`);
    el.querySelector('#f').onsubmit = e => {
      e.preventDefault(); const f = e.target;
      busy(e.submitter, async () => {
        await put('/admin/settings', { paywall: Object.fromEntries(Object.keys(s.areas).map(k => [k, f[`pw_${k}`].checked])), waveNumber: f.waveNumber.value, waveManual: f.waveManual.checked, home: { intro: f.intro.value } });
        toast('Réglages enregistrés.', 'ok');
      }, { errorEl: f.querySelector('.form-error') });
    };
  },
};

async function userModal(id, after) {
  const { user: u, entitlements } = await get(`/admin/users/${id}`);
  const { areas } = await get('/admin/products');
  modal(`@${u.username}`, html`<div class="stack">
    <p class="small" style="margin:0">${u.first_name} ${u.last_name} · ${u.email}${u.phone ? ` · ${u.phone}` : ''}<br><span class="muted">Inscrite le ${fmtDate(u.created_at)}</span></p>
    <h3>Accès</h3>${entitlements.length ? html`<div class="table-wrap"><table class="table"><tbody>${entitlements.map(e => html`<tr><td class="small"><b>${e.area}</b><br><span class="tiny muted">${e.source} · appareil ${e.device}${e.expiresAt ? ` · expire le ${fmtDate(e.expiresAt)}` : ''}</span></td><td>${e.revoked ? html`<span class="tag neutral">Retiré</span>` : html`<div class="row" style="gap:4px"><button class="btn ghost sm" data-reset="${e.id}" title="Permet d'utiliser l'accès sur un nouvel appareil">Changer d'appareil</button><button class="btn ghost sm" data-revoke="${e.id}">Retirer</button></div>`}</td></tr>`)}</tbody></table></div>` : html`<p class="small muted" style="margin:0">Aucun accès.</p>`}
    <form class="row" id="g" style="align-items:flex-end"><label class="field" style="flex:1">Offrir un accès<select class="input" name="key">${Object.entries(areas).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label><button class="btn sm">Accorder</button></form>
    ${u.role !== 'owner' ? html`<button class="btn danger sm" id="delu" style="align-self:flex-start">Supprimer ce compte</button>` : ''}</div>`, {
    wide: true,
    onMount(el, close) {
      const again = () => { close(); after(); userModal(id, after); };
      $$('[data-reset]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/admin/entitlements/${b.dataset.reset}/reset-device`); toast('L\'accès sera lié au prochain appareil utilisé.'); again(); }));
      $$('[data-revoke]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/admin/entitlements/${b.dataset.revoke}/revoke`); again(); }));
      el.querySelector('#g').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { await post(`/admin/users/${id}/entitlements`, { key: e.target.key.value }); again(); }); };
      el.querySelector('#delu')?.addEventListener('click', async () => { close(); if (await confirmDialog('Supprimer le compte', `Le compte @${u.username} et toutes ses données seront supprimés définitivement.`, { danger: true, ok: 'Supprimer' })) { await del(`/admin/users/${id}`).catch(er => toast(er.message, 'err')); after(); } });
    },
  });
}

