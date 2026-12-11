import { html, mount, icon, state, toast, busy, fmtMoney, fmtDate, IN_IOS_APP } from '../ui.js';
import { get, post } from '../api.js';
import { store, pageHead, requireLogin, go } from '../app.js';

const BILLING = { one_time: 'paiement unique', monthly: '/ mois', yearly: '/ an' };
const PROVIDER = { stripe: 'Carte bancaire', wave: 'Wave', wave_manual: 'Wave (transfert)', code: 'Code d\'accès' };

function prices(p) {
  return html`${p.priceEur != null ? html`<span class="price">${fmtMoney(p.priceEur, 'EUR')}</span>` : ''}${p.priceXof != null ? html`<span class="${p.priceEur != null ? 'small muted' : 'price'}">${p.priceEur != null ? 'ou ' : ''}${fmtMoney(p.priceXof, 'XOF')}</span>` : ''}<span class="tiny muted">${BILLING[p.billing] || ''}</span>`;
}

// Règles App Store (3.1.1) : dans l'app iOS, les contenus numériques ne peuvent pas être vendus par un autre moyen
// que l'achat intégré d'Apple, ni débloqués par code. Ces écrans sont donc remplacés par un message dans l'app iOS.
function iosNotice(view, title) {
  mount(view, html`<div class="wrap narrow">${pageHead(title, { back: '#/' })}<div class="notice info">${icon('info')}<span>Les achats ne sont pas disponibles dans l'application iOS pour le moment. Les accès déjà associés à ton compte sont bien disponibles ici.</span></div></div>`);
}

export async function home(view) {
  if (IN_IOS_APP) return iosNotice(view, 'Offres');
  const shop = await get('/shop');
  const owned = k => shop.access[k]?.access && shop.access[k]?.paid;
  mount(view, html`<div class="wrap">
    ${pageHead('Les offres GirlySpace', { eyebrow: 'Boutique', sub: 'Débloque les contenus complets. Paiement sécurisé par carte bancaire, ou par Wave depuis le Sénégal.' })}
    ${shop.products.length ? html`<div class="grid g3">${shop.products.map(p => {
      const all = p.grants.every(owned);
      return html`<div class="card offer"><span class="eyebrow">${p.grants.length > 1 ? 'Formule complète' : 'Offre'}</span><h3 style="font-size:26px">${p.name}</h3>
        ${p.description ? html`<p class="small muted" style="margin:0">${p.description}</p>` : ''}
        <ul class="small" style="margin:0;padding-left:18px">${p.grants.map(g => html`<li>${shop.areas[g]}</li>`)}</ul>
        <div class="stack" style="gap:2px;margin-top:auto">${prices(p)}</div>
        ${all ? html`<span class="tag ok" style="align-self:flex-start">${icon('check', 'style="width:12px;height:12px"')} Déjà débloqué</span>` : html`<a class="btn" href="#/paiement?offre=${p.id}">Choisir</a>`}</div>`;
    })}</div>`
      : state('empty', { title: 'Les offres arrivent bientôt', text: 'Les tarifs sont en cours de finalisation. Si tu as reçu un code d\'accès, tu peux déjà l\'utiliser.' })}
    <div class="grid g2 section">
      <a class="card pad row" href="#/code" style="color:inherit;text-decoration:none">${icon('key', 'style="width:28px;height:28px;color:var(--bordeaux)"')}<span><b>J'ai un code d'accès</b><br><span class="small muted">Code à 6 chiffres, utilisable une seule fois.</span></span></a>
      ${store.me ? html`<a class="card pad row" href="#/commandes" style="color:inherit;text-decoration:none">${icon('gift', 'style="width:28px;height:28px;color:var(--bordeaux)"')}<span><b>Mes achats et accès</b><br><span class="small muted">Suivre une commande ou un paiement Wave.</span></span></a>` : ''}
    </div>
    <p class="tiny muted section">Chaque accès est personnel et lié à ton compte sur un seul appareil. Pour changer d'appareil, contacte GirlySpace.</p>
  </div>`);
}

export async function payment(view, _p, q) {
  if (!requireLogin(view)) return;
  if (IN_IOS_APP && !q.commande) return iosNotice(view, 'Paiement');
  if (q.commande) return orderStatus(view, Number(q.commande), q);
  const shop = await get('/shop');
  const p = shop.products.find(x => x.id === q.offre);
  if (!p) { mount(view, html`<div class="wrap narrow">${pageHead('Paiement', { back: '#/boutique' })}${state('empty', { title: 'Offre indisponible', action: html`<a class="btn" href="#/boutique">Voir les offres</a>` })}</div>`); return; }
  const pv = shop.providers;
  const options = [
    pv.stripe && p.priceEur != null && ['stripe', 'Carte bancaire', `${fmtMoney(p.priceEur, 'EUR')} · Visa, Mastercard, Apple Pay selon ton appareil`, '#635BFF', 'CB'],
    pv.wave && p.priceXof != null && ['wave', 'Wave', `${fmtMoney(p.priceXof, 'XOF')} · paiement dans l'application Wave`, '#1DC8F2', 'W'],
    pv.waveManual && p.priceXof != null && ['wave_manual', 'Wave — transfert', `${fmtMoney(p.priceXof, 'XOF')} · transfert vers ${pv.waveNumber}, validé manuellement`, '#1DC8F2', 'W'],
  ].filter(Boolean);
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Paiement', { back: '#/boutique', eyebrow: p.name })}
    <div class="card pad stack"><div class="row between"><div><h3>${p.name}</h3><span class="small muted">${p.grants.map(g => shop.areas[g]).join(' · ')}</span></div><div class="stack" style="gap:2px;text-align:right">${prices(p)}</div></div></div>
    <h3 class="section" style="margin-bottom:10px">Moyen de paiement</h3>
    ${options.length ? html`<div class="stack">${options.map(([k, t, d, c, l]) => html`<button class="pay-option" data-p="${k}"><span class="logo" style="background:${c}">${l}</span><span style="flex:1"><b>${t}</b><br><span class="small muted">${d}</span></span>${icon('next', 'style="width:18px;height:18px;color:var(--gris)"')}</button>`)}</div>`
      : html`<div class="notice info">${icon('info')}<span>Le paiement en ligne n'est pas encore activé pour cette offre. Reviens très bientôt, ou utilise un code d'accès.</span></div>`}
    <div class="form-error" hidden style="margin-top:12px"></div>
    <p class="tiny muted section">${icon('lock', 'style="width:12px;height:12px;vertical-align:-2px"')} Paiement par carte traité par Stripe : GirlySpace ne voit ni ne stocke jamais tes données bancaires. L'accès est activé dès la confirmation du paiement par le prestataire.</p>
  </div>`);
  view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => busy(b, async () => {
    const r = await post('/shop/checkout', { productId: p.id, provider: b.dataset.p });
    if (r.redirect) { location.href = r.redirect; return; }
    go(`/paiement?commande=${r.orderId}`);
  }, { errorEl: view.querySelector('.form-error') }));
}

async function orderStatus(view, id, q) {
  let tries = 0, timer, alive = true;
  const shop = await get('/shop');
  const draw = async () => {
    let o;
    try { o = (await get(`/shop/orders/${id}${(q.annule || q.erreur) && tries === 0 ? '?cancel=1' : ''}`)).order; }
    catch (e) { mount(view, html`<div class="wrap narrow">${state('error', { text: e.message })}</div>`); return; }
    tries++;
    const S = {
      pending: ['clock', 'Paiement en attente', o.provider === 'wave_manual' ? '' : 'Nous attendons la confirmation du prestataire de paiement. Cette page se met à jour automatiquement.'],
      awaiting_validation: ['clock', 'Transfert en cours de vérification', 'Merci ! Ton transfert Wave est en cours de vérification par GirlySpace. Ton accès sera activé dès validation, et tu recevras une notification.'],
      paid: ['check', 'Paiement confirmé', 'Merci ✦ Ton accès est maintenant actif.'],
      failed: ['alert', 'Le paiement n\'a pas abouti', 'Aucun accès n\'a été activé. Si un montant a été débité, il sera automatiquement restitué par ton prestataire. Tu peux réessayer.'],
      cancelled: ['x', 'Paiement annulé', 'Aucun montant n\'a été débité.'],
      refunded: ['info', 'Commande remboursée', 'L\'accès lié à cette commande a été retiré.'],
    }[o.status];
    const manual = o.provider === 'wave_manual' && o.status === 'pending';
    mount(view, html`<div class="wrap narrow">
      ${pageHead('Ma commande', { back: '#/commandes', eyebrow: `${o.product} · ${PROVIDER[o.provider]}` })}
      <div class="card pad stack center" style="gap:10px">
        <div class="state" style="padding:0"><div class="ico" style="${o.status === 'paid' ? 'background:#E3F1E7;color:var(--ok)' : o.status === 'failed' ? 'background:#F8E3E6;color:var(--err)' : ''}">${icon(S[0])}</div></div>
        <h2>${S[1]}</h2>${S[2] ? html`<p class="muted" style="margin:0">${S[2]}</p>` : ''}
        <p class="small" style="margin:0">Montant : <b>${o.currency === 'XOF' ? fmtMoney(o.amount, 'XOF') : fmtMoney(o.amount / 100, 'EUR')}</b> · Commande n° ${o.id}</p>
        ${o.status === 'pending' && !manual ? html`<div class="spinner" aria-hidden="true"></div>` : ''}
        ${o.status === 'paid' ? html`<div class="row" style="justify-content:center"><a class="btn" href="#/">Découvrir mes contenus</a></div>` : ''}
        ${o.status === 'failed' || o.status === 'cancelled' ? html`<a class="btn" href="#/boutique">Réessayer</a>` : ''}
      </div>
      ${manual ? html`<div class="card pad stack section">
        <h3>Paiement par transfert Wave</h3>
        <ol class="steps"><li>Ouvre l'application <b>Wave</b>.</li><li>Envoie exactement <b>${fmtMoney(o.amount, 'XOF')}</b> au numéro <b style="white-space:nowrap">${shop.providers.waveNumber}</b>.</li><li>Copie l'identifiant de la transaction affiché par Wave et saisis-le ci-dessous.</li></ol>
        <button class="btn soft sm" id="copyNum" style="align-self:flex-start">${icon('copy')} Copier le numéro</button>
        <form class="stack" id="ref"><label class="field">Identifiant de la transaction Wave<input class="input" name="reference" required minlength="4" maxlength="80" autocomplete="off"></label>
          <label class="field">Numéro Wave utilisé <span class="hint">facultatif, pour faciliter la vérification</span><input class="input" type="tel" name="phone" maxlength="20" placeholder="+221 …"></label>
          <div class="form-error" hidden></div><button class="btn">J'ai effectué le transfert</button></form>
        <p class="tiny muted" style="margin:0">L'accès n'est activé qu'après vérification de la réception du transfert par GirlySpace.</p></div>` : ''}
    </div>`);
    view.querySelector('#copyNum')?.addEventListener('click', () => navigator.clipboard.writeText(shop.providers.waveNumber.replace(/\s/g, '')).then(() => toast('Numéro copié.')));
    view.querySelector('#ref')?.addEventListener('submit', e => { e.preventDefault(); busy(e.submitter, async () => { await post(`/shop/orders/${id}/wave-reference`, { reference: e.target.reference.value, phone: e.target.phone.value }); draw(); }, { errorEl: e.target.querySelector('.form-error') }); });
    if (alive && o.status === 'pending' && !manual && tries < 40) timer = setTimeout(draw, 3000);
    if (o.status === 'pending' && !manual && tries >= 40) mount(view.querySelector('.card'), html`<p class="small muted">La confirmation prend plus de temps que prévu. Tu peux fermer cette page : ton accès sera activé automatiquement dès la confirmation, et tu le retrouveras dans « Mes achats ».</p>`);
  };
  await draw();
  return () => { alive = false; clearTimeout(timer); };
}

export async function code(view) {
  if (!requireLogin(view)) return;
  if (IN_IOS_APP) return iosNotice(view, 'Code d\'accès');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Code d\'accès', { back: '#/boutique' })}
    <form class="card pad stack" id="f"><p class="muted" style="margin:0">Saisis le code à 6 chiffres que tu as reçu. Un code ne peut être utilisé qu'une seule fois : il sera lié à ton compte et à cet appareil.</p>
      <input class="input code-input" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required aria-label="Code à 6 chiffres" placeholder="••••••">
      <div class="form-error" hidden></div><button class="btn">Activer mon accès</button></form></div>`);
  const inp = view.querySelector('[name=code]');
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6); });
  view.querySelector('#f').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      const r = await post('/shop/redeem', { code: inp.value });
      mount(view, html`<div class="wrap narrow"><div class="card pad stack center" style="gap:12px"><div class="state" style="padding:0"><div class="ico" style="background:#E3F1E7;color:var(--ok)">${icon('check')}</div></div>
        <h2>Accès activé ✦</h2><p class="muted" style="margin:0">${r.product}</p><a class="btn" href="#/">Découvrir mes contenus</a></div></div>`);
    }, { errorEl: view.querySelector('.form-error') });
  };
}

export async function orders(view) {
  if (!requireLogin(view)) return;
  const [{ orders: list }, shop] = await Promise.all([get('/shop/orders'), get('/shop')]);
  const tagOf = s => ({ paid: 'ok', failed: 'err', cancelled: 'neutral', refunded: 'neutral' }[s] || 'warn');
  mount(view, html`<div class="wrap narrow">
    ${pageHead('Mes achats et accès', { back: '#/profil' })}
    <div class="card pad stack"><h3>Mes accès</h3>${Object.entries(shop.areas).map(([k, l]) => {
      const a = shop.access[k];
      return html`<div class="row between"><span class="small">${l}</span>${!a.paid ? html`<span class="tag ok">Accès libre</span>` : a.access ? html`<span class="tag ok">${icon('check', 'style="width:12px;height:12px"')} Actif</span>` : a.reason === 'other_device' ? html`<span class="tag warn">Lié à un autre appareil</span>` : html`<a class="tag neutral" href="#/boutique">Non débloqué</a>`}</div>`;
    })}</div>
    <h3 class="section" style="margin-bottom:10px">Historique</h3>
    ${list.length ? html`<div class="card">${list.map(o => html`<a class="person" href="#/paiement?commande=${o.id}" style="border-bottom:1px solid var(--ligne);color:inherit;text-decoration:none;justify-content:space-between">
      <span><span class="n">${o.product}</span><br><span class="u">${fmtDate(o.date)} · ${PROVIDER[o.provider]} · ${o.currency === 'XOF' ? fmtMoney(o.amount, 'XOF') : fmtMoney(o.amount / 100, 'EUR')}</span></span>
      <span class="tag ${tagOf(o.status)}">${o.statusLabel}</span></a>`)}</div>` : state('empty', { title: 'Aucun achat pour le moment' })}
  </div>`);
}
