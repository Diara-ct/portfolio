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
  createApp().listen(port, () => console.log(`GirlySpace prêt sur le port ${port}${cloud.ENABLED ? ' (sauvegarde Supabase active)' : ''}`));
  for (let i = 0; ; i++) {
    try { await cloud.startSync(db); break; } catch (e) { console.error('[sauvegarde] démarrage de la recopie, nouvel essai :', e.message); await new Promise(r => setTimeout(r, Math.min(60000, 5000 * 2 ** i))); }
  }
})();
