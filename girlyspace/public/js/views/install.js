// Page « Installer l'app » : instructions illustrées pour iPhone et Android.
import { html, raw, mount, icon, toast } from '../ui.js';
import { pageHead } from '../app.js';
import { platform, isIosSafari, isInstalled, canPrompt, promptInstall, onInstallChange } from '../pwa.js';

const SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';

function phone(screen, label) {
  return html`<figure class="ist-phone"><div class="ist-screen">${screen}</div><figcaption>${label}</figcaption></figure>`;
}

const IOS = [
  ['Ouvre GirlySpace dans <b>Safari</b>', html`<div class="ist-bar"><span class="ist-url">girlyspace</span></div><div class="ist-page"><img src="/img/logo.jpg" alt=""></div><div class="ist-tools"><span></span><span class="hi">${raw(SHARE)}</span><span></span></div>`],
  ['Touche <b>Partager</b>, puis <b>« Sur l\'écran d\'accueil »</b>', html`<div class="ist-sheet"><div class="ist-row">Copier</div><div class="ist-row">Ajouter aux favoris</div><div class="ist-row hi">Sur l'écran d'accueil <i>${raw(ADD)}</i></div></div>`],
  ['Touche <b>Ajouter</b> : l\'icône G apparaît sur ton écran d\'accueil', html`<div class="ist-home">${[0, 1, 2, 3, 4, 5, 6].map(() => html`<span></span>`)}<span class="g"><img src="/img/apple-touch-icon.png" alt=""><small>GirlySpace</small></span></div>`],
];
const ANDROID = [
  ['Ouvre GirlySpace dans <b>Chrome</b>', html`<div class="ist-bar"><span class="ist-url">girlyspace</span><span class="hi dots">${raw(DOTS)}</span></div><div class="ist-page"><img src="/img/logo.jpg" alt=""></div>`],
  ['Touche <b>⋮</b>, puis <b>« Installer l\'application »</b>', html`<div class="ist-sheet top"><div class="ist-row">Nouvel onglet</div><div class="ist-row hi">Installer l'application</div><div class="ist-row">Paramètres</div></div>`],
  ['Confirme : GirlySpace s\'ouvre comme une app', html`<div class="ist-home">${[0, 1, 2, 3, 4, 5, 6].map(() => html`<span></span>`)}<span class="g"><img src="/img/icon-192.png" alt=""><small>GirlySpace</small></span></div>`],
];

export async function view(viewEl) {
  const draw = () => {
    const tab = viewEl.dataset.tab || (platform === 'android' ? 'android' : 'ios');
    const steps = tab === 'android' ? ANDROID : IOS;
    mount(viewEl, html`<div class="wrap">
      ${pageHead('Installer l\'app', { eyebrow: 'GirlySpace sur ton téléphone', sub: 'Ajoute GirlySpace à ton écran d\'accueil : elle s\'ouvre ensuite d\'un geste, en plein écran, comme toutes tes apps. Aucun téléchargement sur l\'App Store, rien à payer.' })}
      ${isInstalled() ? html`<div class="card pad ist-done">${icon('check')} <div><b>GirlySpace est déjà installée sur cet appareil.</b><p class="small muted">Ouvre-la depuis son icône sur ton écran d'accueil.</p></div></div>` : ''}
      ${!isInstalled() && canPrompt() ? html`<div class="ist-cta"><button class="btn" id="go">${icon('download')} Installer GirlySpace</button><span class="small muted">En un geste, sur cet appareil.</span></div>` : ''}
      ${platform === 'ios' && !isIosSafari && !isInstalled() ? html`<div class="card pad small ist-warn">${icon('info')} Sur iPhone, l'installation se fait depuis <b>Safari</b> : copie l'adresse de GirlySpace et ouvre-la dans Safari.</div>` : ''}
      <div class="chips ist-tabs"><button class="chip ${tab === 'ios' ? 'on' : ''}" data-t="ios">iPhone</button><button class="chip ${tab === 'android' ? 'on' : ''}" data-t="android">Android</button></div>
      <ol class="ist-steps">${steps.map(([t, s], i) => html`<li><span class="ist-n">${i + 1}</span>${phone(s, '')}<p>${raw(t)}</p></li>`)}</ol>
      <div class="card pad ist-faq">
        <h3>Bon à savoir</h3>
        <p><b>Est-ce que ça passe par Safari à chaque fois ?</b> Non : une fois installée, GirlySpace s'ouvre directement depuis son icône, en plein écran, sans barre d'adresse.</p>
        <p><b>Faut-il internet ?</b> Oui, comme pour Instagram : GirlySpace a besoin d'une connexion (wifi ou 4G/5G) pour fonctionner.</p>
        <p><b>Les mises à jour ?</b> Automatiques, rien à faire.</p>
      </div>
    </div>`);
  };
  viewEl.addEventListener('click', async e => {
    const t = e.target.closest('[data-t]');
    if (t) { viewEl.dataset.tab = t.dataset.t; draw(); return; }
    if (e.target.closest('#go')) { if (await promptInstall()) toast('GirlySpace est installée ✦', 'ok'); draw(); }
  });
  const off = onInstallChange(draw);
  draw();
  return () => { off(); delete viewEl.dataset.tab; };
}
