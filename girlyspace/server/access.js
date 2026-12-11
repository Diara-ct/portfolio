'use strict';
// Droits d'accès au contenu payant, vérifiés côté serveur.
// Un droit est lié au premier appareil qui l'utilise : il ne peut pas servir sur un deuxième appareil
// (la propriétaire peut réinitialiser ce lien depuis l'administration, par exemple en cas de changement de téléphone).
const { db, getSetting } = require('./db');

const AREAS = {
  book: 'Le livre « Ce que le cœur traverse »',
  nourish: 'NOURISH — bibliothèque de recettes',
  move_home: 'MOVE — séances à la maison',
  move_gym: 'MOVE — séances en salle',
};

// Choix de la propriétaire : les séances en salle sont gratuites, les séances à la maison sont payantes.
const DEFAULT_PAYWALL = { book: true, nourish: true, move_home: true, move_gym: false };
const isPaid = key => ({ ...DEFAULT_PAYWALL, ...getSetting('paywall', {}) })[key] !== false;

/** Renvoie { ok: true } ou { ok: false, status, code, message } */
function checkAccess(user, key, deviceId) {
  if (!isPaid(key)) return { ok: true, free: true };
  if (!user) return { ok: false, status: 401, code: 'login_required', message: 'Connecte-toi pour accéder à ce contenu.' };
  if (user.role === 'owner') return { ok: true, owner: true };
  const rows = db.prepare(`SELECT * FROM entitlements WHERE user_id = ? AND key = ? AND revoked = 0
    AND (expires_at IS NULL OR expires_at > datetime('now')) ORDER BY id`).all(user.id, key);
  if (!rows.length) return { ok: false, status: 402, code: 'payment_required', message: 'Ce contenu fait partie d\'une offre payante.' };
  if (!deviceId) return { ok: false, status: 400, code: 'device_required', message: 'Appareil non identifié. Recharge l\'application.' };
  const bound = rows.find(r => r.device_id === deviceId);
  if (bound) return { ok: true };
  const free = rows.find(r => !r.device_id);
  if (free) {
    db.prepare('UPDATE entitlements SET device_id = ? WHERE id = ? AND device_id IS NULL').run(deviceId, free.id);
    return { ok: true, bound: true };
  }
  return { ok: false, status: 403, code: 'other_device', message: 'Cet accès est déjà utilisé sur un autre appareil. Contacte GirlySpace si tu as changé d\'appareil.' };
}

function requireAccess(key) {
  return (req, res, next) => {
    const r = checkAccess(req.user, key, req.deviceId);
    if (r.ok) return next();
    next(Object.assign(new Error(r.message), { status: r.status, code: r.code, area: key }));
  };
}

function accessSummary(user, deviceId) {
  const out = {};
  for (const key of Object.keys(AREAS)) {
    const paid = isPaid(key);
    if (!paid) { out[key] = { paid: false, access: true }; continue; }
    if (!user) { out[key] = { paid: true, access: false, reason: 'login_required' }; continue; }
    if (user.role === 'owner') { out[key] = { paid: true, access: true }; continue; }
    const rows = db.prepare(`SELECT device_id FROM entitlements WHERE user_id = ? AND key = ? AND revoked = 0 AND (expires_at IS NULL OR expires_at > datetime('now'))`).all(user.id, key);
    if (!rows.length) out[key] = { paid: true, access: false, reason: 'payment_required' };
    else if (rows.some(r => !r.device_id || r.device_id === deviceId)) out[key] = { paid: true, access: true };
    else out[key] = { paid: true, access: false, reason: 'other_device' };
  }
  return out;
}

function grant(userId, keys, source, ref, expiresAt = null) {
  const ins = db.prepare('INSERT INTO entitlements (user_id, key, source, source_ref, expires_at) VALUES (?, ?, ?, ?, ?)');
  for (const k of keys) ins.run(userId, k, source, ref == null ? null : String(ref), expiresAt);
}

module.exports = { AREAS, checkAccess, requireAccess, accessSummary, grant, isPaid, DEFAULT_PAYWALL };
