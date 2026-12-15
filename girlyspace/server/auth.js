'use strict';
const bcrypt = require('bcryptjs');
const express = require('express');
const { db } = require('./db');
const { fail, str, email, sha256, randomToken, rateLimit, uploader, saveUpload, deleteUpload, THEMES, publicUser, audit } = require('./util');
const { sendMail, configured: mailConfigured } = require('./mailer');

const COOKIE = 'gs_session';
const SESSION_DAYS = 30;
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();

function deviceIdOf(req) {
  const d = req.get('x-device-id') || '';
  return /^[A-Za-z0-9_-]{16,64}$/.test(d) ? d : null;
}

function loadUser(req, res, next) {
  req.deviceId = deviceIdOf(req);
  const token = req.cookies?.[COOKIE];
  if (token) {
    const s = db.prepare("SELECT * FROM auth_sessions WHERE token_hash = ? AND expires_at > datetime('now')").get(sha256(token));
    if (s) req.user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) || null;
    // Le compte dont l'e-mail correspond à OWNER_EMAIL devient propriétaire dès sa visite suivante
    if (req.user && OWNER_EMAIL && req.user.email === OWNER_EMAIL && req.user.role !== 'owner') {
      db.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(req.user.id);
      req.user.role = 'owner';
      console.log('[propriétaire] compte reconnu et passé administratrice');
    }
    // Dernière visite (au plus une écriture par heure), pour compter les membres actives dans l'administration
    if (req.user && (!req.user.last_seen_at || Date.parse(req.user.last_seen_at.replace(' ', 'T') + 'Z') < Date.now() - 3600e3)) {
      db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(req.user.id);
    }
  }
  next();
}
function requireAuth(req, res, next) {
  if (!req.user) return next(Object.assign(new Error('Connecte-toi pour continuer.'), { status: 401, code: 'login_required' }));
  next();
}
function requireOwner(req, res, next) {
  if (!req.user) return next(Object.assign(new Error('Connecte-toi pour continuer.'), { status: 401, code: 'login_required' }));
  if (req.user.role !== 'owner') return next(Object.assign(new Error('Accès réservé à la propriétaire de GirlySpace.'), { status: 403, code: 'forbidden' }));
  next();
}

function startSession(res, user, deviceId) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('INSERT INTO auth_sessions (token_hash, user_id, device_id, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), user.id, deviceId, expires);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: SESSION_DAYS * 864e5, path: '/',
  });
}

const USERNAME_RE = /^[a-z0-9._]{3,24}$/i;
const PHONE_RE = /^\+?[0-9 ().-]{6,20}$/;
function checkPassword(p) {
  const s = str(p, { min: 8, max: 200, name: 'Le mot de passe' });
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) fail(400, 'Le mot de passe doit contenir au moins une lettre et un chiffre.');
  return s;
}

/** Données privées : uniquement pour la titulaire du compte. */
function selfUser(u) {
  return {
    ...publicUser(u),
    firstName: u.first_name, lastName: u.last_name, email: u.email, recoveryEmail: u.recovery_email || '', phone: u.phone || '',
    showFullName: !!u.show_full_name, searchable: !!u.searchable, role: u.role, inviteCode: u.invite_code, createdAt: u.created_at,
  };
}

const router = express.Router();

router.post('/register', rateLimit('register', 10, 3600e3), (req, res) => {
  const b = req.body || {};
  const firstName = str(b.firstName, { max: 60, name: 'Le prénom' });
  const lastName = str(b.lastName, { max: 60, name: 'Le nom' });
  const username = str(b.username, { max: 24, name: 'Le nom d\'utilisatrice' });
  if (!USERNAME_RE.test(username)) fail(400, 'Le nom d\'utilisatrice contient 3 à 24 caractères : lettres, chiffres, point ou tiret bas.');
  const mail = email(b.email, 'L\'e-mail');
  const recovery = email(b.recoveryEmail, 'L\'e-mail de secours', true);
  if (recovery && recovery === mail) fail(400, 'L\'e-mail de secours doit être différent de l\'e-mail principal.');
  const phone = str(b.phone, { max: 20, name: 'Le téléphone', optional: true });
  if (phone && !PHONE_RE.test(phone)) fail(400, 'Le numéro de téléphone n\'est pas valide.');
  const password = checkPassword(b.password);
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'Ce nom d\'utilisatrice est déjà pris.', 'username_taken');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail)) fail(409, 'Un compte existe déjà avec cet e-mail.', 'email_taken');
  let invitedBy = null;
  if (b.invite) { const inv = db.prepare('SELECT id FROM users WHERE invite_code = ?').get(String(b.invite)); invitedBy = inv?.id ?? null; }
  const role = OWNER_EMAIL && mail === OWNER_EMAIL ? 'owner' : 'user';
  console.log(`[inscription] nouveau compte${role === 'owner' ? ' propriétaire' : ' (e-mail différent de OWNER_EMAIL)'}`);
  const r = db.prepare(`INSERT INTO users (first_name, last_name, username, email, recovery_email, phone, password_hash, role, invite_code, invited_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(firstName, lastName, username, mail, recovery || null, phone || null, bcrypt.hashSync(password, 11), role, randomToken(9), invitedBy);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
  startSession(res, user, req.deviceId);
  audit(user.id, 'register');
  res.status(201).json({ user: selfUser(user) });
});

router.post('/login', rateLimit('login', 12, 15 * 60e3), (req, res) => {
  const id = str(req.body?.identifier, { max: 200, name: 'L\'identifiant' }).toLowerCase();
  const password = str(req.body?.password, { max: 200, name: 'Le mot de passe' });
  const user = db.prepare('SELECT * FROM users WHERE email = ? OR username = ?').get(id, id);
  // Comparaison effectuée même si le compte n'existe pas, pour ne pas révéler son existence par le temps de réponse
  const ok = bcrypt.compareSync(password, user?.password_hash || '$2b$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali');
  if (!user || !ok) fail(401, 'Identifiant ou mot de passe incorrect.', 'bad_credentials');
  if (OWNER_EMAIL && user.email === OWNER_EMAIL && user.role !== 'owner') db.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(user.id);
  startSession(res, user, req.deviceId);
  res.json({ user: selfUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[COOKIE];
  if (token) db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user ? selfUser(req.user) : null });
});

router.post('/forgot', rateLimit('forgot', 5, 3600e3), async (req, res) => {
  const id = str(req.body?.identifier, { max: 200, name: 'L\'identifiant' }).toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ? OR username = ?').get(id, id);
  if (user) {
    const token = randomToken();
    const expires = new Date(Date.now() + 3600e3).toISOString().replace('T', ' ').slice(0, 19);
    db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), user.id, expires);
    const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    const link = `${base}/#/reinitialiser?token=${token}`;
    const text = `Bonjour ${user.first_name},\n\nPour choisir un nouveau mot de passe GirlySpace, ouvre ce lien (valable 1 heure) :\n${link}\n\nSi tu n'es pas à l'origine de cette demande, ignore simplement cet e-mail.`;
    for (const to of [user.email, user.recovery_email].filter(Boolean)) {
      try { await sendMail(to, 'GirlySpace — réinitialisation du mot de passe', text); } catch (e) { console.error('[mail]', e.message); }
    }
  }
  // Réponse identique que le compte existe ou non
  res.json({ ok: true, mailConfigured: mailConfigured() });
});

router.post('/reset', rateLimit('reset', 10, 3600e3), (req, res) => {
  const token = str(req.body?.token, { max: 200, name: 'Le lien' });
  const password = checkPassword(req.body?.password);
  const r = db.prepare("SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > datetime('now')").get(sha256(token));
  if (!r) fail(400, 'Ce lien est invalide ou a expiré. Fais une nouvelle demande.', 'invalid_token');
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 11), r.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(r.user_id);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(r.user_id);
  })();
  audit(r.user_id, 'password_reset');
  res.json({ ok: true });
});

router.post('/password', requireAuth, rateLimit('password', 10, 3600e3), (req, res) => {
  const current = str(req.body?.current, { max: 200, name: 'Le mot de passe actuel' });
  if (!bcrypt.compareSync(current, req.user.password_hash)) fail(400, 'Le mot de passe actuel est incorrect.');
  const next = checkPassword(req.body?.password);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, 11), req.user.id);
  const token = req.cookies?.[COOKIE];
  db.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND token_hash <> ?').run(req.user.id, sha256(token || ''));
  res.json({ ok: true });
});

router.patch('/profile', requireAuth, (req, res) => {
  const b = req.body || {};
  const u = req.user;
  const firstName = b.firstName !== undefined ? str(b.firstName, { max: 60, name: 'Le prénom' }) : u.first_name;
  const lastName = b.lastName !== undefined ? str(b.lastName, { max: 60, name: 'Le nom' }) : u.last_name;
  let username = u.username;
  if (b.username !== undefined) {
    username = str(b.username, { max: 24, name: 'Le nom d\'utilisatrice' });
    if (!USERNAME_RE.test(username)) fail(400, 'Le nom d\'utilisatrice contient 3 à 24 caractères : lettres, chiffres, point ou tiret bas.');
    const other = db.prepare('SELECT id FROM users WHERE username = ? AND id <> ?').get(username, u.id);
    if (other) fail(409, 'Ce nom d\'utilisatrice est déjà pris.', 'username_taken');
  }
  let mail = u.email;
  if (b.email !== undefined) {
    mail = email(b.email, 'L\'e-mail');
    if (db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(mail, u.id)) fail(409, 'Un compte existe déjà avec cet e-mail.');
  }
  const recovery = b.recoveryEmail !== undefined ? email(b.recoveryEmail, 'L\'e-mail de secours', true) : (u.recovery_email || '');
  if (recovery && recovery === mail) fail(400, 'L\'e-mail de secours doit être différent de l\'e-mail principal.');
  const phone = b.phone !== undefined ? str(b.phone, { max: 20, name: 'Le téléphone', optional: true }) : (u.phone || '');
  if (phone && !PHONE_RE.test(phone)) fail(400, 'Le numéro de téléphone n\'est pas valide.');
  const bio = b.bio !== undefined ? str(b.bio, { max: 280, name: 'La présentation', optional: true }) : u.bio;
  const theme = b.theme !== undefined ? String(b.theme) : u.theme_color;
  if (!THEMES[theme]) fail(400, 'Couleur de profil inconnue.');
  const showFull = b.showFullName !== undefined ? (b.showFullName ? 1 : 0) : u.show_full_name;
  const searchable = b.searchable !== undefined ? (b.searchable ? 1 : 0) : u.searchable;
  db.prepare(`UPDATE users SET first_name=?, last_name=?, username=?, email=?, recovery_email=?, phone=?, bio=?, theme_color=?, show_full_name=?, searchable=? WHERE id=?`)
    .run(firstName, lastName, username, mail, recovery || null, phone || null, bio, theme, showFull, searchable, u.id);
  res.json({ user: selfUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)) });
});

router.post('/photo', requireAuth, rateLimit('photo', 20, 3600e3, r => r.user.id), uploader('image'), (req, res) => {
  const id = saveUpload(req.file, 'image', req.user.id, 'avatar');
  const old = req.user.photo_upload_id;
  db.prepare('UPDATE users SET photo_upload_id = ? WHERE id = ?').run(id, req.user.id);
  deleteUpload(old);
  res.json({ user: selfUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
});
router.delete('/photo', requireAuth, (req, res) => {
  const old = req.user.photo_upload_id;
  db.prepare('UPDATE users SET photo_upload_id = NULL WHERE id = ?').run(req.user.id);
  deleteUpload(old);
  res.json({ user: selfUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
});

router.delete('/account', requireAuth, (req, res) => {
  const password = str(req.body?.password, { max: 200, name: 'Le mot de passe' });
  if (!bcrypt.compareSync(password, req.user.password_hash)) fail(400, 'Mot de passe incorrect.');
  if (req.user.role === 'owner') fail(400, 'Le compte propriétaire ne peut pas être supprimé depuis l\'application.');
  const uploads = db.prepare('SELECT id FROM uploads WHERE owner_id = ?').all(req.user.id);
  for (const u of uploads) deleteUpload(u.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

module.exports = { router, loadUser, requireAuth, requireOwner, selfUser };
