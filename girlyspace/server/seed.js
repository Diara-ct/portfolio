'use strict';
// Initialisation idempotente du contenu : n'écrase jamais ce que la propriétaire a modifié dans l'administration.
const { db, getSetting, setSetting } = require('./db');
const { loadAll } = require('./content/recipes');
const { EXERCISES } = require('./content/exercises');
const { SESSIONS } = require('./content/sessions');
const { fromBlocks } = require('./content/book');
const { sha256 } = require('./util');
const fs = require('fs');
const path = require('path');

// Livre : l'extrait gratuit (avant-propos + chapitre 1) est versionné ; le manuscrit complet ne l'est JAMAIS
// (dépôt public). Il est lu depuis content/private/manuscrit.json (ou BOOK_MANUSCRIPT) s'il est présent sur le serveur,
// ou importé par la propriétaire depuis l'administration.
const EXTRAIT = path.join(__dirname, '..', 'content', 'book', 'extrait.json');
const MANUSCRIT = process.env.BOOK_MANUSCRIPT || path.join(__dirname, '..', 'content', 'private', 'manuscrit.json');

/** Remplace les chapitres par ceux du manuscrit (texte repris à l'identique). */
function importManuscript(blocks, source) {
  const { meta, chapters } = fromBlocks(blocks);
  db.transaction(() => {
    db.prepare('DELETE FROM reading_progress').run();
    db.prepare('DELETE FROM book_chapters').run();
    const ins = db.prepare('INSERT INTO book_chapters (part, kicker, title, pages, is_free, position) VALUES (?, ?, ?, ?, ?, ?)');
    chapters.forEach((c, i) => ins.run(c.part, c.kicker, c.title, JSON.stringify(c.pages), c.free ? 1 : 0, i));
    const cur = getSetting('book', BOOK_META);
    setSetting('book', { ...cur, title: meta.title || cur.title, author: meta.author || cur.author, parts: meta.parts.length ? meta.parts : cur.parts, chapterCount: chapters.filter(c => c.kicker).length || cur.chapterCount });
    setSetting('book_source', source);
  })();
  return { chapters: chapters.length, free: chapters.filter(c => c.free).length, pages: chapters.reduce((n, c) => n + c.pages.length, 0) };
}

function seedBook() {
  if (!getSetting('book')) setSetting('book', BOOK_META);
  const source = getSetting('book_source');
  if (source === 'manuscrit' || source === 'admin') return;
  if (fs.existsSync(MANUSCRIT)) {
    const r = importManuscript(JSON.parse(fs.readFileSync(MANUSCRIT, 'utf8')), 'manuscrit');
    console.log(`[livre] manuscrit importé : ${r.chapters} chapitres, ${r.pages} pages`);
  } else if (source !== 'extrait') importManuscript(JSON.parse(fs.readFileSync(EXTRAIT, 'utf8')), 'extrait');
}

// Codes de lancement : fournis par variable d'environnement (jamais dans le dépôt), créés une seule fois.
// GS_LAUNCH_CODES="123456,234567,…"  GS_LAUNCH_PRODUCT=girlyspace-integral (par défaut)
function seedLaunchCodes() {
  const list = String(process.env.GS_LAUNCH_CODES || '').split(/[\s,;]+/).filter(c => /^\d{6}$/.test(c));
  if (!list.length) return;
  const product = process.env.GS_LAUNCH_PRODUCT || 'girlyspace-integral';
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(product)) return console.error(`[codes] offre inconnue : ${product}`);
  const ins = db.prepare("INSERT OR IGNORE INTO access_codes (code_hash, hint, product_id, label) VALUES (?, ?, ?, 'Codes de lancement')");
  let added = 0;
  for (const c of list) added += ins.run(sha256(`gs-code:${c}`), c.slice(-2), product).changes;
  if (added) console.log(`[codes] ${added} code(s) de lancement ajouté(s)`);
}

const COMMUNITIES = [
  ['France', 'GirlySpace France', '🇫🇷', 'en France', '/img/communities/france.jpg'],
  ['Sénégal', 'GirlySpace Sénégal', '🇸🇳', 'au Sénégal', '/img/communities/senegal.jpg'],
  ['Royaume-Uni', 'GirlySpace Royaume-Uni', '🇬🇧', 'au Royaume-Uni', '/img/communities/royaume-uni.jpg'],
  ['Canada', 'GirlySpace Canada', '🇨🇦', 'au Canada', '/img/communities/canada.jpg'],
  ['Espagne', 'GirlySpace Espagne', '🇪🇸', 'en Espagne', '/img/communities/espagne.jpg'],
];

// Offres créées SANS prix et désactivées : la propriétaire fixe les prix avant toute mise en vente.
const PRODUCTS = [
  ['livre', 'Le livre « Ce que le cœur traverse »', 'Lecture intégrale dans l\'application, sur ordinateur ou mobile.', ['book']],
  ['girlyspace-integral', 'GirlySpace intégral', 'Le livre, NOURISH et MOVE maison et salle.', ['book', 'nourish', 'move_home', 'move_gym']],
];

// Offres MOVE remises en vente (décision de la propriétaire, décembre 2026) : prix fixés par elle dans l'administration.
const MOVE_PRODUCTS = [
  ['move-maison', 'MOVE — Maison', 'Les 14 séances à domicile et le programme personnalisé à la maison.', ['move_home']],
  ['move-salle', 'MOVE — Salle', 'Les 15 séances en salle et le programme personnalisé en salle.', ['move_gym']],
];

// Texte de présentation et extrait gratuit : repris à l'identique de la page du livre créée avec l'autrice.
const BOOK_META = {
  title: 'Ce que le cœur traverse',
  author: 'Diara Touré',
  tagline: 'Un livre de réflexions sur l\'amour, l\'attachement, l\'amitié, la solitude, le pardon et l\'amour de soi. Pour mettre des mots sur ce que l\'on traverse.',
  presentationTitle: 'Il y a des choses que l\'on traverse sans savoir les expliquer',
  presentation: 'Des rencontres qui nous marquent, des liens auxquels on s\'attache, des amitiés que l\'on pensait durables, des déceptions que l\'on n\'avait pas vues venir. Ce livre est une invitation à mettre des mots sur tout cela, et à se retrouver un peu au fil des pages.',
  quote: 'Parce que chacun, à sa manière, traverse quelque chose.',
  parts: ['Partie I — L’amour et ses illusions', 'Partie II — Quand ça fait mal', 'Partie III — L’amitié, cet autre amour', 'Partie IV — Ce qu’on traverse', 'Partie V — Se retrouver'],
  chapterCount: 24,
};

function seed() {
  db.transaction(() => {
    const insR = db.prepare('INSERT OR IGNORE INTO recipes (slug, category, data, position) VALUES (?, ?, ?, ?)');
    for (const r of loadAll()) insR.run(r.slug, r.category, JSON.stringify(r), r.position);

    const insE = db.prepare('INSERT OR IGNORE INTO exercises (id, data, position) VALUES (?, ?, ?)');
    EXERCISES.forEach((e, i) => insE.run(e.id, JSON.stringify(e), i));

    const insS = db.prepare('INSERT OR IGNORE INTO workout_sessions (id, place, data, position) VALUES (?, ?, ?, ?)');
    SESSIONS.forEach((s, i) => insS.run(s.id, s.place, JSON.stringify(s), i));

    if (!getSetting('seeded_communities')) {
      const insC = db.prepare('INSERT OR IGNORE INTO communities (country, name, flag, description, position) VALUES (?, ?, ?, ?, ?)');
      COMMUNITIES.forEach(([country, name, flag, where], i) => insC.run(country, name, flag, `Le chat de groupe des membres GirlySpace ${where}.`, i));
      setSetting('seeded_communities', true);
    }
    // Photos de couverture fournies par la propriétaire (posées une seule fois, modifiables ensuite dans l'administration)
    if (!getSetting('seeded_community_covers')) {
      const setCover = db.prepare("UPDATE communities SET cover = ? WHERE lower(country) = lower(?) AND cover = ''");
      COMMUNITIES.forEach(([country, , , , cover]) => setCover.run(cover, country));
      setSetting('seeded_community_covers', true);
    }

    const insP = db.prepare('INSERT OR IGNORE INTO products (id, name, description, grants, position) VALUES (?, ?, ?, ?, ?)');
    PRODUCTS.forEach(([id, name, desc, grants], i) => insP.run(id, name, desc, JSON.stringify(grants), i));

    // NOURISH et MOVE à la maison gratuits (décision de la propriétaire, décembre 2026) : les offres seules sont retirées de la boutique
    if (!getSetting('free_nourish_move_v1')) {
      setSetting('paywall', { ...getSetting('paywall', {}), nourish: false, move_home: false });
      for (const id of ['nourish', 'move-maison']) {
        // Supprimée si rien n'y fait référence ; sinon (commandes, codes d'accès) simplement désactivée
        const used = db.prepare('SELECT 1 FROM orders WHERE product_id = ?').get(id) || db.prepare('SELECT 1 FROM access_codes WHERE product_id = ?').get(id);
        if (used) db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(id);
        else db.prepare('DELETE FROM products WHERE id = ?').run(id);
      }
      setSetting('free_nourish_move_v1', true);
    }
    // Séances en salle gratuites (décision de la propriétaire) : on retire l'offre « MOVE — Salle » des bases existantes.
    if (!getSetting('gym_free_v1')) {
      const sold = db.prepare("SELECT 1 FROM orders WHERE product_id = 'move-salle'").get();
      if (sold) db.prepare("UPDATE products SET active = 0 WHERE id = 'move-salle'").run();
      else db.prepare("DELETE FROM products WHERE id = 'move-salle'").run();
      db.prepare("UPDATE products SET description = ?, grants = ? WHERE id = 'girlyspace-integral'").run('Le livre, NOURISH et MOVE maison.', JSON.stringify(['book', 'nourish', 'move_home']));
      const pw = getSetting('paywall', {});
      if (pw.move_gym !== undefined) setSetting('paywall', { ...pw, move_gym: false });
      setSetting('gym_free_v1', true);
    }
    // MOVE maison et salle redeviennent payants (décision de la propriétaire, 15 décembre 2026).
    // Une offre encore en base retrouve son prix ; une offre supprimée est recréée sans prix et reste
    // désactivée jusqu'à ce que la propriétaire fixe son prix. Les droits déjà accordés ne sont pas touchés.
    if (!getSetting('paid_move_v1')) {
      setSetting('paywall', { ...getSetting('paywall', {}), move_home: true, move_gym: true });
      MOVE_PRODUCTS.forEach(([id, name, desc, grants], i) => {
        const p = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
        if (!p) db.prepare('INSERT INTO products (id, name, description, grants, active, position) VALUES (?, ?, ?, ?, 0, ?)').run(id, name, desc, JSON.stringify(grants), 2 + i);
        else if (p.price_eur_cents != null || p.price_xof != null) db.prepare("UPDATE products SET active = 1, updated_at = datetime('now') WHERE id = ?").run(id);
      });
      db.prepare("UPDATE products SET description = ?, grants = ? WHERE id = 'girlyspace-integral'").run('Le livre, NOURISH et MOVE maison et salle.', JSON.stringify(['book', 'nourish', 'move_home', 'move_gym']));
      setSetting('paid_move_v1', true);
    }
    // Codes de lancement déjà utilisés quand la salle était gratuite : l'accès salle leur est ajouté
    // (décision de la propriétaire), sur le même appareil et avec le même état (révoqué, expiration) que le reste du code.
    if (!getSetting('launch_codes_gym_v1')) {
      const codes = db.prepare("SELECT id FROM access_codes WHERE label = 'Codes de lancement' AND status = 'redeemed'").all();
      for (const c of codes) {
        const ref = `code:${c.id}`;
        if (db.prepare("SELECT 1 FROM entitlements WHERE source = 'code' AND source_ref = ? AND key = 'move_gym'").get(ref)) continue;
        const e = db.prepare("SELECT * FROM entitlements WHERE source = 'code' AND source_ref = ? ORDER BY (key = 'move_home') DESC, id LIMIT 1").get(ref);
        if (e) db.prepare("INSERT INTO entitlements (user_id, key, source, source_ref, device_id, expires_at, revoked) VALUES (?, 'move_gym', 'code', ?, ?, ?, ?)").run(e.user_id, ref, e.device_id, e.expires_at, e.revoked);
      }
      setSetting('launch_codes_gym_v1', true);
    }

    // Musique : première chanson de démonstration (vidéo officielle à ajouter par la propriétaire dans l'administration).
    // Les textes sont des présentations écrites par GirlySpace : ni paroles ni traduction de paroles.
    if (!getSetting('seeded_music_v1')) {
      db.prepare('INSERT INTO songs (title, artist, album, year, category, explicit, about_fr, about_en, about_es, position) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 0)').run(
        "Ain't Shit", 'Doja Cat', 'Planet Her', 2021, 'Confiance en soi',
        "Extrait de l'album Planet Her, sorti en 2021, « Ain't Shit » est l'un des titres les plus directs de Doja Cat. Elle s'adresse à un homme qui attend beaucoup d'elle mais n'apporte rien à la relation, et elle lui fait comprendre, avec humour et beaucoup d'aplomb, qu'elle ne se contentera pas de moins que ce qu'elle mérite.\n\nLe message : connaître sa valeur, oser poser ses limites et garder son indépendance. Une chanson parfaite pour reprendre confiance en soi.",
        "Taken from the 2021 album Planet Her, “Ain't Shit” is one of Doja Cat's most outspoken tracks. She calls out a man who expects a lot from her but brings nothing to the relationship, and makes it clear, with humour and plenty of attitude, that she won't settle for less than she deserves.\n\nThe message: know your worth, dare to set boundaries and keep your independence. A perfect song for a confidence boost.",
        "Del álbum Planet Her, publicado en 2021, «Ain't Shit» es una de las canciones más directas de Doja Cat. Se dirige a un hombre que espera mucho de ella pero no aporta nada a la relación, y le deja claro, con humor y mucha seguridad, que no se conformará con menos de lo que merece.\n\nEl mensaje: conocer tu valor, atreverte a poner límites y mantener tu independencia. Una canción perfecta para recuperar la confianza en ti misma.");
      setSetting('seeded_music_v1', true);
    }
    // Vidéo officielle Vevo (« Doja Cat - Ain't Shit (Official Live Performance) »), posée une seule fois, modifiable ensuite
    if (!getSetting('seeded_music_video_v1')) {
      db.prepare("UPDATE songs SET youtube_id = '13MvatpPQv4' WHERE title = 'Ain''t Shit' AND artist = 'Doja Cat' AND youtube_id = ''").run();
      setSetting('seeded_music_video_v1', true);
    }
  })();
  seedMusic();
  seedBook();
  seedLaunchCodes();
  seedGallery();
}

/** Galeries BEAUTY et INSPO : photos de la propriétaire, hébergées dans le stockage Supabase (content/galerie/galerie.json). */
function seedGallery() {
  const file = path.join(__dirname, '..', 'content', 'galerie', 'galerie.json');
  if (!fs.existsSync(file)) return;
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (getSetting('gallery_version') === m.version) return;
  const { mediaUrl } = require('./media');
  const has = t => db.prepare(`SELECT 1 FROM ${t} WHERE image_url = ?`);
  const insB = db.prepare('INSERT INTO beauty_items (section, category, image_url, ratio, position) VALUES (?, ?, ?, ?, ?)');
  const insI = db.prepare('INSERT INTO inspo_items (theme, image_url, ratio, position) VALUES (?, ?, ?, ?)');
  let n = 0;
  db.transaction(() => {
    m.items.forEach((it, i) => {
      const url = mediaUrl((m.base || '') + it.file);
      const ratio = it.w && it.h ? Math.round((it.h / it.w) * 1000) / 1000 : null;
      if (it.kind === 'beauty') { if (!has('beauty_items').get(url)) { insB.run(it.section, it.category, url, ratio, i); n++; } }
      else if (!has('inspo_items').get(url)) { insI.run(it.theme, url, ratio, i); n++; }
    });
    setSetting('gallery_version', m.version);
  })();
  console.log(`[galerie] ${n} photo(s) ajoutée(s)`);
}

/** MUSIQUE : catalogue (content/music/catalog.json). Chaque chanson n'est ajoutée qu'une fois : si la propriétaire la supprime, elle ne revient pas. */
function seedMusic() {
  const file = path.join(__dirname, '..', 'content', 'music', 'catalog.json');
  let cat;
  try { cat = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
  const slug = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const seen = new Set(getSetting('music_catalog_seen', []));
  let added = 0;
  db.transaction(() => {
    const upA = db.prepare('INSERT INTO music_artists (name, slug, color, position) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET color = excluded.color, position = excluded.position');
    const exists = db.prepare('SELECT 1 FROM songs WHERE lower(artist) = lower(?) AND lower(title) = lower(?)');
    const insS = db.prepare('INSERT INTO songs (title, artist, album, year, youtube_id, position) VALUES (?, ?, ?, ?, ?, ?)');
    const fixPos = db.prepare("UPDATE songs SET position = ?, album = CASE WHEN album = '' THEN ? ELSE album END WHERE lower(artist) = lower(?) AND lower(title) = lower(?)");
    cat.artists.forEach((a, ai) => {
      upA.run(a.name, slug(a.name), a.color || '#873F56', ai);
      a.songs.forEach(([title, yt, year, album], si) => {
        const key = `${a.name}|${title}`.toLowerCase();
        const pos = ai * 1000 + si;
        if (exists.get(a.name, title)) { if (!seen.has(key)) fixPos.run(pos, album || '', a.name, title); }
        else if (!seen.has(key)) { insS.run(title, a.name, album || '', year || null, yt, pos); added++; }
        seen.add(key);
      });
    });
    setSetting('music_catalog_seen', [...seen]);
  })();
  if (added) console.log(`[musique] ${added} chanson(s) ajoutée(s) au catalogue`);
  const dir = path.join(__dirname, '..', 'public', 'img', 'vinyles');
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')); } catch { /* aucun dossier */ }
  const setImg = db.prepare("UPDATE music_artists SET image = ? WHERE slug = ? AND image = ''");
  for (const f of files) setImg.run(`/img/vinyles/${f}`, f.replace(/\.jpg$/, ''));
  applyBios();
}

/** Biographies des artistes (content/music/bios.json), posées seulement si la propriétaire n'en a pas écrit. */
function applyBios() {
  let bios = {};
  try { bios = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'music', 'bios.json'), 'utf8')); } catch { return; }
  const up = db.prepare("UPDATE music_artists SET bio_fr = ?, bio_en = ?, bio_es = ? WHERE slug = ? AND bio_fr = '' AND bio_en = '' AND bio_es = ''");
  for (const [slug, [fr, en, es]] of Object.entries(bios)) up.run(fr, en, es, slug);
}

module.exports = { seed, importManuscript, applyBios };
