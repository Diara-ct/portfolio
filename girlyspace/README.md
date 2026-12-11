# GirlySpace

Plateforme féminine premium, en web app et en application iOS. Elle réunit :

- **MOVE** : programme sportif sur mesure, séances maison (payantes) et salle (gratuites), exercices démontrés ;
- **NOURISH** : 76 recettes ;
- **BEAUTY** : galeries éditoriales ;
- **CONNECT** : communautés par pays ;
- **INSPO** : inspirations et moodboards ;
- le livre **« Ce que le cœur traverse »**.

Univers visuel « Burgundy Luxury » : polices Poppins et Cormorant Garamond.

## Démarrer en local

```bash
cd girlyspace
npm install
OWNER_EMAIL=ton@email.com npm start      # http://localhost:3000
npm test                                  # tests d'intégration (node --test)
```

Le compte créé avec l'adresse `OWNER_EMAIL` est automatiquement **propriétaire** : il donne accès à l'administration (`/#/admin`). Les droits sont vérifiés côté serveur sur chaque route.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `OWNER_EMAIL` | E-mail du compte propriétaire (administration). |
| `PUBLIC_URL` | Adresse publique du site, par exemple `https://girlyspace.app`. Sert aux retours de paiement et aux liens d'invitation. |
| `DATA_DIR` | Dossier de la base SQLite et des fichiers envoyés. Défaut : `./data`. À placer sur un **disque persistant** et à sauvegarder. |
| `PORT`, `TRUST_PROXY`, `NODE_ENV` | Port d'écoute ; `TRUST_PROXY=1` derrière un hébergeur ; `NODE_ENV=production` en production. |
| `STRIPE_SECRET_KEY` (ou `KEY_STRIPE`), `STRIPE_WEBHOOK_SECRET` | Paiement par carte (Stripe Checkout). Une clé restreinte `rk_live_` suffit : Checkout Sessions en écriture, PaymentIntents en lecture. |
| `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` | Paiement Wave automatique (API marchande Wave, en XOF). |
| `SMTP_URL`, `MAIL_FROM` | Envoi des e-mails de réinitialisation du mot de passe. |
| `GS_LAUNCH_CODES` | Codes de lancement à 6 chiffres, séparés par des virgules. Ils sont créés au démarrage, une seule fois. |
| `GS_LAUNCH_PRODUCT` | Offre débloquée par ces codes. Défaut : `girlyspace-integral`, soit toutes les sections payantes. |
| `BOOK_MANUSCRIPT` | Chemin du manuscrit complet. Défaut : `content/private/manuscrit.json`. |

## Le livre « Ce que le cœur traverse »

- Le texte est affiché **à l'identique** : aucun mot n'est modifié, et un test le vérifie.
- La mise en page est calculée automatiquement :
  - parties et chapitres ;
  - citations d'ouverture ;
  - intertitres ;
  - lettres « À toi qui lis ces mots » ;
  - signature.
- **L'avant-propos et le chapitre 1 sont offerts.** Les autres chapitres ne sont envoyés par le serveur qu'aux lectrices ayant l'accès.
- **Le manuscrit complet n'est jamais versionné**, car le dépôt GitHub est public.
  - Seul l'extrait gratuit est dans le dépôt : `content/book/extrait.json`.
  - Le dossier `content/private/` est ignoré par Git.
- **Pour mettre le livre complet en ligne**, au choix :
  1. Administration › Livre › « Importer le manuscrit (book.json) ». C'est le plus simple.
  2. Déposer `book.json` sur le serveur, dans `content/private/manuscrit.json` ou à l'emplacement indiqué par `BOOK_MANUSCRIPT`.
- **Couverture officielle :** `public/img/book-cover.jpg`. Elle est remplaçable depuis l'administration. Un PDF facultatif peut aussi être ajouté ; il n'est téléchargeable qu'avec l'accès.

## Codes d'accès

- **Format :** 6 chiffres.
- **Usage unique :** un code est lié au compte et à **l'appareil** qui l'utilise. Sur un autre appareil, l'accès est refusé.
- **Changement d'appareil :** administration › Comptes › « Changer d'appareil ».
- **Création :** administration › Codes d'accès. Les codes ne s'affichent qu'une fois ; seule leur empreinte est conservée.
- **Codes de lancement :** placer la liste dans `GS_LAUNCH_CODES` sur le serveur. Ne jamais les écrire dans le dépôt.

## Paiements

Aucun paiement n'est simulé. Un accès n'est accordé qu'après confirmation du prestataire, par webhook signé ou vérification serveur, ou après validation manuelle d'un transfert Wave. Toutes les offres sont créées **sans prix et inactives** : la propriétaire fixe chaque prix dans Administration › Offres et prix.

### Stripe (carte bancaire)

1. Crée un compte sur stripe.com et renseigne tes coordonnées bancaires dans le tableau de bord Stripe, jamais dans l'application.
2. Copie la clé secrète dans `STRIPE_SECRET_KEY`.
3. Développeurs › Webhooks : ajoute l'adresse `https://TON-DOMAINE/api/webhooks/stripe` avec ces événements :
   - `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` ;
   - `customer.subscription.deleted`, `charge.refunded`.

   Copie ensuite le secret de signature dans `STRIPE_WEBHOOK_SECRET`.

### Wave (Sénégal)

- **Transfert manuel**, actif par défaut. La cliente envoie le montant au **+221 78 511 95 81** et saisit l'identifiant de la transaction. Tu vérifies la réception dans Wave, puis tu valides dans Administration › Commandes.
- **API marchande Wave**, automatique. Demande un compte Wave Business, puis renseigne `WAVE_API_KEY`. Le webhook se trouve à `https://TON-DOMAINE/api/webhooks/wave` ; son secret va dans `WAVE_WEBHOOK_SECRET`.

## Application iOS (App Store)

L'application iOS est un conteneur Capacitor qui affiche le site déployé.

- **Fichiers :**
  - `capacitor.config.json` ;
  - icône dans `resources/icon.png` (le G bordeaux) ;
  - écran de démarrage dans `resources/splash.png` ;
  - visuel de couverture App Store dans `resources/appstore/`.
- **Prérequis :**
  - un **compte Apple Developer** (99 $/an) ;
  - un **Mac avec Xcode** ;
  - le site **déployé en HTTPS**.

**Étapes**

1. Déploie le serveur : Render, Railway, Fly.io ou un VPS, avec un disque persistant pour `DATA_DIR`.
2. Dans `capacitor.config.json`, remplace `server.url` par ton domaine.
3. Sur le Mac :
   ```bash
   npm install
   npx cap add ios
   npx cap sync ios
   npm run ios:native
   npx cap open ios
   ```
   - La commande `npm run ios:native` installe le module d'alerte de capture d'écran. Elle peut être relancée sans risque après chaque `npx cap sync ios`.
   - L'outil Capacitor demande **Node.js 24 ou plus récent** sur le Mac.
4. Dans Xcode : choisis l'équipe de signature et l'identifiant `com.girlyspace.app`, ajoute l'icône (`resources/icon.png`), puis Product › Archive › Distribute.
5. Dans App Store Connect, fiche de l'app :
   - captures d'écran et description ;
   - politique de confidentialité ;
   - **suppression de compte**, déjà disponible dans Profil › Sécurité.

**Règles Apple à connaître**

- **Achats intégrés (règle 3.1.1).** Dans une app iOS, les contenus numériques (livre, recettes, séances) doivent être vendus via **l'achat intégré d'Apple**. Stripe, Wave et les codes de déblocage n'y sont pas autorisés.
  - L'app iOS **masque donc automatiquement la boutique et la saisie de codes**.
  - Les accès achetés sur le site fonctionnent dans l'app.
  - Pour vendre dans l'app iOS, il faudra ajouter l'achat intégré, par exemple avec RevenueCat ou StoreKit.
- **Fonctionnalités (règle 4.2).** Une app qui se contente d'afficher un site peut être refusée. GirlySpace comporte des fonctionnalités d'application (compte, suivi sportif, communautés, lecture), mais le risque n'est pas nul.

## CONNECT : communautés, stories, messages privés

- **Communautés** : une par pays, avec la photo du pays en couverture (`public/img/communities/`). Pour changer une photo : Administration → Communautés → « Photo ».
- **Stories éphémères (24 h)** : une photo du moment et un selfie facultatif. Les photos sont redimensionnées sur le téléphone, ce qui supprime aussi les données GPS. La story est visible par toutes les membres connectées pendant 24 h. Après 24 h, elle est supprimée définitivement, fiche et fichiers compris. Les membres peuvent réagir avec ❤️ 🔥 😍 😂 👏 🥹. L'autrice voit qui a vu sa story et qui a réagi. Signalement possible : une story signalée 3 fois est masquée. Le blocage est respecté.
- **Protection des photos** : les images ne sont jamais servies par une adresse publique ni mises en cache. Elles sont dessinées dans un canevas, ce qui supprime « Enregistrer l'image » et l'appui long. L'image se floute dès que l'application perd le focus, et le pseudo de la personne qui regarde est incrusté en filigrane. ⚠️ Aucune application, web ou iOS, ne peut empêcher techniquement une capture d'écran du téléphone. Ces mesures la découragent et la rendent traçable. Dans l'app iPhone, le module natif `native/ios/ScreenshotGuard.swift` ajoute deux protections :
  - une **capture d'écran** est détectée : l'autrice reçoit une notification « … a fait une capture d'écran de ta story 📸 », une seule par personne et par story. La capture apparaît aussi dans ses vues (📸) ;
  - pendant un **enregistrement ou une recopie de l'écran**, la story est floutée et mise en pause.
  Sur le site web, les captures ne peuvent pas être détectées.
- **Messages privés** : uniquement entre amies (demande acceptée), et jamais s'il y a un blocage. On peut ajouter une membre depuis sa story ou depuis le chat de la communauté.

## Contenus

- **Recettes :** `content/recipes/*.txt` (76). Le contenu culinaire n'est pas modifié sans ta validation, et chaque modification faite dans l'administration est journalisée.
- **Exercices et séances :** `server/content/`. Chaque exercice est démontré par une animation. Une vraie vidéo (MP4) peut la remplacer : Administration › Exercices.
- **Beauty :** trois rubriques fixes, gérées uniquement par la propriétaire.
  - Spots.
  - Onglerie : French, Carré, Forme arrondie, Forme amande, Forme pointue.
  - Coiffures : Tresses africaines, Tissage.
- **Inspo :** thèmes libres (Poses, Outfits, Ongles…).
- **Images :** n'importe que des images dont tu possèdes les droits ou pour lesquelles tu as une autorisation. Les images Pinterest ne sont pas libres de droits.

## Sécurité

- **Sessions :** cookie `httpOnly`, protection CSRF par l'en-tête `X-GS`, politique CSP, limitation des tentatives.
- **Mots de passe :** hachés avec bcrypt.
- **Fichiers envoyés :** type vérifié par signature et nom aléatoire. Ils sont servis uniquement via `/api/media/:id`, avec contrôle des droits. Les moodboards privés restent privés, y compris leurs images.
- **Données personnelles :** l'e-mail, l'e-mail de secours et le téléphone ne sont jamais publics. Aucun accès au carnet d'adresses.

## Galeries photo (Beauty / Inspo)

- Les photos sont hébergées dans le stockage **Supabase** (bucket public `galerie`, projet « girlyspace ») : elles ne sont **pas** dans ce dépôt.
- `content/galerie/galerie.json` liste les photos (rubrique, catégorie, dimensions). Au démarrage, `seedGallery()` les ajoute une seule fois (réglage `gallery_version`).
- Pour changer d'hébergement : variable `MEDIA_BASE_URL` (serveur) et `public/js/config.js` (couvertures de l'accueil).
- Les membres peuvent enregistrer une photo dans un moodboard ou sur leur téléphone (feuille de partage iOS → « Enregistrer l'image »).

## Mise en ligne (Render)

1. Créer un compte sur render.com, puis **New → Blueprint** et choisir ce dépôt : `render.yaml` (à la racine) crée le service `girlyspace` (offre gratuite : la base et les fichiers des membres sont sauvegardés en continu dans Supabase, voir ci-dessous).
2. Renseigner dans le tableau de bord : `OWNER_EMAIL` (le compte inscrit avec cet e-mail devient administratrice), `PUBLIC_URL` (adresse du site), les clés Stripe / Wave et, si besoin, `GS_LAUNCH_CODES` et l'envoi d'e-mails (`SMTP_URL`, `MAIL_FROM`).
3. Une fois en ligne : s'inscrire avec l'e-mail propriétaire, puis **Administration → Livre → Importer le manuscrit**, et fixer les prix dans **Administration → Offres**.
4. Webhooks : Stripe → `https://<adresse>/api/webhooks/stripe`, Wave → `https://<adresse>/api/webhooks/wave`.

### Sauvegarde continue dans Supabase (`server/cloud.js`)

Render gratuit n'a pas de disque permanent : avec `SUPABASE_SECRET_KEY`, le serveur (`npm start` → `server/start.js`)
- restaure la dernière copie de la base depuis le bucket privé `donnees` **avant** de démarrer (et refuse de démarrer si elle est illisible, pour ne jamais l'écraser par une base vide) ;
- recopie la base quelques secondes après chaque modification, et une dernière fois à l'arrêt ou à la mise en veille ;
- copie les fichiers envoyés (stories, moodboards, avatars, contenus) dans `donnees/girlyspace/fichiers/`, re-téléchargés à la demande ;
- garde une copie datée par jour (14 jours) dans `donnees/girlyspace/sauvegardes/`.
Limite de l'offre gratuite Supabase : 50 Mo par fichier (vidéos d'exercices plus lourdes : à compresser).
