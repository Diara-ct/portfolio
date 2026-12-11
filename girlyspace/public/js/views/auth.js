import { html, mount, icon, busy, formData, toast } from '../ui.js';
import { post } from '../api.js';
import { setMe, query, go } from '../app.js';

const shell = (title, sub, body) => html`<div class="wrap narrow" style="max-width:480px">
  <div class="center stack" style="align-items:center;gap:10px;margin:18px 0 22px"><img src="/img/logo.jpg" alt="" style="width:74px;height:74px;border-radius:20px;box-shadow:var(--shadow)"><h1 style="font-size:38px">${title}</h1><p class="muted" style="margin:0">${sub}</p></div>
  <div class="card pad">${body}</div></div>`;
const pwField = (name, label, auto) => html`<label class="field">${label}<div style="position:relative"><input class="input" type="password" name="${name}" autocomplete="${auto}" required minlength="${name === 'password' && auto === 'new-password' ? 8 : 1}"><button type="button" class="iconbtn" data-eye style="position:absolute;right:4px;top:4px" aria-label="Afficher le mot de passe">${icon('eye')}</button></div></label>`;
function wireEyes(root) {
  root.querySelectorAll('[data-eye]').forEach(b => b.addEventListener('click', () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; }));
}
const back = () => { const r = query().retour; go(r && r.startsWith('#/') ? r.slice(1) : '/'); };

export function login(view) {
  mount(view, shell('Bon retour', 'Connecte-toi à ton espace GirlySpace.', html`<form class="stack" id="f" novalidate>
    <label class="field">E-mail ou nom d'utilisatrice<input class="input" name="identifier" autocomplete="username" required></label>
    ${pwField('password', 'Mot de passe', 'current-password')}
    <div class="form-error" hidden></div>
    <button class="btn block">Se connecter</button>
    <div class="row between small"><a href="#/mot-de-passe-oublie">Mot de passe oublié ?</a><a href="#/inscription">Créer un compte</a></div>
  </form>`));
  const f = view.querySelector('#f');
  wireEyes(f);
  f.addEventListener('submit', e => {
    e.preventDefault();
    busy(f.querySelector('button.btn'), async () => { const r = await post('/auth/login', formData(f)); setMe(r.user); toast(`Bienvenue ${r.user.firstName} ✦`, 'ok'); back(); }, { errorEl: f.querySelector('.form-error') });
  });
}

export function register(view) {
  const invite = query().invite || '';
  mount(view, shell('Créer mon compte', 'Quelques informations pour commencer. Tes coordonnées restent privées.', html`<form class="stack" id="f" novalidate>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:12px">
      <label class="field">Prénom<input class="input" name="firstName" autocomplete="given-name" required maxlength="60"></label>
      <label class="field">Nom<input class="input" name="lastName" autocomplete="family-name" required maxlength="60"></label>
    </div>
    <label class="field">Nom d'utilisatrice<input class="input" name="username" autocomplete="username" required pattern="[A-Za-z0-9._]{3,24}" maxlength="24"><span class="hint">Unique, visible par les autres : lettres, chiffres, point ou tiret bas.</span></label>
    <label class="field">E-mail<input class="input" type="email" name="email" autocomplete="email" required></label>
    <label class="field">E-mail de secours <span class="hint">(facultatif, pour récupérer ton compte)</span><input class="input" type="email" name="recoveryEmail"></label>
    <label class="field">Téléphone <span class="hint">(facultatif, jamais affiché publiquement)</span><input class="input" type="tel" name="phone" autocomplete="tel" placeholder="+33 6 12 34 56 78"></label>
    ${pwField('password', 'Mot de passe', 'new-password')}
    <span class="hint" style="margin-top:-8px">8 caractères minimum, avec au moins une lettre et un chiffre.</span>
    <input type="hidden" name="invite" value="${invite}">
    <div class="form-error" hidden></div>
    <button class="btn block">Créer mon compte</button>
    <p class="small muted center" style="margin:0">Déjà inscrite ? <a href="#/connexion">Se connecter</a></p>
  </form>`));
  const f = view.querySelector('#f');
  wireEyes(f);
  f.addEventListener('submit', e => {
    e.preventDefault();
    busy(f.querySelector('button.btn'), async () => { const r = await post('/auth/register', formData(f)); setMe(r.user); toast('Ton compte est créé ✦', 'ok'); go('/profil'); }, { errorEl: f.querySelector('.form-error') });
  });
}

export function forgot(view) {
  mount(view, shell('Mot de passe oublié', 'Indique ton e-mail ou ton nom d\'utilisatrice : nous t\'enverrons un lien de réinitialisation, ainsi qu\'à ton e-mail de secours.', html`<form class="stack" id="f">
    <label class="field">E-mail ou nom d'utilisatrice<input class="input" name="identifier" required></label>
    <div class="form-error" hidden></div><div class="notice info" hidden id="ok">${icon('info')}<span id="okt"></span></div>
    <button class="btn block">Envoyer le lien</button><a class="small center" href="#/connexion">Retour à la connexion</a></form>`));
  const f = view.querySelector('#f');
  f.addEventListener('submit', e => {
    e.preventDefault();
    busy(f.querySelector('button.btn'), async () => {
      const r = await post('/auth/forgot', formData(f));
      view.querySelector('#okt').textContent = r.mailConfigured
        ? 'Si un compte correspond, un e-mail vient d\'être envoyé. Pense à vérifier tes courriers indésirables.'
        : 'L\'envoi d\'e-mails n\'est pas encore activé sur GirlySpace. Contacte GirlySpace pour récupérer ton compte.';
      view.querySelector('#ok').hidden = false;
    }, { errorEl: f.querySelector('.form-error') });
  });
}

export function reset(view, _p, q) {
  mount(view, shell('Nouveau mot de passe', 'Choisis un nouveau mot de passe pour ton compte.', html`<form class="stack" id="f">
    ${pwField('password', 'Nouveau mot de passe', 'new-password')}<span class="hint" style="margin-top:-8px">8 caractères minimum, avec au moins une lettre et un chiffre.</span>
    <div class="form-error" hidden></div><button class="btn block">Enregistrer</button></form>`));
  const f = view.querySelector('#f');
  wireEyes(f);
  f.addEventListener('submit', e => {
    e.preventDefault();
    busy(f.querySelector('button.btn'), async () => { await post('/auth/reset', { token: q.token, password: formData(f).password }); toast('Mot de passe modifié. Tu peux te connecter.', 'ok'); go('/connexion'); }, { errorEl: f.querySelector('.form-error') });
  });
}
