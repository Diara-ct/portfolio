'use strict';
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(process.env.DB_FILE || path.join(DATA_DIR, 'girlyspace.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  recovery_email TEXT,
  phone TEXT,
  password_hash TEXT NOT NULL,
  photo_upload_id INTEGER,
  theme_color TEXT NOT NULL DEFAULT 'bordeaux',
  bio TEXT NOT NULL DEFAULT '',
  show_full_name INTEGER NOT NULL DEFAULT 1,
  searchable INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','owner')),
  invite_code TEXT UNIQUE,
  invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,           -- avatar | moodboard | content | video | pdf
  file_name TEXT NOT NULL,         -- nom aléatoire sur le disque, jamais exposé
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS friendships (
  id INTEGER PRIMARY KEY,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (requester_id, addressee_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}',
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('user','message','moodboard')),
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS communities (
  id INTEGER PRIMARY KEY,
  country TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  flag TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',  -- photo de couverture (drapeau du pays)
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS communities_country_unique ON communities (lower(trim(country)));
CREATE TABLE IF NOT EXISTS community_members (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (community_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS messages_comm ON messages (community_id, id);
CREATE TABLE IF NOT EXISTS beauty_items (
  id INTEGER PRIMARY KEY,
  section TEXT NOT NULL CHECK (section IN ('spots','onglerie','coiffures')),
  category TEXT,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  upload_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  credit TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS inspo_items (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT '',
  upload_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  credit TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS moodboards (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cover_item_id INTEGER,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS moodboard_items (
  id INTEGER PRIMARY KEY,
  board_id INTEGER NOT NULL REFERENCES moodboards(id) ON DELETE CASCADE,
  upload_id INTEGER REFERENCES uploads(id) ON DELETE CASCADE,
  inspo_id INTEGER REFERENCES inspo_items(id) ON DELETE CASCADE,
  beauty_id INTEGER REFERENCES beauty_items(id) ON DELETE CASCADE,
  caption TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((upload_id IS NOT NULL) + (inspo_id IS NOT NULL) + (beauty_id IS NOT NULL) = 1)
);
CREATE TABLE IF NOT EXISTS recipes (
  slug TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  data TEXT NOT NULL,
  upload_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  nutrition_override TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL REFERENCES recipes(slug) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, slug)
);
CREATE TABLE IF NOT EXISTS shopping_items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_slug TEXT,
  recipe_title TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  qty REAL,
  unit TEXT,
  family TEXT,
  text TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  video_upload_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  published INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY,
  place TEXT NOT NULL CHECK (place IN ('home','gym')),
  data TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('draft','active','interrupted','completed')),
  answers TEXT NOT NULL,
  weeks INTEGER NOT NULL,
  start_date TEXT,
  reminders TEXT NOT NULL DEFAULT '{"enabled":false}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS program_days (
  id INTEGER PRIMARY KEY,
  program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  week INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  scheduled_date TEXT,
  session_id TEXT NOT NULL,
  exercises TEXT NOT NULL,         -- liste personnalisée [{id, sets, reps, rest}]
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','done','missed','skipped','interrupted')),
  completed_at TEXT,
  feedback TEXT
);
CREATE TABLE IF NOT EXISTS exercise_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  program_day_id INTEGER REFERENCES program_days(id) ON DELETE CASCADE,
  session_id TEXT,
  exercise_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('done','not_done','replaced')),
  replaced_by TEXT,
  sets_done INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS pain_flags (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, exercise_id)
);
CREATE TABLE IF NOT EXISTS book_chapters (
  id INTEGER PRIMARY KEY,
  part TEXT NOT NULL DEFAULT '',
  kicker TEXT NOT NULL DEFAULT '',  -- ex. « Chapitre 4 »
  title TEXT NOT NULL,
  pages TEXT NOT NULL,             -- JSON : tableau de pages (texte fourni par l'autrice)
  is_free INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS reading_progress (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  chapter_id INTEGER,
  page INTEGER NOT NULL DEFAULT 0,
  percent REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  grants TEXT NOT NULL,             -- JSON : clés de droits accordées
  price_eur_cents INTEGER,          -- NULL tant que la propriétaire n'a pas fixé de prix
  price_xof INTEGER,
  billing TEXT NOT NULL DEFAULT 'one_time' CHECK (billing IN ('one_time','monthly','yearly')),
  active INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  provider TEXT NOT NULL CHECK (provider IN ('stripe','wave','wave_manual')),
  status TEXT NOT NULL CHECK (status IN ('pending','awaiting_validation','paid','failed','cancelled','refunded')),
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  provider_ref TEXT,
  customer_ref TEXT,               -- référence de transaction Wave saisie par la cliente
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_provider_ref ON orders (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE TABLE IF NOT EXISTS entitlements (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  source TEXT NOT NULL,             -- order | code | admin
  source_ref TEXT,
  device_id TEXT,                   -- appareil lié à la première utilisation
  expires_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS entitlements_user ON entitlements (user_id, key);
CREATE TABLE IF NOT EXISTS access_codes (
  id INTEGER PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,               -- 2 derniers chiffres, pour l'administration
  product_id TEXT NOT NULL REFERENCES products(id),
  status TEXT NOT NULL DEFAULT 'unused' CHECK (status IN ('unused','redeemed','revoked')),
  label TEXT NOT NULL DEFAULT '',
  redeemed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  redeemed_device TEXT,
  redeemed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Stories éphémères (24 h) : photo principale + selfie facultatif, façon « instantané du quotidien »
CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  community_id INTEGER REFERENCES communities(id) ON DELETE SET NULL,
  photo_upload_id INTEGER NOT NULL,
  selfie_upload_id INTEGER,
  caption TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS stories_exp ON stories (expires_at);
CREATE TABLE IF NOT EXISTS story_views (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (story_id, user_id)
);
CREATE TABLE IF NOT EXISTS story_reactions (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, user_id)
);
-- Captures d'écran détectées par l'app iPhone (l'autrice est prévenue)
CREATE TABLE IF NOT EXISTS story_screenshots (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  n INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, user_id)
);
CREATE TABLE IF NOT EXISTS story_reports (
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, reporter_id)
);
-- Messages privés entre amies (low_id < high_id identifie la conversation)
CREATE TABLE IF NOT EXISTS dm_messages (
  id INTEGER PRIMARY KEY,
  low_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  high_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS dm_pair ON dm_messages (low_id, high_id, id);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Migrations légères (bases créées avec une version précédente)
const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
if (!cols('book_chapters').includes('kicker')) db.exec("ALTER TABLE book_chapters ADD COLUMN kicker TEXT NOT NULL DEFAULT ''");
// Photos hébergées (stockage Supabase) : adresse de l'image au lieu d'un fichier envoyé
for (const t of ['beauty_items', 'inspo_items']) if (!cols(t).includes('image_url')) db.exec(`ALTER TABLE ${t} ADD COLUMN image_url TEXT NOT NULL DEFAULT ''`);
for (const t of ['beauty_items', 'inspo_items']) if (!cols(t).includes('ratio')) db.exec(`ALTER TABLE ${t} ADD COLUMN ratio REAL`);
// Moodboards : on peut aussi y enregistrer une photo BEAUTY (reconstruction de la table pour la nouvelle contrainte)
if (!cols('moodboard_items').includes('beauty_id')) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`CREATE TABLE moodboard_items_new (
      id INTEGER PRIMARY KEY,
      board_id INTEGER NOT NULL REFERENCES moodboards(id) ON DELETE CASCADE,
      upload_id INTEGER REFERENCES uploads(id) ON DELETE CASCADE,
      inspo_id INTEGER REFERENCES inspo_items(id) ON DELETE CASCADE,
      beauty_id INTEGER REFERENCES beauty_items(id) ON DELETE CASCADE,
      caption TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK ((upload_id IS NOT NULL) + (inspo_id IS NOT NULL) + (beauty_id IS NOT NULL) = 1)
    );
    INSERT INTO moodboard_items_new (id, board_id, upload_id, inspo_id, caption, position, created_at)
      SELECT id, board_id, upload_id, inspo_id, caption, position, created_at FROM moodboard_items;
    DROP TABLE moodboard_items;
    ALTER TABLE moodboard_items_new RENAME TO moodboard_items;`);
  })();
  db.pragma('foreign_keys = ON');
}
if (!cols('communities').includes('cover')) db.exec("ALTER TABLE communities ADD COLUMN cover TEXT NOT NULL DEFAULT ''");
// Musique : chansons présentées avec le lecteur officiel YouTube intégré (aucun fichier audio ni parole stockés)
db.exec(`CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT NOT NULL DEFAULT '',
  year INTEGER,
  category TEXT NOT NULL DEFAULT '',
  youtube_id TEXT NOT NULL DEFAULT '',
  explicit INTEGER NOT NULL DEFAULT 0,
  about_fr TEXT NOT NULL DEFAULT '',
  about_en TEXT NOT NULL DEFAULT '',
  about_es TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS music_artists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#873F56',
  position INTEGER NOT NULL DEFAULT 0
)`);
if (!cols('music_artists').includes('image')) db.exec("ALTER TABLE music_artists ADD COLUMN image TEXT NOT NULL DEFAULT ''");
for (const c of ['bio_fr', 'bio_en', 'bio_es']) if (!cols('music_artists').includes(c)) db.exec(`ALTER TABLE music_artists ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
if (!cols('users').includes('last_seen_at')) db.exec('ALTER TABLE users ADD COLUMN last_seen_at TEXT');
if (!cols('communities').includes('created_by')) db.exec('ALTER TABLE communities ADD COLUMN created_by INTEGER REFERENCES users(id) ON DELETE SET NULL');

const getSetting = (key, fallback = null) => {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : fallback;
};
const setSetting = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));

module.exports = { db, DATA_DIR, getSetting, setSetting };
