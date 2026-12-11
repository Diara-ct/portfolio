'use strict';
// Adresse des photos hébergées (stockage Supabase, bucket public « galerie »).
// Modifiable avec la variable d'environnement MEDIA_BASE_URL (sans barre finale).
const MEDIA_BASE = (process.env.MEDIA_BASE_URL || 'https://fytfnplyyihjmjsgllsw.supabase.co/storage/v1/object/public/galerie').replace(/\/+$/, '');
module.exports = { MEDIA_BASE, mediaUrl: p => `${MEDIA_BASE}/${String(p).replace(/^\/+/, '')}` };
