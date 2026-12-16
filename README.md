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

## ✨ Fonctionnalités

- **Connexion par CIN** : page de connexion séparée, l'identifiant est le CIN du stagiaire
  et le mot de passe initial est le même CIN (mots de passe hachés avec scrypt).
- **Rôles** : l'administrateur (le directeur à la remise du projet) ajoute stagiaires,
  formateurs et administration par leur CIN depuis le tableau de bord.
- **Publication réservée** à l'administrateur et aux formateurs — les stagiaires lisent et
  téléchargent uniquement, et ne voient que leur propre interface (pas de section administration).
- **Bibliothèque** : recherche, filtre par filière, lecture PDF intégrée, téléchargement,
  PDF / présentations / documents / photos jusqu'à 25 Mo.
- **Assistant intelligent** : répond dans toutes les langues, uniquement depuis le texte des
  documents publiés (extrait automatiquement à la publication), explique et résume les leçons.
  On peut aussi lui joindre une **image** à analyser ou un **PDF** à expliquer/résumer.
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

## 🛠️ Langages et outils utilisés

| Partie | Langage / outil | Rôle |
|---|---|---|
| Backend | **JavaScript (Node.js ≥ 18)** | Serveur HTTP, API REST, authentification par CIN, gestion des rôles |
| Frontend | **HTML5, CSS3, JavaScript** | Interface FR / العربية / EN, mode sombre/clair, design façon chat, responsive desktop et mobile |
| Données | **JSON** + système de fichiers | Comptes, sessions et catalogue des documents ; fichiers publiés dans `uploads/` |
| Documents | **PDF** (extraction de texte maison, `lib/pdf.js`) | Lecture intégrée et texte extrait pour l'assistant intelligent |
| Sécurité | **scrypt** (module `crypto` de Node.js) | Hachage des mots de passe avec sel, sessions par jeton |
| Assistant | **API compatible OpenAI** (optionnelle, `AI_API_KEY`) | Réponses et analyse d'images ancrées dans les documents ; sans clé, réponses extractives |
| Versionnement | **Git / GitHub** | Hébergement du code source et suivi des versions |
| Tests | **Node.js** (`scripts/smoke-test.js`) | Test de bout en bout : connexion, rôles, publication, assistant |

Aucune dépendance externe : le projet tourne avec la bibliothèque standard de Node.js
uniquement, sans `npm install`, ce qui simplifie l'hébergement par les formateurs.

## 🏗️ Architecture

```
idosr-201/
├── server.js            # Serveur HTTP + API REST (Node.js, zéro dépendance)
├── lib/pdf.js           # Extraction de texte PDF (pour l'assistant)
├── public/              # Interface : index.html, style.css, app.js
├── scripts/
│   ├── import-lessons.js  # Import en masse des cours depuis lessons/
│   └── smoke-test.js      # Test de bout en bout
├── lessons/INDEX.md     # Catalogue des 20 cours OFPPT (liens sources)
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

Au premier démarrage, créez le compte administrateur depuis la page de connexion
(nom + CIN), ou définissez-le par variables d'environnement :

```bash
ADMIN_NAME="Oussama" ADMIN_CIN="VOTRE_CIN" PORT=3000 node server.js
```

Variables optionnelles (voir `.env.example`) : `PORT`, `ADMIN_NAME`, `ADMIN_CIN`,
`ADMIN_PASSWORD`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.

### Importer les cours OFPPT

Les 20 cours collectés (5 Réseaux, 4 Infographie, 6 Gestion, 5 IA) sont catalogués dans
[`lessons/INDEX.md`](lessons/INDEX.md) avec leurs liens sources. Les PDF ne sont pas
versionnés dans Git ; placez-les dans `lessons/<filiere>/` puis :

```bash
ADMIN_CIN=... node scripts/import-lessons.js
```

### Tester

```bash
npm test   # connexion CIN, rôles, publication, assistant — de bout en bout
```

## 🔐 Sécurité

- Mots de passe hachés (scrypt + sel), sessions par jeton, aucun identifiant réel dans le code.
- Publication et gestion des comptes vérifiées côté serveur selon le rôle.
- Le mot de passe initial étant le CIN, chaque utilisateur est invité à le changer après
  avoir lié son téléphone ou son e-mail.

## 👤 Auteur

**Oussama — [@s7_osly](https://instagram.com/s7_osly)**
Stagiaire IDOSR, ISTAG-YM (OFPPT). Projet PFE/PFA : aider les stagiaires à retrouver,
lire et comprendre leurs cours depuis un seul endroit.
