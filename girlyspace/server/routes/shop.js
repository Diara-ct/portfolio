'use strict';
// Boutique : Stripe (carte bancaire), Wave (Sénégal) et codes d'accès à usage unique.
// Aucun paiement n'est jamais simulé : un accès n'est accordé qu'après confirmation du prestataire
// (webhook signé ou vérification serveur) ou validation manuelle par la propriétaire pour Wave manuel.
const express = require('express');
const crypto = require('crypto');
const { db, getSetting } = require('../db');
const { fail, str, intId, rateLimit, sha256, notify, audit } = require('../util');
const { requireAuth } = require('../auth');
const { grant, accessSummary, AREAS } = require('../access');

const router = express.Router();

let stripe = null;
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY || process.env.KEY_STRIPE; // les deux noms sont acceptés
if (STRIPE_KEY) stripe = require('stripe')(STRIPE_KEY);
const waveEnabled = () => !!process.env.WAVE_API_KEY;
const waveNumber = () => getSetting('wave_number', '+221 78 511 95 81');
const publicUrl = req => process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;

function productOut(p) {
  return {
    id: p.id, name: p.name, description: p.description, grants: JSON.parse(p.grants), billing: p.billing,
    priceEur: p.price_eur_cents != null ? p.price_eur_cents / 100 : null, priceXof: p.price_xof,
    available: !!p.active && (p.price_eur_cents != null || p.price_xof != null),
  };
}

router.get('/', (req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY position').all().map(productOut).filter(p => p.available);
  res.json({
    products, areas: AREAS,
    access: accessSummary(req.user, req.deviceId),
    providers: { stripe: !!stripe, wave: waveEnabled(), waveManual: getSetting('wave_manual_enabled', true), waveNumber: waveNumber() },
  });
});

function expiryFor(billing) {
  if (billing === 'monthly') return new Date(Date.now() + 31 * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  if (billing === 'yearly') return new Date(Date.now() + 366 * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  return null;
}

/** Valide une commande payée et accorde les droits. Idempotent. */
function fulfill(orderId, providerRef, subscriptionId) {
  return db.transaction(() => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!o || o.status === 'paid') return false;
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(o.product_id);
    db.prepare("UPDATE orders SET status = 'paid', provider_ref = COALESCE(?, provider_ref), updated_at = datetime('now') WHERE id = ?").run(providerRef || null, o.id);
    // Abonnement Stripe : le droit reste actif tant que l'abonnement existe (révoqué à la résiliation).
    const expires = subscriptionId ? null : (o.provider === 'stripe' && p.billing !== 'one_time' ? null : expiryFor(p.billing));
    grant(o.user_id, JSON.parse(p.grants), 'order', subscriptionId || `order:${o.id}`, expires);
    notify(o.user_id, 'order_paid', null, { orderId: o.id, product: p.name });
    audit(o.user_id, 'order_paid', `${o.id} ${o.provider} ${o.amount} ${o.currency}`);
    return true;
  })();
}
function failOrder(orderId, status, error) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!o || o.status === 'paid') return;
  db.prepare("UPDATE orders SET status = ?, error = ?, updated_at = datetime('now') WHERE id = ?").run(status, error || null, o.id);
  if (status === 'failed') notify(o.user_id, 'order_failed', null, { orderId: o.id });
}

router.post('/checkout', requireAuth, rateLimit('checkout', 20, 3600e3, r => r.user.id), async (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(String(req.body?.productId || ''));
  if (!p) fail(404, 'Offre indisponible.');
  const provider = req.body?.provider;
  const base = publicUrl(req);

  if (provider === 'stripe') {
    if (!stripe) fail(503, 'Le paiement par carte n\'est pas encore activé.', 'provider_unavailable');
    if (p.price_eur_cents == null) fail(400, 'Le prix en euros de cette offre n\'est pas encore fixé.');
    const order = db.prepare("INSERT INTO orders (user_id, product_id, provider, status, amount, currency) VALUES (?, ?, 'stripe', 'pending', ?, 'eur')").run(req.user.id, p.id, p.price_eur_cents);
    const orderId = Number(order.lastInsertRowid);
    try {
      const recurring = p.billing === 'monthly' ? { interval: 'month' } : p.billing === 'yearly' ? { interval: 'year' } : undefined;
      const session = await stripe.checkout.sessions.create({
        mode: recurring ? 'subscription' : 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: p.price_eur_cents, product_data: { name: p.name }, ...(recurring ? { recurring } : {}) } }],
        client_reference_id: String(orderId),
        customer_email: req.user.email,
        metadata: { order_id: String(orderId) },
        ...(recurring ? { subscription_data: { metadata: { order_id: String(orderId) } } } : { payment_intent_data: { metadata: { order_id: String(orderId) } } }),
        success_url: `${base}/#/paiement?commande=${orderId}`,
        cancel_url: `${base}/#/paiement?commande=${orderId}&annule=1`,
      });
      db.prepare('UPDATE orders SET provider_ref = ? WHERE id = ?').run(session.id, orderId);
      return res.json({ orderId, redirect: session.url });
    } catch (e) {
      failOrder(orderId, 'failed', e.message);
      fail(502, 'Le service de paiement n\'a pas répondu. Aucun montant n\'a été débité. Réessaie dans un instant.');
    }
  }

  if (provider === 'wave') {
    if (!waveEnabled()) fail(503, 'Le paiement Wave automatique n\'est pas encore activé.', 'provider_unavailable');
    if (p.price_xof == null) fail(400, 'Le prix en francs CFA de cette offre n\'est pas encore fixé.');
    const order = db.prepare("INSERT INTO orders (user_id, product_id, provider, status, amount, currency) VALUES (?, ?, 'wave', 'pending', ?, 'XOF')").run(req.user.id, p.id, p.price_xof);
    const orderId = Number(order.lastInsertRowid);
    try {
      const r = await fetch('https://api.wave.com/v1/checkout/sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.WAVE_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `gs-order-${orderId}` },
        body: JSON.stringify({ amount: String(p.price_xof), currency: 'XOF', client_reference: String(orderId), success_url: `${base}/#/paiement?commande=${orderId}`, error_url: `${base}/#/paiement?commande=${orderId}&erreur=1` }),
      });
      const data = await r.json();
      if (!r.ok || !data.wave_launch_url) throw new Error(data?.message || `Wave ${r.status}`);
      db.prepare('UPDATE orders SET provider_ref = ? WHERE id = ?').run(data.id, orderId);
      return res.json({ orderId, redirect: data.wave_launch_url });
    } catch (e) {
      failOrder(orderId, 'failed', e.message);
      fail(502, 'Wave n\'a pas répondu. Aucun montant n\'a été débité. Réessaie dans un instant.');
    }
  }

  if (provider === 'wave_manual') {
    if (!getSetting('wave_manual_enabled', true)) fail(503, 'Le paiement Wave par transfert n\'est pas disponible.');
    if (p.price_xof == null) fail(400, 'Le prix en francs CFA de cette offre n\'est pas encore fixé.');
    const order = db.prepare("INSERT INTO orders (user_id, product_id, provider, status, amount, currency) VALUES (?, ?, 'wave_manual', 'pending', ?, 'XOF')").run(req.user.id, p.id, p.price_xof);
    return res.json({ orderId: Number(order.lastInsertRowid), waveNumber: waveNumber(), amount: p.price_xof });
  }

  fail(400, 'Moyen de paiement inconnu.');
});

// Wave manuel : la cliente indique l'identifiant de sa transaction ; la propriétaire vérifie puis valide.
router.post('/orders/:id/wave-reference', requireAuth, rateLimit('waveref', 10, 3600e3, r => r.user.id), (req, res) => {
  const o = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ? AND provider = 'wave_manual'").get(intId(req.params.id), req.user.id);
  if (!o) fail(404, 'Commande introuvable.');
  if (!['pending', 'awaiting_validation'].includes(o.status)) fail(400, 'Cette commande est déjà traitée.');
  const ref = str(req.body?.reference, { min: 4, max: 80, name: 'La référence de transaction' });
  const phone = str(req.body?.phone, { max: 20, optional: true, name: 'Le numéro Wave' });
  db.prepare("UPDATE orders SET status = 'awaiting_validation', customer_ref = ?, error = NULL, updated_at = datetime('now') WHERE id = ?").run(phone ? `${ref} — ${phone}` : ref, o.id);
  res.json({ order: orderOut(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)) });
});

const STATUS_LABEL = { pending: 'En attente de paiement', awaiting_validation: 'Transfert en cours de vérification', paid: 'Payée', failed: 'Échouée', cancelled: 'Annulée', refunded: 'Remboursée' };
function orderOut(o) {
  const p = db.prepare('SELECT name FROM products WHERE id = ?').get(o.product_id);
  return { id: o.id, product: p?.name || o.product_id, provider: o.provider, status: o.status, statusLabel: STATUS_LABEL[o.status], amount: o.amount, currency: o.currency, date: o.created_at, error: o.status === 'failed' ? 'Le paiement n\'a pas abouti.' : null };
}

router.get('/orders', requireAuth, (req, res) => {
  res.json({ orders: db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id).map(orderOut) });
});

router.get('/orders/:id', requireAuth, async (req, res) => {
  let o = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(intId(req.params.id), req.user.id);
  if (!o) fail(404, 'Commande introuvable.');
  // Vérification directe auprès de Stripe si le webhook n'est pas encore arrivé
  if (o.provider === 'stripe' && o.status === 'pending' && stripe && o.provider_ref) {
    try {
      const s = await stripe.checkout.sessions.retrieve(o.provider_ref);
      if (s.payment_status === 'paid' || s.payment_status === 'no_payment_required') fulfill(o.id, s.id, typeof s.subscription === 'string' ? s.subscription : null);
      else if (s.status === 'expired') failOrder(o.id, 'cancelled', 'Session expirée');
    } catch (e) { console.error('[stripe] vérification', e.message); }
  }
  if (req.query.cancel === '1' && o.status === 'pending') failOrder(o.id, 'cancelled', 'Annulé par la cliente');
  o = db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id);
  res.json({ order: orderOut(o) });
});

// Codes d'accès : 6 chiffres, usage unique, liés à un seul compte et à un seul appareil.
router.post('/redeem', requireAuth, rateLimit('redeem', 8, 3600e3, r => r.user.id), (req, res) => {
  const code = String(req.body?.code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) fail(400, 'Le code contient 6 chiffres.');
  if (!req.deviceId) fail(400, 'Appareil non identifié. Recharge l\'application.');
  const result = db.transaction(() => {
    const c = db.prepare('SELECT * FROM access_codes WHERE code_hash = ?').get(sha256(`gs-code:${code}`));
    if (!c || c.status === 'revoked') fail(404, 'Code invalide.');
    if (c.status === 'redeemed') fail(409, 'Ce code a déjà été utilisé.', 'code_used');
    db.prepare("UPDATE access_codes SET status = 'redeemed', redeemed_by = ?, redeemed_device = ?, redeemed_at = datetime('now') WHERE id = ? AND status = 'unused'").run(req.user.id, req.deviceId, c.id);
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(c.product_id);
    const keys = JSON.parse(p.grants);
    const ins = db.prepare('INSERT INTO entitlements (user_id, key, source, source_ref, device_id) VALUES (?, ?, \'code\', ?, ?)');
    for (const k of keys) ins.run(req.user.id, k, `code:${c.id}`, req.deviceId);
    return { product: p.name, keys };
  })();
  notify(req.user.id, 'access_granted', null, { product: result.product });
  audit(req.user.id, 'code_redeemed', result.product);
  res.json({ ok: true, ...result, access: accessSummary(req.user, req.deviceId) });
});

// ---------- Webhooks (corps brut, signature vérifiée) ----------
async function stripeWebhook(req, res) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).send('Stripe non configuré');
  let event;
  try { event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET); } catch (e) { return res.status(400).send('Signature invalide'); }
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const id = Number(obj.metadata?.order_id || obj.client_reference_id);
    if (id && (obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required')) fulfill(id, obj.id, typeof obj.subscription === 'string' ? obj.subscription : null);
  } else if (event.type === 'checkout.session.async_payment_failed' || event.type === 'checkout.session.expired') {
    const id = Number(obj.metadata?.order_id || obj.client_reference_id);
    if (id) failOrder(id, event.type.endsWith('expired') ? 'cancelled' : 'failed', event.type);
  } else if (event.type === 'customer.subscription.deleted') {
    db.prepare("UPDATE entitlements SET revoked = 1 WHERE source = 'order' AND source_ref = ?").run(obj.id);
  } else if (event.type === 'charge.refunded' && obj.refunded && obj.payment_intent) {
    // Remboursement total : l'accès correspondant est retiré
    try {
      const pi = await stripe.paymentIntents.retrieve(obj.payment_intent);
      const o = db.prepare("SELECT * FROM orders WHERE provider = 'stripe' AND status = 'paid' AND id = ?").get(Number(pi.metadata?.order_id || 0));
      if (o) {
        db.prepare("UPDATE orders SET status = 'refunded', updated_at = datetime('now') WHERE id = ?").run(o.id);
        db.prepare("UPDATE entitlements SET revoked = 1 WHERE source = 'order' AND source_ref = ?").run(`order:${o.id}`);
        audit(o.user_id, 'order_refunded', String(o.id));
      }
    } catch (e) { console.error('[stripe] remboursement', e.message); return res.status(500).send('Erreur'); }
  }
  res.json({ received: true });
}

function waveWebhook(req, res) {
  const secret = process.env.WAVE_WEBHOOK_SECRET;
  if (!secret) return res.status(503).send('Wave non configuré');
  // En-tête Wave-Signature : t=<horodatage>,v1=<HMAC-SHA256(horodatage + corps)>
  const header = req.get('wave-signature') || '';
  const parts = Object.fromEntries(header.split(',').map(kv => kv.split('=')).filter(x => x.length === 2));
  const body = req.body.toString('utf8');
  const expected = crypto.createHmac('sha256', secret).update(String(parts.t) + body).digest('hex');
  const sigs = header.split(',').filter(x => x.startsWith('v1=')).map(x => x.slice(3));
  const ok = parts.t && sigs.some(s => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok || Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return res.status(400).send('Signature invalide');
  const event = JSON.parse(body);
  const s = event.data || {};
  const id = Number(s.client_reference);
  if (event.type === 'checkout.session.completed' && s.payment_status === 'succeeded' && id) {
    const o = db.prepare("SELECT * FROM orders WHERE id = ? AND provider = 'wave'").get(id);
    if (o && String(o.amount) === String(s.amount) && s.currency === 'XOF') fulfill(id, s.id);
  } else if (event.type === 'checkout.session.payment_failed' && id) failOrder(id, 'failed', 'Wave: paiement échoué');
  res.json({ received: true });
}

module.exports = { router, stripeWebhook, waveWebhook, fulfill, productOut, orderOut };
