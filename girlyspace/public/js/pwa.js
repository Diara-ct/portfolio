// Installation sur l'écran d'accueil (iPhone / Android). L'app reste entièrement en ligne.
import { IN_IOS_APP } from './ui.js';

const ua = navigator.userAgent;
export const platform = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios'
  : /Android/.test(ua) ? 'android' : 'desktop';
export const isIosSafari = platform === 'ios' && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
export const isInstalled = () => IN_IOS_APP || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let deferred = null; // invite d'installation Android / Chrome
const subs = new Set();
export const canPrompt = () => !!deferred;
export const onInstallChange = fn => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach(f => { try { f(); } catch { /* */ } });

export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null; emit();
  return outcome === 'accepted';
}

export function initPwa() {
  if (IN_IOS_APP) return; // l'app App Store embarque déjà tout
  document.documentElement.classList.toggle('standalone', isInstalled());
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; localStorage.setItem('gs_installed', '1'); emit(); });
}

/** Faut-il proposer l'installation (bandeau d'accueil) ? */
export function shouldSuggest() {
  if (isInstalled() || platform === 'desktop') return false;
  const until = Number(localStorage.getItem('gs_install_later') || 0);
  return Date.now() > until;
}
export const later = () => localStorage.setItem('gs_install_later', String(Date.now() + 7 * 864e5));
