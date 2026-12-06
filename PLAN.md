# Vidar — Plan de développement

Application personnelle de suivi de musculation, déployée sur `vidar.sleipnir.ovh`.
Base technique : template `bun-expo-fastify-mongo-template` (Bun, Expo/React Native,
Fastify, MongoDB). Ce plan suit les conventions du dépôt décrites dans `CLAUDE.md`.

## 1. Principes directeurs

- **Offline-first** : SQLite local est la source de vérité de l'UI. Lancer, dérouler et
  terminer une séance fonctionne intégralement sans réseau. Le serveur ne sert qu'à la
  synchronisation asynchrone.
- **Snapshot** : une séance réalisée est une copie figée du modèle au lancement.
  Modifier un modèle ensuite ne change jamais l'historique.
- **Android et iOS à égalité** : aucun comportement spécifique à une plateforme sans
  équivalent pour l'autre. Les variantes web utilisent des fichiers `.web.ts(x)`.
- **Interface française uniquement**, textes centralisés dans `src/labels/fr.ts`.
- **Noir et blanc**, clair/sombre (système + choix manuel), aucun accent coloré : les
  états sont portés par des icônes.
- **Conventions du dépôt** : Bun, TypeScript strict, Zod 4, contrats partagés,
  routes → service → repository, React Query pour les lectures réseau, tests `bun:test`.
- **Une étape à la fois** : à la fin de chaque étape, résumé + commit, puis attente de
  validation. Un point ambigu est tranché par défaut et consigné dans `DECISIONS.md`.

## 2. Architecture cible

### 2.1 Vue d'ensemble

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ Mobile (Expo / RN)          │        │ API (Fastify / Bun)          │
│                             │        │                              │
│ UI  ────────────────► SQLite│  push  │  routes sync                 │
│ (source de vérité)   │      │ ─────► │    ↓                         │
│                      │ sync │        │  services (LWW, ownership)   │
│  React Query ◄───────┘ engine│ ◄──── │    ↓                         │
│  (lectures réseau)          │  pull  │  repositories (MongoDB)      │
└─────────────────────────────┘        │                              │
                                       │  catalogue + médias          │
                                       └──────────────────────────────┘
```

- Toute écriture passe par SQLite (transaction locale) puis marque l'entité `pending`
  dans la file de synchronisation.
- Le moteur de sync pousse les entités `pending` vers l'API et tire les changements
  serveur depuis un curseur. Il est déclenché au premier plan, à la reconnexion
  détectée et après la fin d'une séance.
- Les écrans lisent React Query branché sur les repositories SQLite. Aucune requête
  HTTP directe dans un composant.

### 2.2 Modèle local SQLite

Migrations versionnées via `PRAGMA user_version`. Bibliothèque : `expo-sqlite`
(API asynchrone). Pas d'ORM.

Colonnes de synchronisation communes à toutes les entités synchronisées :
`updated_at` (horodatage client, règle LWW), `deleted_at` (suppression logique),
`sync_state` (`pending` | `synced` | `error`), `server_updated_at` (curseur serveur).

| Table | Rôle |
|---|---|
| `exercises` | Catalogue (lecture seule, `owner_id NULL`) + exercices persos (`owner_id = userId`). Champs du dataset + `tracking_type`. |
| `exercise_overrides` | Surcharge par utilisateur du `tracking_type` d'un exercice du catalogue. |
| `exercise_variants` | Variantes : liées à un exercice proche ou libellé libre. |
| `workout_templates` | Séances modèles. Blocs (simple / superset / circuit) stockés en JSON, métadonnées en colonnes. |
| `routines` | Boucles : nom, statut (`active` / `archived`), `is_cyclic`, liste ordonnée de modèles, curseur `next_index`. Une seule boucle active (invariant client). |
| `sessions` | Séances réalisées. Snapshot JSON + séries réalisées JSON, métadonnées indexées (statut, dates, `counted_in_routine`). |
| `sync_meta` | Curseur de pull, dernier passage, identifiant d'appareil. |
| `app_settings` | Préférences locales (mode de thème, etc.) — clé/valeur. |
| `auth_cache` | Profil utilisateur mis en cache pour l'ouverture hors ligne. |

Toutes les entités utilisateur sont identifiées par un UUID v4 généré côté client.
Les exercices du catalogue conservent leur identifiant à 4 chiffres (`"0001"`).

Les blocs de modèle et le snapshot de séance sont des documents JSON : la séance est
l'unité de conflit (LWW par entité), et les requêtes d'historique utilisent les
fonctions JSON1 de SQLite. Les colonnes de métadonnées évitent d'ouvrir le JSON pour
les listes et le calendrier.

### 2.3 Protocole de synchronisation

Deux endpoints, authentifiés :

- `POST /sync/push`
  - Corps : lot d'entités `{ type, id, updatedAt, deletedAt?, data }` (taille max 100).
  - Validation Zod par type, contrôle d'appartenance (`userId` du JWT ; le catalogue
    n'est jamais modifiable côté client).
  - Application idempotente : upsert par `id`, la dernière écriture gagne sur
    `updatedAt` (client). Un rejeu avec le même `updatedAt` est ignoré sans erreur.
  - Chaque écriture serveur met à jour `serverUpdatedAt` (horloge serveur), utilisé
    uniquement comme curseur de pull.
- `GET /sync/pull?cursor=…&limit=…`
  - Retourne les entités modifiées depuis le curseur, triées par
    `(serverUpdatedAt, id)`, catalogue inclus (`userId: null`) + entités de
    l'utilisateur.
  - Curseur opaque = base64 de `serverUpdatedAt|id`.
  - Page de 500 entités maximum, `hasMore` pour la suite.

Règles de fusion côté client : la réponse de push contient l'état serveur retenu ;
le client applique l'entité serveur si son `updatedAt` est plus récent, sinon conserve
la sienne (qui reste `pending` et sera repoussée). La suppression logique se propage
comme n'importe quel champ (`deletedAt` non nul).

### 2.4 API HTTP

Seules les routes de synchronisation sont exposées à l'application. Les modules
métier de l'API (`exercises`, `variants`, `templates`, `routines`, `sessions`)
fournissent des repositories Typed et des services utilisés par le module `sync` ;
ils respectent la découpe `routes → service → repository`.

Médias : `GET /media/...` sert les images et GIFs du dataset (lecture seule, cache
long). Le DTO expose un chemin relatif que le client résout avec l'URL de l'API.

### 2.5 Catalogue et médias

- Le dataset fourni (`exercices-dataset/`) est déplacé dans `apps/api/dataset/`.
- Script d'import idempotent : valide le JSON, calcule le `tracking_type` par défaut,
  upsert dans MongoDB en conservant `attribution` (jamais affichée).
- Règle de calcul du type de suivi :
  1. type `cardio` → `duration` ;
  2. type `étirement`, `mobilité`, `équilibre` → `duration` ;
  3. matériel `poids du corps` → `bodyweight_reps` (charge signée : lest positif,
     assistance négative) ;
  4. sinon → `weight_reps`.
- Le `tracking_type` du catalogue reste modifiable par l'utilisateur via
  `exercise_overrides` (le catalogue lui-même reste en lecture seule).
- Les exercices persos suivent les mêmes champs et le même calcul par défaut, le
  `tracking_type` étant directement éditable.

### 2.6 Design system et navigation

Palette strictement monochrome (noir, blanc, gris), définie en tokens clair/sombre.
Aucune couleur d'accent : les états (en attente, synchronisé, erreur) passent par des
icônes Ionicons et par le contraste. Chiffres tabulaires (`fontVariant: ["tabular-nums"]`)
en grande taille pour poids, répétitions et chrono. Cible tactile minimale 48 dp.

Onglets : **Aujourd'hui**, **Historique**, **Exercices**, **Réglages**. Écrans
empilés : détail d'exercice, éditeur de modèle, éditeur de boucle, déroulé de séance
(plein écran), détail de séance passée.

## 3. Étapes

Chaque étape se termine par : résumé, commit Conventionnel, attente de validation.

### Étape 0 — Cadrage (cette étape)
- **Contenu** : `PLAN.md`, `DECISIONS.md`.
- **Critère** : le plan et les décisions sont relus et validés.

### Étape 1 — Socle UI monochrome et nettoyage du template
- **Contenu** : palette noir/blanc, mode de thème `système | clair | sombre` persisté,
  fichier unique de libellés FR, primitives (`Screen`, `Card`, `ListRow`, `StatusIcon`,
  `BigNumber`, bouton 48 dp), onglets vides. Retrait de la démo `items` (mobile, API,
  contrats, tests) et des couleurs d'accent du template.
- **Critère** : l'app démarre en clair et en sombre, le choix manuel est conservé,
  plus aucune couleur d'accent ; `lint`, `typecheck`, `test` passent.

### Étape 2 — Contrats partagés du domaine
- **Contenu** : schémas Zod + DTO pour exercice, type de suivi, variante, blocs de
  modèle, routine, séance, enveloppes de sync. Fonction pure de calcul du
  `tracking_type` (testée). Exports dans `packages/contracts`.
- **Critère** : tests contrats verts ; aucun type métier dupliqué entre API et mobile.

### Étape 3 — Fondation SQLite locale
- **Contenu** : installation `expo-sqlite`, provider, migrations `user_version`,
  repositories typés, colonnes de sync, `sync_meta`, `app_settings`, `auth_cache`.
- **Critère** : ouverture/migration idempotente sur appareil, aucune régression UI.

### Étape 4 — Catalogue et médias
- **Contenu** : déplacement du dataset sous `apps/api/dataset/`, script d'import
  idempotent (1324 exercices, `tracking_type` calculé), route statique `/media`,
  import automatique au démarrage si le checksum du dataset change.
- **Critère** : catalogue importé, médias servis, tests d'import et de règle de type.

### Étape 5 — API de synchronisation
- **Contenu** : documents Mongo et index `(userId, serverUpdatedAt, _id)` pour chaque
  entité, services de fusion LWW et d'appartenance, routes `push` / `pull`, curseur.
- **Critère** : tests push/pull (conflits, rejeu idempotent, pagination, isolation par
  utilisateur, catalogue non modifiable).

### Étape 6 — Moteur de sync mobile
- **Contenu** : file `pending`, push par lots, pull paginé avec curseur, application
  LWW, backoff, déclencheurs (premier plan, fin de séance, manuel), état observable
  pour l'indicateur. Tests purs de fusion/curseur.
- **Critère** : une séance créée hors ligne remonte puis se réconcilie sans doublon ;
  rejouer la file est sans effet de bord.

### Étape 7 — Ouverture hors ligne et reprise
- **Contenu** : profil en cache, garde d'authentification tolérante au réseau absent,
  suppression de l'écran bloquant « backend indisponible », bandeau discret hors
  ligne, bannière « Reprendre la séance » si une séance est `in_progress`.
- **Critère** : API coupée, l'app s'ouvre et une séance en cours peut être reprise.

### Étape 8 — Écrans exercices
- **Contenu** : liste avec recherche et filtres (partie du corps, matériel, type),
  détail (média avec cache disque, instructions, étapes, historique), création et
  édition d'exercices persos, variantes, surcharge du type de suivi.
- **Critère** : parcours complet catalogue → détail → variante, fonctionnel hors ligne
  après sync.

### Étape 9 — Éditeur de séance modèle
- **Contenu** : liste et éditeur de modèles, blocs simple / superset / circuit,
  sélecteur d'exercice, séries (échauffement / travail) avec cibles adaptées au type
  de suivi, repos, variante de repli, note, réordonnancement.
- **Critère** : un modèle complet se crée et se modifie hors ligne, avec validation.

### Étape 10 — Boucles et écran Aujourd'hui
- **Contenu** : création/édition de boucle (nom, modèles ordonnés, cyclique ou non,
  activation), invariant « une seule boucle active », écran Aujourd'hui (prochaine
  séance, démarrer, passer cette séance).
- **Critère** : passer une séance avance le curseur sans créer d'historique ; le
  curseur reboucle si la boucle est cyclique.

### Étape 11 — Déroulé de séance
- **Contenu** : démarrage avec snapshot figé, saisie par type de suivi, segments,
  préremplissage depuis la dernière séance, chrono de repos par horodatage de fin,
  ajout/suppression de série ou d'exercice avec option « ajouter définitivement au
  modèle », notes, ressenti, RPE, persistance de l'état, fin normale ou en avance
  (compter / ne pas compter), règle de la séance hors boucle, avancement du curseur.
- **Critère** : séance complète possible en mode avion ; l'historique reste figé après
  modification du modèle ; reprise après arrêt forcé de l'app.

### Étape 12 — Historique, calendrier et détail
- **Contenu** : calendrier mensuel (séances passées uniquement), liste, détail en
  lecture seule d'une séance réalisée, marqueurs de statut par icônes.
- **Critère** : navigation calendrier ↔ détail, données cohérentes avec SQLite.

### Étape 13 — Finitions et contrôle qualité
- **Contenu** : indicateur de sync discret et homogène, états vides/erreur, audit FR,
  cibles 48 dp, chiffres tabulaires, en-têtes COOP/COEP pour SQLite web, nettoyage des
  restes du template, mise à jour README/DECISIONS.
- **Critère** : `bun run lint`, `bun run typecheck`, `bun run test` verts ; parcours de
  bout en bout vérifié sur Android et iOS (ou simulateurs) et sur le web.

## 4. Hors périmètre v1

- Publication sur les stores et champs source/licence par média (hors `attribution`).
- Notifications système du chrono de repos (le chrono est interne à l'app).
- Synchronisation temps réel, collaboration, partage de programmes.
- Import/export de programmes, montres connectées, mesures corporelles.
- Multilingue et unités autres que le kilogramme.

## 5. Journal

- [ ] Étape 0 — Cadrage
- [ ] Étape 1 — Socle UI monochrome et nettoyage
- [ ] Étape 2 — Contrats partagés
- [ ] Étape 3 — Fondation SQLite
- [ ] Étape 4 — Catalogue et médias
- [ ] Étape 5 — API de synchronisation
- [ ] Étape 6 — Moteur de sync mobile
- [ ] Étape 7 — Ouverture hors ligne et reprise
- [ ] Étape 8 — Écrans exercices
- [ ] Étape 9 — Éditeur de séance modèle
- [ ] Étape 10 — Boucles et Aujourd'hui
- [ ] Étape 11 — Déroulé de séance
- [ ] Étape 12 — Historique et calendrier
- [ ] Étape 13 — Finitions et contrôle qualité
