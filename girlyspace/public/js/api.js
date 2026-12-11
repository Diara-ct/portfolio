// Accès à l'API GirlySpace : cookies de session, identifiant d'appareil, protection CSRF.
function deviceId() {
  let id = localStorage.getItem('gs_device');
  if (!id) {
    const a = new Uint8Array(18);
    crypto.getRandomValues(a);
    id = btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem('gs_device', id);
  }
  return id;
}
export const DEVICE = deviceId();

export class ApiError extends Error {
  constructor(status, message, code, area) { super(message); this.status = status; this.code = code; this.area = area; }
}

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const headers = { 'X-Device-Id': DEVICE, 'X-GS': '1', Accept: 'application/json' };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch('/api' + path, { method, headers, body: payload, credentials: 'same-origin', signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'Connexion impossible. Vérifie ta connexion internet.', 'network');
  }
  let data = null;
  try { data = await res.json(); } catch { /* réponse vide */ }
  if (!res.ok) throw new ApiError(res.status, data?.error || 'Une erreur est survenue.', data?.code, data?.area);
  return data;
}

export const get = (p, o) => api(p, o);
export const post = (p, body) => api(p, { method: 'POST', body: body || {} });
export const put = (p, body) => api(p, { method: 'PUT', body: body || {} });
export const patch = (p, body) => api(p, { method: 'PATCH', body: body || {} });
export const del = (p, body) => api(p, { method: 'DELETE', body });
export const upload = (p, form, method = 'POST') => api(p, { method, form });

/** Télécharge un fichier protégé (envoie l'identifiant d'appareil) */
export async function download(url, filename) {
  const res = await fetch(url, { headers: { 'X-Device-Id': DEVICE }, credentials: 'same-origin' });
  if (!res.ok) throw new ApiError(res.status, 'Téléchargement impossible.');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
