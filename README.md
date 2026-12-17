# 📚 IDOSR 201 — Bibliothèque numérique de l'ISTAG-YM

> Projet de fin de formation (**PFE / PFA**) réalisé par **Oussama** ([@s7_osly](https://instagram.com/s7_osly)),
> stagiaire en **Infrastructure Digitale, option Systèmes et Réseaux (IDOSR)** à l'**ISTAG-YM** (OFPPT).

IDOSR 201 est une bibliothèque numérique dédiée aux cours de la formation professionnelle :
les stagiaires consultent et téléchargent les leçons de leur filière, les formateurs et
l'administration publient les documents, et un assistant intelligent répond aux questions
**uniquement à partir du contenu des documents publiés** — il explique, résume et retrouve
le bon cours, dans la langue de l'utilisateur.

<!-- Captures d'écran : déposez vos images dans docs/ puis décommentez.
![Connexion](docs/login.png)
![Bibliothèque](docs/bibliotheque.png)
![Assistant](docs/assistant.png)
-->

## 🎓 Filières

| Filière | Contenu |
|---|---|
| **Systèmes et Réseaux** | Infrastructure réseaux, sécurité, SDN, Cloud, virtualisation (M201, M206, M204, M210, M105…) |
| **Infographie** | Graphisme, UX/UI Design, enjeux digitaux |
| **Gestion** | Gestion des Entreprises, Gestion Commerciale et Gestion Marketing (un seul groupe) |
| **Intelligence Artificielle** | Introduction à l'IA, algorithmique Python, données NoSQL |
| **Développement Digital** | Projet web, programmation orientée objet, gestion des données MySQL, gestion de projet Agile (M109, M111, M203, M211…) |

## ✨ Fonctionnalités

- **Connexion par nom complet + CIN** : un seul formulaire de connexion — premier champ :
  le **nom complet** (insensible à la casse et aux espaces), deuxième champ : le mot de
  passe, qui est initialement le **CIN** de l'utilisateur (mots de passe hachés avec scrypt).
  Seul lien sous le formulaire : « Mot de passe oublié ? ».
- **Rôles** : l'administrateur (le directeur à la remise du projet) ajoute stagiaires,
  formateurs et administration par leur CIN depuis le tableau de bord.
- **Interfaces selon le rôle** : le stagiaire voit Bibliothèque, Assistant et Mon compte ;
  le formateur voit en plus Publier ; l'administrateur voit tout, dont Comptes & CIN.
  La publication est réservée à l'administrateur et aux formateurs (vérifié côté serveur) —
  les stagiaires lisent et téléchargent uniquement.
- **Bibliothèque** : recherche, filtre par filière, lecture PDF intégrée, téléchargement,
  PDF / présentations / documents / photos jusqu'à 25 Mo.
- **Assistant intelligent** : répond dans toutes les langues, uniquement depuis le texte des
  documents publiés (extrait automatiquement à la publication), explique et résume les leçons
  (objectifs + points clés, ex. « شرح ليا درس M106 »). Pour le catalogue démo, le PDF source
  est téléchargé et lu à la demande puis mis en cache. On peut aussi lui joindre une
  **image** à analyser ou un **PDF** à expliquer/résumer.
- **Discussion privée par compte** : chaque utilisateur ne voit que son propre chat avec
  l'assistant (menu ☰ en haut du chat → « Effacer la discussion » pour le vider).
- **Mot de passe oublié** : après connexion, chacun lie un **numéro de téléphone marocain**
  ou son **e-mail personnel** pour pouvoir changer son mot de passe.
- **Interface FR / العربية / EN** (avec RTL), **mode sombre/clair**, design façon chat
  (fond noir, bulles blanches pour l'utilisateur, bulles gris foncé pour l'assistant),
  mise en page **desktop** et mobile, boutons **Retour** sur chaque écran.

## 👥 Rôles et droits

| Rôle | Lire / télécharger | Publier | Gérer les comptes (CIN) | Section Administration |
|---|---|---|---|---|
| Administrateur | ✅ | ✅ | ✅ | ✅ |
| Formateur | ✅ | ✅ | ❌ | ❌ |
| Administration | ✅ | ✅ | ❌ | ✅ |
| Stagiaire | ✅ | ❌ | ❌ | ❌ (invisible) |

## 🏗️ Architecture

```
idosr-201/
├── server.js            # Serveur HTTP + API REST (Node.js, zéro dépendance)
├── lib/pdf.js           # Extraction de texte PDF (pour l'assistant)
├── public/              # Interface : index.html, style.css, app.js
├── scripts/
│   ├── import-lessons.js  # Télécharge + importe les 25 cours OFPPT catalogués
│   ├── create-admin.js    # Crée l'administrateur depuis le terminal
│   └── smoke-test.js      # Test de bout en bout
├── lessons/INDEX.md     # Catalogue des 25 cours OFPPT (liens sources)
├── data/                # Base JSON (créée au premier démarrage, non versionnée)
└── uploads/             # Documents publiés (non versionnés)
```

- **Backend** : Node.js ≥ 18, bibliothèque standard uniquement — aucune installation de
  paquets, aucun service payant. Stockage JSON + fichiers, idéal pour un hébergement simple
  par les formateurs.
- **Assistant** : par défaut, réponses extractives depuis le texte des documents (aucune clé
  requise). Si `AI_API_KEY` est définie (API compatible OpenAI), les réponses et l'analyse
  d'images passent par le modèle configuré, toujours ancrées dans les documents.

## 🚀 Installation

```bash
git clone https://github.com/david202019/idosr-201.git
cd idosr-201
node server.js
# → http://localhost:3000
```

Il n'y a **aucun formulaire de création de compte** sur la page de connexion. Le premier
administrateur se crée depuis le terminal (ou par variables d'environnement au premier
démarrage) :

```bash
node scripts/create-admin.js "Nom complet" VOTRE_CIN
# ou : ADMIN_NAME="Nom complet" ADMIN_CIN="VOTRE_CIN" node server.js
```

Connexion ensuite : **nom complet** dans le premier champ, **CIN** comme mot de passe.
L'administrateur ajoute ensuite stagiaires et formateurs (nom complet + CIN + rôle)
depuis « Comptes & CIN » ; chacun se connecte de la même façon.

Variables optionnelles (voir `.env.example`) : `PORT`, `ADMIN_NAME`, `ADMIN_CIN`,
`ADMIN_PASSWORD`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.

### Importer les cours OFPPT

Les 25 cours collectés (5 Réseaux, 4 Infographie, 6 Gestion, 5 IA, 5 Développement Digital) sont catalogués dans
[`lessons/INDEX.md`](lessons/INDEX.md) avec leurs liens sources. Les PDF ne sont pas
versionnés dans Git (c'est pourquoi la bibliothèque démarre vide) : une seule commande
les télécharge depuis leurs URLs sources et les importe dans la bibliothèque
(serveur arrêté, puis relancez-le) :

```bash
node scripts/import-lessons.js   # idempotent : relançable sans doublons
node server.js
```

### Termux (téléphone)

```bash
pkg install -y git nodejs
git clone https://github.com/david202019/idosr-201.git
cd idosr-201
node scripts/create-admin.js "Nom complet" VOTRE_CIN
node scripts/import-lessons.js
node server.js
# puis ouvrir http://localhost:3000 dans Chrome
```

Mise à jour : `git pull`, puis relancer `node server.js` (les comptes et documents
déjà créés dans `data/` et `uploads/` sont conservés).

### Tester

```bash
npm test   # connexion nom + CIN, rôles, publication, assistant — de bout en bout
```

## 🌐 Hébergement temporaire sur Vercel (démo, ~1 semaine)

Le projet est adapté à l'offre gratuite de **Vercel** (serverless, `api/index.js` +
`vercel.json`) :

1. Sur [vercel.com](https://vercel.com), connectez-vous avec GitHub et importez ce dépôt
   (**Add New → Project**), sans changer les réglages de build.
2. Dans **Environment Variables**, ajoutez `ADMIN_NAME` (nom complet de l'administrateur)
   et `ADMIN_CIN` (son CIN, mot de passe initial).
3. **Deploy** : Vercel donne une URL publique `https://….vercel.app` à partager.
4. Après la semaine de démo, supprimez le projet dans **Settings → Delete Project**.

Limites honnêtes de la démo : sans base externe, le stockage Vercel est éphémère
(`/tmp`) — comptes créés, sessions et documents publiés peuvent disparaître à chaque
redéploiement ou nouvelle instance ; le compte administrateur est recréé depuis les
variables d'environnement. La bibliothèque démarre avec le catalogue des 25 cours OFPPT
(liens vers les PDF sources). La publication de gros fichiers est limitée par Vercel
(~4,5 Mo par requête). Pour l'institut, hébergez `node server.js` sur un serveur
classique avec disque persistant.

### Comptes persistants sur Vercel (recommandé)

Pour que les comptes créés par l'administrateur survivent aux redéploiements, branchez
**Upstash Redis** (gratuit) : dans le projet Vercel, **Storage → Marketplace → Upstash
Redis → Create**, puis connectez-le au projet — Vercel ajoute automatiquement
`KV_REST_API_URL` / `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` /
`UPSTASH_REDIS_REST_TOKEN`). Redéployez : toute la base (comptes, discussions,
métadonnées des documents) est alors sauvegardée dans Redis à chaque modification.

Alternative sans Redis : la variable `SEED_USERS` (JSON) recrée les comptes de démo à
chaque démarrage, par exemple
`SEED_USERS=[{"name":"Nom Complet","cin":"XX0000","role":"stagiaire","branch":"reseaux"}]`
(rôles : `admin`, `formateur`, `administration`, `stagiaire`).

## 🔐 Sécurité

- Mots de passe hachés (scrypt + sel), sessions par jeton, aucun identifiant réel dans le code.
- Publication et gestion des comptes vérifiées côté serveur selon le rôle.
- Le mot de passe initial étant le CIN, chaque utilisateur est invité à le changer après
  avoir lié son téléphone ou son e-mail.

## 👤 Auteur

**Oussama — [@s7_osly](https://instagram.com/s7_osly)**
Stagiaire IDOSR, ISTAG-YM (OFPPT). Projet PFE/PFA : aider les stagiaires à retrouver,
lire et comprendre leurs cours depuis un seul endroit.

**Languages & tools** : `JavaScript` · `Node.js` · `HTML` · `CSS` · `JSON` · `Redis` · `scrypt` · `PDF` · `Git` · `GitHub` · `Vercel` · `Termux`
