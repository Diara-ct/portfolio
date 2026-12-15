'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { db, DATA_DIR } = require('./db');
const cloud = require('./cloud');

class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
const fail = (status, message, code) => { throw new HttpError(status, message, code); };

// ---------- Limitation de débit (mémoire) ----------
const buckets = new Map();
function rateLimit(name, max, windowMs, keyFn = req => req.ip) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT) return next();
    const key = `${name}:${keyFn(req)}`;
    const now = Date.now();
    const b = buckets.get(key) || { n: 0, reset: now + windowMs };
    if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
    b.n += 1;
    buckets.set(key, b);
    if (b.n > max) return next(new HttpError(429, 'Trop de tentatives. Réessaie dans quelques minutes.', 'rate_limited'));
    next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); }, 60000).unref();

// ---------- Validation ----------
const str = (v, { min = 0, max = 500, name = 'Champ', optional = false } = {}) => {
  if (v == null || v === '') { if (optional) return ''; fail(400, `${name} est obligatoire.`); }
  if (typeof v !== 'string') fail(400, `${name} est invalide.`);
  const s = v.trim();
  if (s.length < min) fail(400, `${name} est trop court.`);
  if (s.length > max) fail(400, `${name} est trop long.`);
  return s;
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const email = (v, name = 'E-mail', optional = false) => {
  const s = str(v, { max: 200, name, optional });
  if (s && !EMAIL_RE.test(s)) fail(400, `${name} n'est pas valide.`);
  return s.toLowerCase();
};
const intId = (v, name = 'Identifiant') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(400, `${name} invalide.`);
  return n;
};

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// ---------- Téléversements ----------
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const SIGNATURES = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': b => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP',
  'video/mp4': b => b.slice(4, 8).toString() === 'ftyp',
  'application/pdf': b => b.slice(0, 5).toString() === '%PDF-',
};
const KINDS = {
  image: { types: ['image/jpeg', 'image/png', 'image/webp'], max: 5 * 1024 * 1024 },
  video: { types: ['video/mp4'], max: 80 * 1024 * 1024 },
  pdf: { types: ['application/pdf'], max: 40 * 1024 * 1024 },
};
function uploader(kind) {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: KINDS[kind].max, files: 1 } }).single('file');
}
function detectMime(buf) {
  for (const [mime, test] of Object.entries(SIGNATURES)) if (buf.length > 12 && test(buf)) return mime;
  return null;
}
/** Vérifie le contenu réel du fichier (signature) puis l'enregistre sous un nom aléatoire. */
function saveUpload(file, kind, ownerId, purpose) {
  if (!file) fail(400, 'Aucun fichier reçu.');
  const mime = detectMime(file.buffer);
  if (!mime || !KINDS[kind].types.includes(mime)) {
    fail(400, kind === 'image' ? 'Format non accepté. Utilise une image JPEG, PNG ou WebP.' : kind === 'video' ? 'Format non accepté. Utilise une vidéo MP4.' : 'Format non accepté. Utilise un PDF.');
  }
  if (file.size > KINDS[kind].max) fail(413, 'Fichier trop volumineux.');
  const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'application/pdf': '.pdf' }[mime];
  const name = randomToken(18) + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), file.buffer, { mode: 0o600 });
  cloud.pushFile(name, file.buffer, mime);
  const r = db.prepare('INSERT INTO uploads (owner_id, purpose, file_name, mime, size) VALUES (?, ?, ?, ?, ?)').run(ownerId ?? null, purpose, name, mime, file.size);
  return Number(r.lastInsertRowid);
}
function deleteUpload(id) {
  if (!id) return;
  const u = db.prepare('SELECT * FROM uploads WHERE id = ?').get(id);
  if (!u) return;
  try { fs.unlinkSync(path.join(UPLOAD_DIR, u.file_name)); } catch { /* déjà supprimé */ }
  cloud.dropFile(u.file_name);
  db.prepare('DELETE FROM uploads WHERE id = ?').run(id);
}

// ---------- Notifications ----------
function notify(userId, type, actorId = null, data = {}) {
  db.prepare('INSERT INTO notifications (user_id, type, actor_id, data) VALUES (?, ?, ?, ?)').run(userId, type, actorId, JSON.stringify(data));
}
function audit(userId, action, detail = '') {
  db.prepare('INSERT INTO audit_log (user_id, action, detail) VALUES (?, ?, ?)').run(userId ?? null, action, String(detail).slice(0, 1000));
}

const THEMES = {
  bordeaux: { label: 'Bordeaux', bg: '#581F32', fg: '#FFFFFF' },
  'rose-poudre': { label: 'Rose poudré', bg: '#D9AEB9', fg: '#292329' },
  'rose-profond': { label: 'Rose profond', bg: '#A4325A', fg: '#FFFFFF' },
  lavande: { label: 'Lavande', bg: '#B9A8D6', fg: '#292329' },
  bleu: { label: 'Bleu', bg: '#2F5D8A', fg: '#FFFFFF' },
  'vert-sauge': { label: 'Vert sauge', bg: '#9CAF94', fg: '#292329' },
  beige: { label: 'Beige', bg: '#E4D3BE', fg: '#292329' },
  caramel: { label: 'Caramel', bg: '#A8683A', fg: '#FFFFFF' },
  noir: { label: 'Noir', bg: '#292329', fg: '#FFFFFF' },
  blanc: { label: 'Blanc', bg: '#FFFFFF', fg: '#581F32' },
};

/** Représentation publique d'un profil : jamais d'e-mail, de téléphone ni d'e-mail de secours. */
function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    name: u.show_full_name ? `${u.first_name} ${u.last_name}` : u.first_name,
    photo: u.photo_upload_id ? `/api/media/${u.photo_upload_id}` : null,
    theme: u.theme_color,
    bio: u.bio || '',
  };
}

module.exports = { HttpError, fail, rateLimit, str, email, intId, sha256, randomToken, uploader, saveUpload, deleteUpload, UPLOAD_DIR, notify, audit, THEMES, publicUser };
