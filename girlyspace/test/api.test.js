'use strict';
// Tests d'intégration de l'API : node --test test/
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-test-'));
process.env.DATA_DIR = DATA;
process.env.OWNER_EMAIL = 'owner@test.local';
process.env.NODE_ENV = 'test';
process.env.GS_LAUNCH_CODES = '111111, 222222';
const { createApp } = require('../server/index');

let server, base;
after(() => { server.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

/** Petite cliente HTTP qui garde son cookie de session et son identifiant d'appareil. */
function client(device = `device-${Math.random().toString(36).slice(2).padEnd(12, '0')}`) {
  let cookie = '';
  const call = async (method, p, body, { csrf = true } = {}) => {
    const headers = { 'X-Device-Id': device };
    if (csrf) headers['X-GS'] = '1';
    if (cookie) headers.Cookie = cookie;
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const r = await fetch(base + p, { method, headers, body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined });
    if (r.headers.get('content-type')?.startsWith('image/')) return { status: r.status, headers: r.headers, body: null };
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = null; try { json = await r.json(); } catch { /* */ }
    return { status: r.status, body: json };
  };
  return {
    device, call,
    get: p => call('GET', p), post: (p, b = {}) => call('POST', p, b), patch: (p, b = {}) => call('PATCH', p, b), put: (p, b = {}) => call('PUT', p, b), del: (p, b) => call('DELETE', p, b),
    setDevice(d) { device = d; this.device = d; },
  };
}
let n = 0;
async function register(c, extra = {}) {
  n++;
  const r = await c.post('/auth/register', { firstName: 'Test', lastName: 'User', username: `user_${n}_${Date.now() % 100000}`, email: `u${n}_${Date.now()}@test.local`, password: 'motdepasse1', ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.user;
}

const owner = client();
before(async () => {
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  await register(owner, { email: 'owner@test.local', username: 'proprietaire' });
});

test('les données sensibles ne sont jamais publiques', async () => {
  const a = client(), b = client();
  const ua = await register(a, { phone: '+221 77 000 00 00' });
  await register(b);
  const r = await b.get(`/users/${ua.username}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.email, undefined);
  assert.equal(r.body.user.phone, undefined);
  assert.equal(r.body.user.recoveryEmail, undefined);
});

test('protection CSRF : une requête sans en-tête X-GS est refusée', async () => {
  const c = client();
  const r = await c.call('POST', '/auth/login', { identifier: 'x', password: 'y' }, { csrf: false });
  assert.equal(r.status, 403);
});

test('nom d\'utilisatrice unique sans tenir compte de la casse', async () => {
  const a = client(), b = client();
  const u = await register(a);
  const r = await b.post('/auth/register', { firstName: 'A', lastName: 'B', username: u.username.toUpperCase(), email: 'autre@test.local', password: 'motdepasse1' });
  assert.equal(r.status, 409);
});

test('administration réservée à la propriétaire (vérifiée côté serveur)', async () => {
  const c = client();
  await register(c);
  assert.equal((await c.get('/admin/overview')).status, 403);
  assert.equal((await client().get('/admin/overview')).status, 401);
  assert.equal((await owner.get('/admin/overview')).status, 200);
});

// NOURISH est gratuit ; MOVE (maison et salle) et le livre sont payants (choix de la propriétaire).
// La protection côté serveur de NOURISH reste testée en le remettant payant.
const PAID = { book: true, nourish: true, move_home: true, move_gym: true };
const FREE = { book: true, nourish: false, move_home: true, move_gym: true };

test('NOURISH gratuit, MOVE maison et salle payants, protégés côté serveur', async () => {
  const c = client();
  await register(c);
  assert.equal((await c.get('/nourish/recipes/thieboudienne')).status, 200);
  // MOVE : séances et fiches propres à un lieu réservées aux offres MOVE Maison / MOVE Salle
  const home = await c.get('/move/sessions/home-full-body-debutante');
  assert.equal(home.status, 402);
  assert.equal(home.body.code, 'payment_required');
  assert.equal((await c.get('/move/sessions/gym-full-body-debutante')).status, 402);
  assert.equal((await c.get('/move/exercises/chaise-murale')).status, 402);
  assert.equal((await c.get('/move/exercises/kickback-poulie')).status, 402);
  const ex = (await c.get('/move/exercises')).body.exercises;
  for (const id of ['chaise-murale', 'kickback-poulie']) {
    const e = ex.find(x => x.id === id);
    assert.equal(e.locked, true, id);
    assert.equal(e.cues, undefined, id);
  }
  assert.ok(ex.some(e => e.place === 'both' && !e.locked));
  const acc = (await c.get('/shop')).body.access;
  assert.equal(acc.nourish.paid, false);
  for (const k of ['book', 'move_home', 'move_gym']) assert.equal(acc[k].paid, true, k);
  // Offres MOVE remises en boutique, sans prix inventé : désactivées tant que la propriétaire n'a pas fixé le prix
  const { db } = require('../server/db');
  const prods = db.prepare("SELECT id, active, price_eur_cents, price_xof, grants FROM products WHERE id IN ('move-maison', 'move-salle') ORDER BY id").all();
  assert.deepEqual(prods.map(p => [p.id, p.active, p.price_eur_cents, p.price_xof, JSON.parse(p.grants)]),
    [['move-maison', 0, null, null, ['move_home']], ['move-salle', 0, null, null, ['move_gym']]]);
  assert.deepEqual(JSON.parse(db.prepare("SELECT grants FROM products WHERE id = 'girlyspace-integral'").get().grants), ['book', 'nourish', 'move_home', 'move_gym']);
  // Avec un accès MOVE Salle seul, la salle s'ouvre et la maison reste fermée
  const { grant } = require('../server/access');
  const uid = db.prepare('SELECT id FROM users ORDER BY id DESC LIMIT 1').get().id;
  grant(uid, ['move_gym'], 'test', null);
  assert.equal((await c.get('/move/sessions/gym-full-body-debutante')).status, 200);
  assert.equal((await c.get('/move/exercises/kickback-poulie')).status, 200);
  assert.equal((await c.get('/move/sessions/home-full-body-debutante')).status, 402);
  // NOURISH : si la propriétaire le remet payant, le serveur le protège aussitôt
  assert.equal((await owner.put('/admin/settings', { paywall: PAID })).status, 200);
  const r = await c.get('/nourish/recipes/thieboudienne');
  assert.equal(r.status, 402);
  const list = await c.get('/nourish/recipes');
  assert.equal(list.body.recipes.length, 76);
  assert.equal(list.body.recipes[0].ingredients, undefined);
  await owner.put('/admin/settings', { paywall: FREE });
});

test('une offre sans prix ne peut pas être activée ni achetée', async () => {
  const r = await owner.patch('/admin/products/livre', { active: true });
  assert.equal(r.status, 400);
  const shop = await client().get('/shop');
  assert.ok(!shop.body.products.some(p => p.id === 'livre'));
});

test('codes d\'accès : uniques, usage unique, liés à un seul appareil', async () => {
  await owner.put('/admin/settings', { paywall: PAID });
  const gen = await owner.post('/admin/codes', { productId: 'girlyspace-integral', count: 3 });
  assert.equal(gen.status, 201);
  const codes = gen.body.codes;
  assert.equal(new Set(codes).size, 3);
  codes.forEach(c => assert.match(c, /^\d{6}$/));
  // Seule l'empreinte est conservée
  const list = await owner.get('/admin/codes');
  assert.ok(!JSON.stringify(list.body).includes(codes[0]));

  const a = client('appareil-A-0000000001');
  await register(a);
  assert.equal((await a.post('/shop/redeem', { code: codes[0] })).status, 200);
  assert.equal((await a.get('/nourish/recipes/thieboudienne')).status, 200);
  // Réutilisation refusée, par la même personne ou une autre
  assert.equal((await a.post('/shop/redeem', { code: codes[0] })).status, 409);
  const b = client();
  await register(b);
  assert.equal((await b.post('/shop/redeem', { code: codes[0] })).status, 409);
  // Même compte, autre appareil : accès refusé
  a.setDevice('appareil-B-0000000002');
  const other = await a.get('/nourish/recipes/thieboudienne');
  assert.equal(other.status, 403);
  assert.equal(other.body.code, 'other_device');
  // Un code révoqué ne fonctionne plus
  const id = (await owner.get('/admin/codes')).body.codes.find(c => c.status === 'unused').id;
  assert.equal((await owner.post(`/admin/codes/${id}/revoke`)).status, 200);
  await owner.put('/admin/settings', { paywall: FREE });
});

test('Wave manuel : aucun accès avant la validation de la propriétaire', async () => {
  assert.equal((await owner.patch('/admin/products/livre', { priceXof: 9500, active: true })).status, 200);
  const c = client();
  await register(c);
  const order = await c.post('/shop/checkout', { productId: 'livre', provider: 'wave_manual' });
  assert.equal(order.status, 200);
  assert.equal(order.body.waveNumber, '+221 78 511 95 81');
  await c.post(`/shop/orders/${order.body.orderId}/wave-reference`, { reference: 'TX12345' });
  assert.equal((await c.get('/book')).body.access, 'payment_required');
  assert.equal((await owner.post(`/admin/orders/${order.body.orderId}/validate`)).status, 200);
  assert.equal((await c.get('/book')).body.access, true);
  assert.equal((await c.get(`/shop/orders/${order.body.orderId}`)).body.order.status, 'paid');
});

test('Stripe non configuré : aucun paiement simulé', async () => {
  await owner.patch('/admin/products/livre', { priceEur: 14.9 });
  const c = client();
  await register(c);
  const r = await c.post('/shop/checkout', { productId: 'livre', provider: 'stripe' });
  assert.equal(r.status, 503);
  assert.equal((await c.get('/shop/orders')).body.orders.length, 0);
});

test('webhooks refusés sans signature valide', async () => {
  const r = await fetch(base + '/webhooks/wave', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Wave-Signature': 't=1,v1=abc' }, body: '{}' });
  assert.ok([400, 503].includes(r.status));
});

test('moodboard privé : invisible pour les autres, y compris ses images', async () => {
  const a = client(), b = client();
  await register(a); await register(b);
  const board = (await a.post('/moodboards', { title: 'Privé', visibility: 'private' })).body.board;
  assert.equal((await b.get(`/moodboards/${board.id}`)).status, 404);
  // Envoi d'une image (PNG minimal)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const up = await fetch(`${base}/moodboards/${board.id}/photos`, { method: 'POST', headers: { 'X-GS': '1', 'X-Device-Id': a.device, Cookie: await cookieOf(a) }, body: fd });
  assert.equal(up.status, 201);
  const img = (await up.json()).board.items[0].image;
  const asOwner = await fetch(base.replace('/api', '') + img, { headers: { Cookie: await cookieOf(a) } });
  assert.equal(asOwner.status, 200);
  const asOther = await fetch(base.replace('/api', '') + img, { headers: { Cookie: await cookieOf(b) } });
  assert.equal(asOther.status, 404);
  const anon = await fetch(base.replace('/api', '') + img);
  assert.equal(anon.status, 404);
  // Rendu public : visible par les membres
  await a.patch(`/moodboards/${board.id}`, { visibility: 'public' });
  assert.equal((await b.get(`/moodboards/${board.id}`)).status, 200);
});
// Récupère le cookie d'une cliente via un appel authentifié
async function cookieOf(c) {
  let ck = '';
  const orig = global.fetch;
  global.fetch = async (u, o) => { ck = o.headers.Cookie; return orig(u, o); };
  await c.get('/auth/me');
  global.fetch = orig;
  return ck;
}

test('communautés : un seul pays, sans tenir compte de la casse', async () => {
  const r = await owner.post('/admin/communities', { country: '  sénégal ', name: 'Doublon' });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  const list = (await client().get('/communities')).body.communities;
  assert.deepEqual(list.map(c => c.country).sort(), ['Canada', 'Espagne', 'France', 'Royaume-Uni', 'Sénégal'].sort());
});

test('chat : réservé aux membres de la communauté, blocage respecté', async () => {
  const a = client(), b = client();
  const ua = await register(a); await register(b);
  assert.equal((await a.post('/communities/1/messages', { body: 'Salut' })).status, 403);
  await a.post('/communities/1/join'); await b.post('/communities/1/join');
  assert.equal((await a.post('/communities/1/messages', { body: 'Salut à toutes' })).status, 201);
  assert.ok((await b.get('/communities/1/messages')).body.messages.some(m => m.body === 'Salut à toutes'));
  await b.post('/blocks', { userId: ua.id });
  assert.ok(!(await b.get('/communities/1/messages')).body.messages.some(m => m.author.id === ua.id));
});

test('amies : demande, acceptation, retrait', async () => {
  const a = client(), b = client();
  await register(a); const ub = await register(b);
  const ua = (await a.get('/auth/me')).body.user;
  assert.equal((await a.post('/friends/request', { userId: ub.id })).body.relation, 'sent');
  assert.equal((await b.get(`/users/${ua.username}`)).body.user.relation, 'received');
  assert.equal((await b.post(`/friends/${ua.id}/accept`)).body.relation, 'friends');
  assert.equal((await a.del(`/friends/${ub.id}`)).body.relation, 'none');
});

test('recettes : mise à l\'échelle des portions et liste de courses par unités compatibles', async () => {
  const c = client('appareil-recette-000003');
  await register(c);
  const two = (await c.get('/nourish/recipes/thieboudienne')).body.recipe;
  const four = (await c.get('/nourish/recipes/thieboudienne?servings=4')).body.recipe;
  assert.equal(two.servings, 2);
  assert.equal(four.servings, 4);
  assert.notDeepEqual(two.ingredients.map(i => i.text), four.ingredients.map(i => i.text));
  assert.equal(four.nutrition.estimate || four.nutrition.verified || !four.nutrition.available, true);
  await c.post('/nourish/shopping/recipe', { slug: 'thieboudienne', servings: 2 });
  await c.post('/nourish/shopping/recipe', { slug: 'thieboudienne', servings: 2 });
  const items = (await c.get('/nourish/shopping')).body.items;
  // Les deux ajouts identiques sont regroupés (même ingrédient, même famille d'unités)
  assert.ok(items.every(i => i.ids.length === 2 || i.ids.length >= 2));
  for (const i of items) assert.ok(!/undefined|NaN/.test(i.label), i.label);
});

test('MOVE : programme, séance manquée jamais déplacée automatiquement, douleur jamais reproposée', async () => {
  const c = client('appareil-move-00000004');
  await register(c);
  // Sans offre MOVE Maison, pas de programme à la maison
  assert.equal((await c.post('/move/programs/draft', { place: 'home', goal: 'fessiers', level: 'debutante', perWeek: 3, duration: 30, weeks: 4, equipment: ['tapis'], constraints: [] })).status, 402);
  const { db } = require('../server/db');
  require('../server/access').grant(db.prepare('SELECT id FROM users ORDER BY id DESC LIMIT 1').get().id, ['move_home'], 'test', null);
  const draft = await c.post('/move/programs/draft', { place: 'home', goal: 'fessiers', level: 'debutante', perWeek: 3, duration: 30, weeks: 4, equipment: ['tapis'], constraints: [] });
  assert.equal(draft.status, 201);
  const p = draft.body.program;
  assert.equal(p.status, 'draft');
  assert.equal(p.days.length, 12);
  const act = await c.post(`/move/programs/${p.id}/activate`, { startDate: new Date().toISOString().slice(0, 10) });
  const days = act.body.program.days;
  const firstDate = days[0].date;
  // Re-lecture : les dates ne bougent pas toutes seules
  const again = (await c.get('/move/programs/current')).body.program.days;
  assert.equal(again[0].date, firstDate);
  // Douleur : l'exercice disparaît des séances à venir et des alternatives
  const exId = days[0].exercises[0].id;
  assert.equal((await c.post('/move/pain', { exerciseId: exId })).status, 200);
  const after = (await c.get('/move/programs/current')).body.program.days;
  assert.ok(after.filter(d => d.status === 'planned').every(d => !d.exercises.some(x => x.id === exId)));
  const alt = await c.get(`/move/alternatives/${days[0].exercises[1].id}?day=${days[0].id}`);
  assert.ok(!alt.body.alternatives.some(a => a.id === exId));
  // Ajout manuel d'un exercice douloureux refusé
  const ed = await c.patch(`/move/days/${days[1].id}`, { exercises: [{ id: exId, sets: 3, reps: '10', rest: 60 }] });
  assert.equal(ed.status, 400);
});

test('codes de lancement : débloquent toutes les sections payantes, une seule fois, sur un seul appareil', async () => {
  const a = client('appareil-lancement-0001');
  await register(a);
  const r = await a.post('/shop/redeem', { code: '111111' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.keys.sort(), ['book', 'move_gym', 'move_home', 'nourish']);
  for (const k of ['book', 'nourish', 'move_home', 'move_gym']) assert.equal(r.body.access[k].access, true, k);
  const b = client();
  await register(b);
  assert.equal((await b.post('/shop/redeem', { code: '111111' })).status, 409);
  await owner.put('/admin/settings', { paywall: PAID });
  assert.equal((await a.get('/nourish/recipes/thieboudienne')).status, 200);
  a.setDevice('appareil-lancement-0002');
  assert.equal((await a.get('/nourish/recipes/thieboudienne')).body.code, 'other_device');
  await owner.put('/admin/settings', { paywall: FREE });
});

test('livre : extrait offert lisible, chapitres payants jamais envoyés sans accès', async () => {
  const c = client();
  await register(c);
  const book = (await c.get('/book')).body;
  assert.ok(book.chapters.length >= 2);
  const free = book.chapters.filter(ch => ch.free);
  assert.deepEqual(free.map(ch => ch.title), ['Avant de commencer…', 'L’amour']);
  assert.equal((await c.get(`/book/chapters/${free[1].id}`)).status, 200);
  const paid = book.chapters.find(ch => !ch.free);
  if (paid) {
    const r = await c.get(`/book/chapters/${paid.id}`);
    assert.equal(r.status, 402);
    assert.equal(r.body.chapter, undefined);
  }
});

test('livre : la conversion du manuscrit ne modifie aucun mot', () => {
  const { fromBlocks } = require('../server/content/book');
  const blocks = require('../content/book/extrait.json');
  const { chapters } = fromBlocks(blocks);
  const orig = blocks.filter(x => ['p', 'sub', 'q', 'l', 'sign'].includes(x[0])).map(x => x[1]);
  const back = chapters.flatMap(c => c.pages.flatMap(p => p.split('\n\n'))).map(l => l.replace(/^(## |> |@@ |~ )/, ''));
  assert.deepEqual(back, orig);
});

const JPEG = fs.readFileSync(path.join(__dirname, '..', 'public', 'img', 'communities', 'canada.jpg'));
const storyForm = (extra = {}) => {
  const fd = new FormData();
  fd.append('photo', new Blob([JPEG], { type: 'image/jpeg' }), 'p.jpg');
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return fd;
};

test('communautés : photos de couverture des 5 pays', async () => {
  const { communities } = (await client().get('/communities')).body;
  for (const k of ['france', 'senegal', 'royaume-uni', 'canada', 'espagne']) assert.ok(communities.some(c => c.cover === `/img/communities/${k}.jpg`), k);
});

test('stories : visibles 24 h par toutes, images protégées, réactions, signalement, blocage', async () => {
  const a = client(), b = client(), c = client();
  const ua = await register(a); const ub = await register(b); await register(c);
  assert.equal((await client().get('/stories')).status, 401);
  const bad = new FormData(); bad.append('photo', new Blob([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')], { type: 'image/jpeg' }), 'x.jpg');
  assert.equal((await a.post('/stories', bad)).status, 400);
  const r = await a.post('/stories', storyForm({ caption: 'Mon café du matin' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.story.id;
  // visible par une autre membre, avec sa relation
  const g = (await b.get('/stories')).body.groups.find(x => x.author.id === ua.id);
  assert.ok(g && g.stories[0].caption === 'Mon café du matin' && g.author.relation === 'none');
  assert.equal(g.stories[0].views, undefined);
  // image servie sans cache, jamais aux personnes non connectées
  const img = await b.get(`/stories/${id}/image/photo`);
  assert.equal(img.status, 200);
  assert.match(img.headers.get('cache-control'), /no-store/);
  assert.equal((await client().get(`/stories/${id}/image/photo`)).status, 401);
  const upId = require('../server/db').db.prepare('SELECT photo_upload_id p FROM stories WHERE id = ?').get(id).p;
  assert.equal((await b.get(`/media/${upId}`)).status, 404); // jamais par l'URL de médias générique
  // vue + réaction
  await b.post(`/stories/${id}/view`);
  assert.equal((await b.post(`/stories/${id}/react`, { emoji: '🔥' })).body.emoji, '🔥');
  assert.equal((await b.post(`/stories/${id}/react`, { emoji: '💩' })).status, 400);
  assert.equal((await a.post(`/stories/${id}/react`, { emoji: '🔥' })).status, 400);
  const mine = (await a.get('/stories')).body.groups.find(x => x.mine).stories[0];
  assert.equal(mine.views, 1);
  assert.deepEqual(mine.reactions, [{ emoji: '🔥', n: 1 }]);
  assert.equal((await a.get(`/stories/${id}/activity`)).body.viewers[0].emoji, '🔥');
  assert.equal((await b.get(`/stories/${id}/activity`)).status, 404);
  assert.ok((await a.get('/notifications')).body.notifications.some(n => n.type === 'story_reaction'));
  // blocage : la story disparaît pour la personne bloquée
  await c.post('/blocks', { userId: ua.id });
  assert.ok(!(await c.get('/stories')).body.groups.some(x => x.author.id === ua.id));
  assert.equal((await c.get(`/stories/${id}/image/photo`)).status, 404);
  // suppression par une autre : refusée ; par l'autrice : OK
  assert.equal((await b.del(`/stories/${id}`)).status, 403);
  assert.equal((await a.del(`/stories/${id}`)).status, 200);
  assert.equal((await b.get(`/stories/${id}/image/photo`)).status, 404);
  void ub;
});

test('stories : expiration après 24 h (base et fichiers supprimés)', async () => {
  const a = client(); await register(a);
  const id = (await a.post('/stories', storyForm())).body.story.id;
  const { db } = require('../server/db');
  const up = db.prepare('SELECT photo_upload_id p FROM stories WHERE id = ?').get(id).p;
  const file = db.prepare('SELECT file_name f FROM uploads WHERE id = ?').get(up).f;
  db.prepare("UPDATE stories SET expires_at = datetime('now', '-1 minute') WHERE id = ?").run(id);
  assert.equal((await a.get(`/stories/${id}/image/photo`)).status, 404);
  await a.get('/stories');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM stories WHERE id = ?').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM uploads WHERE id = ?').get(up).n, 0);
  assert.ok(!fs.existsSync(path.join(DATA, 'uploads', file)));
});

test('stories : masquées après 3 signalements', async () => {
  const a = client(); await register(a);
  const id = (await a.post('/stories', storyForm())).body.story.id;
  for (let i = 0; i < 3; i++) { const x = client(); await register(x); assert.equal((await x.post(`/stories/${id}/report`, { reason: 'contenu inapproprié' })).status, 201); }
  const v = client(); await register(v);
  assert.equal((await v.get(`/stories/${id}/image/photo`)).status, 404);
});

test('messages privés : uniquement entre amies, jamais en cas de blocage', async () => {
  const a = client(), b = client(), c = client();
  const ua = await register(a), ub = await register(b), uc = await register(c);
  assert.equal((await a.post(`/dm/${ub.username}`, { body: 'Coucou' })).status, 403);
  await a.post('/friends/request', { userId: ub.id });
  await b.post(`/friends/${ua.id}/accept`);
  const s = await a.post(`/dm/${ub.username}`, { body: 'Coucou ✦' });
  assert.equal(s.status, 201);
  assert.equal((await b.get('/notifications')).body.dmUnread, 1);
  const inbox = (await b.get('/dm')).body;
  assert.equal(inbox.conversations[0].user.id, ua.id);
  assert.equal(inbox.conversations[0].unread, 1);
  const t = (await b.get(`/dm/${ua.username}`)).body;
  assert.equal(t.messages[0].body, 'Coucou ✦');
  assert.equal(t.canWrite, true);
  assert.equal((await b.get('/notifications')).body.dmUnread, 0);
  // une tierce personne ne voit rien de la conversation
  assert.equal((await c.get('/dm')).body.conversations.length, 0);
  assert.equal((await c.get(`/dm/${ua.username}`)).body.messages.length, 0);
  assert.equal((await c.del(`/dm/messages/${s.body.message.id}`)).status, 404);
  // blocage : plus d'accès
  await b.post('/blocks', { userId: ua.id });
  assert.equal((await a.get(`/dm/${ub.username}`)).status, 404);
  assert.equal((await a.post(`/dm/${ub.username}`, { body: 'Tu es là ?' })).status, 404);
  void uc;
});

test('stories : capture d\'écran signalée par l\'app iPhone → autrice prévenue une fois', async () => {
  const a = client(), b = client();
  const ua = await register(a), ub = await register(b);
  const id = (await a.post('/stories', storyForm())).body.story.id;
  assert.equal((await b.post(`/stories/${id}/screenshot`)).status, 200);
  await b.post(`/stories/${id}/screenshot`);
  const notes = (await a.get('/notifications')).body.notifications.filter(n => n.type === 'story_screenshot');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].actor.id, ub.id);
  assert.match(notes[0].text, /capture d'écran/);
  assert.equal((await a.get('/stories')).body.groups.find(g => g.mine).stories[0].screenshots, 1);
  assert.equal((await a.get(`/stories/${id}/activity`)).body.viewers.find(v => v.id === ub.id).screenshots, 2);
  // sa propre story : rien n'est enregistré
  await a.post(`/stories/${id}/screenshot`);
  assert.equal((await a.get('/stories')).body.groups.find(g => g.mine).stories[0].screenshots, 1);
  void ua;
});

test('galerie : photos importées (Supabase) et enregistrables dans un moodboard', async () => {
  const a = client();
  await register(a);
  const beauty = (await a.get('/beauty')).body.items;
  const nails = beauty.filter(i => i.section === 'onglerie');
  assert.ok(nails.length > 50);
  assert.match(nails[0].image, /^https:\/\/.+\/galerie\/photos\/beauty-onglerie-/);
  assert.ok(nails[0].ratio > 0);
  const inspo = (await a.get('/inspo')).body.items;
  assert.ok(inspo.some(i => i.theme === 'Idées de stories'));
  const board = (await a.post('/moodboards', { title: 'Ongles', visibility: 'private' })).body.board;
  assert.equal((await a.post(`/moodboards/${board.id}/beauty`, { beautyId: nails[0].id })).status, 201);
  assert.equal((await a.post(`/moodboards/${board.id}/beauty`, { beautyId: nails[0].id })).status, 409);
  assert.equal((await a.post(`/moodboards/${board.id}/inspo`, { inspoId: inspo[0].id })).status, 201);
  const b = (await a.get(`/moodboards/${board.id}`)).body.board;
  assert.equal(b.items.length, 2);
  assert.equal(b.items[0].kind, 'beauty');
  assert.equal(b.items[0].image, nails[0].image);
  const list = (await a.get('/moodboards')).body.boards;
  assert.equal(list.find(x => x.id === board.id).cover, nails[0].image);
});
