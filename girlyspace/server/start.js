'use strict';
// Démarrage en production : restaure la base depuis Supabase (si configuré), lance le serveur, puis la sauvegarde continue.
const cloud = require('./cloud');

(async () => {
  try {
    await cloud.restore();
  } catch (e) {
    // Ne jamais démarrer sur une base vide si la copie distante n'a pas pu être lue : elle serait écrasée.
    console.error('[sauvegarde] restauration impossible, arrêt :', e.message);
    process.exit(1);
  }
  const { createApp } = require('./index');
  const { db } = require('./db');
  const port = Number(process.env.PORT) || 3000;
  // Diagnostic (sans afficher l'e-mail) : le compte propriétaire existe-t-il ?
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  if (!owner) console.log('[propriétaire] OWNER_EMAIL non défini');
  else console.log(`[propriétaire] OWNER_EMAIL défini ; compte correspondant : ${db.prepare('SELECT role FROM users WHERE email = ?').get(owner)?.role || 'aucun'} ; comptes au total : ${db.prepare('SELECT COUNT(*) n FROM users').get().n}`);
  createApp().listen(port, () => console.log(`GirlySpace prêt sur le port ${port}${cloud.ENABLED ? ' (sauvegarde Supabase active)' : ''}`));
  for (let i = 0; ; i++) {
    try { await cloud.startSync(db); break; } catch (e) { console.error('[sauvegarde] démarrage de la recopie, nouvel essai :', e.message); await new Promise(r => setTimeout(r, Math.min(60000, 5000 * 2 ** i))); }
  }
})();
