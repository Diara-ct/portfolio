'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { HttpError } = require('./util');
const { seed } = require('./seed');
const auth = require('./auth');
const shop = require('./routes/shop');

function createApp() {
  seed();
  require('./music-autofill').autoStart();
  const app = express();
  // Derrière le proxy de Render, l'adresse IP réelle de la visiteuse est dans X-Forwarded-For : sans ce réglage,
  // tout le monde partagerait la même IP et les limites anti-force-brute bloqueraient toutes les membres à la fois.
  const tp = process.env.TRUST_PROXY ?? (process.env.RENDER ? '1' : '');
  app.set('trust proxy', tp ? (Number(tp) || tp) : false);
  app.disable('x-powered-by');
  const mediaOrigin = (() => { try { return new URL(require('./media').MEDIA_BASE).origin; } catch { return null; } })();
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:', 'https://i.ytimg.com', ...(mediaOrigin ? [mediaOrigin] : [])],
        frameSrc: ['https://www.youtube-nocookie.com', 'https://www.youtube.com'],
        mediaSrc: ["'self'", 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'", ...(mediaOrigin ? [mediaOrigin] : [])], frameAncestors: ["'none'"], objectSrc: ["'none'"],
        formAction: ["'self'", 'https://checkout.stripe.com', 'https://pay.wave.com'], upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }));

  // Webhooks : corps brut pour vérifier les signatures (avant le parseur JSON)
  app.post('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }), shop.stripeWebhook);
  app.post('/api/webhooks/wave', express.raw({ type: 'application/json', limit: '1mb' }), shop.waveWebhook);

  // Le manuscrit du livre (import par la propriétaire) dépasse la limite habituelle
  const jsonSmall = express.json({ limit: '200kb' }), jsonBook = express.json({ limit: '5mb' });
  app.use((req, res, next) => (req.path === '/api/admin/book/import' ? jsonBook : jsonSmall)(req, res, next));
  app.use(cookieParser());
  app.use(auth.loadUser);

  // Protection CSRF : toute requête d'écriture doit porter l'en-tête X-GS (impossible à ajouter depuis un autre site sans CORS)
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('x-gs') !== '1') return next(new HttpError(403, 'Requête refusée.', 'csrf'));
    next();
  });
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.use('/api/auth', auth.router);
  app.use('/api/nourish', require('./routes/nourish').router);
  app.use('/api/move', require('./routes/move').router);
  app.use('/api/communities', require('./routes/community').router);
  app.use('/api/stories', require('./routes/stories').router);
  app.use('/api/dm', require('./routes/dm').router);
  app.use('/api/book', require('./routes/book').router);
  app.use('/api/music', require('./routes/music').router);
  app.use('/api/shop', shop.router);
  app.use('/api/admin', require('./routes/admin').router);
  app.use('/api', require('./routes/content').router);
  app.use('/api', require('./routes/social').router);
  app.get('/api/home', (req, res) => res.json({ home: require('./db').getSetting('home', {}) }));
  app.use('/api', (req, res, next) => next(new HttpError(404, 'Ressource introuvable.')));

  const pub = path.join(__dirname, '..', 'public');
  // Interface (HTML, CSS, JS) : toujours revalidée, pour que chaque mise à jour s'affiche tout de suite.
  // Images et polices : gardées en cache (elles changent rarement).
  const prod = process.env.NODE_ENV === 'production';
  app.use(express.static(pub, {
    index: false,
    setHeaders(res, file) {
      if (/\.(css|js|html|webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
      else if (prod) res.setHeader('Cache-Control', 'public, max-age=86400');
    },
  }));
  // Numéro de version ajouté aux feuilles de style et au script principal : force le rechargement après une mise à jour
  const BUILD = (process.env.RENDER_GIT_COMMIT || String(Date.now())).slice(0, 10);
  const indexHtml = require('fs').readFileSync(path.join(pub, 'index.html'), 'utf8')
    .replace(/(href="\/css\/[\w-]+\.css)"/g, `$1?v=${BUILD}"`)
    .replace(/(src="\/js\/app\.js)"/, `$1?v=${BUILD}"`);
  app.get(/^\/(?!api\/).*/, (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('html').send(indexHtml); });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    if (err.code === 'LIMIT_FILE_SIZE') { status = 413; message = 'Fichier trop volumineux.'; }
    else if (err.name === 'MulterError') { status = 400; message = 'Envoi de fichier invalide.'; }
    else if (err.type === 'entity.too.large') { status = 413; message = 'Contenu trop volumineux.'; }
    else if (err.type === 'entity.parse.failed') { status = 400; message = 'Requête invalide.'; }
    if (status >= 500) { console.error(err); message = 'Une erreur est survenue. Réessaie dans un instant.'; }
    res.status(status).json({ error: message, code: err.code && typeof err.code === 'string' && !err.code.startsWith('LIMIT') && !err.code.startsWith('SQLITE') ? err.code : undefined, area: err.area });
  });
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`GirlySpace prêt sur http://localhost:${port}`));
}

module.exports = { createApp };
