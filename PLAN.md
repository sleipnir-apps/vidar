# Vidar — Plan technique

Application personnelle de suivi de musculation (Android + iOS, web secondaire),
déployée sur `vidar.sleipnir.ovh`. Base technique : template
`bun-expo-fastify-mongo-template` (Bun, Expo 57, Fastify 5, MongoDB).

> Étape 1 : ce document est le livrable d'analyse. Aucun développement fonctionnel
> n'a été commencé. Les étapes de réalisation commencent à l'étape 2.

## 1. Principes directeurs

- **Offline-first** : SQLite local est la source de vérité de l'UI. Lancer, dérouler et
  terminer une séance fonctionne intégralement sans réseau.
- **Snapshot** : une séance réalisée est une copie figée du modèle au lancement.
  Modifier un modèle ne change jamais l'historique.
- **Android et iOS à égalité** : pas de code spécifique à une plateforme sans
  équivalent. Les variantes web utilisent des fichiers `.web.ts(x)`.
- **Interface française uniquement**, textes centralisés dans
  `apps/mobile/src/labels/fr.ts`. Aucun système i18n.
- **Noir et blanc**, clair/sombre (système + choix manuel), aucun accent coloré : les
  états sont portés par des icônes.
- **Conventions du dépôt** : Bun, TypeScript strict, Zod 4, contrats partagés,
  routes → service → repository, React Query pour les lectures réseau, `bun:test`.
- **Une étape à la fois** : résumé + commit + attente de validation à la fin de chaque
  étape. Les points ambigus sont tranchés par défaut dans `DECISIONS.md`.

## 2. Audit du template

### 2.1 Structure

```
apps/api/            Fastify 5 sur Bun, MongoDB natif, 4 modules (auth, admin,
                     health, items), 3 migrations, seeds, tests mongodb-memory-server
apps/mobile/         Expo 57 / React Native 0.86, expo-router, React Query v5,
                     react-hook-form, auth + écrans de démo (items, explore)
packages/contracts/  Zod 4 + DTO partagés (auth, users, items, commun)
.github/workflows/   CI, CD prod, CD staging/previews, builds APK EAS
docker-compose.yml   MongoDB + API + front web en local
```

### 2.2 Ce qui est réutilisé tel quel

| Élément | Détail |
|---|---|
| Monorepo Bun | workspaces `apps/*` + `packages/*`, linker hoisted, lockfile gelé |
| Qualité | TypeScript strict, ESLint + Prettier, Lefthook, Conventional Commits |
| API Fastify | bootstrap, plugins `mongodb`, `auth`, `cors`, `rate-limit`, `swagger`, `error-handler` |
| Erreurs | `AppError` + handler centralisé (format `{ error, requestId }`) |
| Auth | access JWT 5 min + refresh 90 j, cookie httpOnly web, SecureStore natif, rotation + `revoked_tokens` (jti, TTL), rôle admin |
| Modules API | découpe routes → service → repository, `ensureIndexes()` à l'enregistrement |
| Migrations | runner + `_migrations`, statut, création, rollback |
| Contrats | package `@template/contracts`, schémas Zod, tests |
| Mobile | expo-router, `apiClient` (refresh-retry 401), `authStore`, storage SecureStore/localStorage, React Query, `ThemedText`/`ThemedView`, `useTheme`, écrans auth |
| Déploiement | images GHCR, workflows preview/staging/prod, EAS APK |

### 2.3 Ce qui est ajouté

| Élément | Détail |
|---|---|
| Contrats métier | exercices, variantes, modèles, boucles, favoris, séances, enveloppes de sync |
| API métier | modules `exercises`, `variants`, `templates`, `routines`, `favorites`, `sessions`, `sync` (repositories + services, routes uniquement pour `sync`) |
| Catalogue | script d'import idempotent, normalisation, calcul du type de suivi, `catalog_meta` |
| Médias | route statique Fastify `/media`, volume serveur, cache client |
| API ops | script de démarrage : migrations + import catalogue + serveur |
| Migrations | 004+ : collections, validateurs, index de synchronisation |
| Mobile données | `expo-sqlite`, migrations `user_version`, repositories, `sync_state`, moteur de sync |
| Mobile médias | `expo-file-system`, table `media_cache`, file de téléchargement, épinglage/LRU |
| Mobile UI | 4 onglets, design system monochrome, libellés FR, écrans exercices/modèles/boucles/séance/historique |
| Tests | API par module + tests purs mobile (fusion, curseur, préremplissage) |

### 2.4 Points à corriger dans le template

| Constat | Impact | Correction prévue |
|---|---|---|
| Les conteneurs déployés ne lancent **pas** les migrations (CD : `CMD` = serveur seul ; seul le compose local les lance) | Les nouvelles collections/index n'existeraient pas en staging/prod | Script `start.ts` : migrations → import catalogue → serveur (idempotent) |
| `ci.yml` définit `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` ; `env.ts` lit `MONGO_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET` | Confusion à l'installation ; les tests passent grâce au `setup.ts` | Aligner la documentation et les variables, sans casser les noms existants |
| Le `.dockerignore` racine n'exclut pas le dataset | Le build web mobile embarque 139 Mo de contexte inutile | Ignore dédié au build mobile ou déplacement hors contexte |
| La démo `items` est exposée dans l'API et l'app | Code hors domaine, endpoint public inutile | Retirer à l'étape 2 |
| `backend-status` bloque l'app si l'API est injoignable | Contredit l'offline-first | Remplacer par un démarrage tolérant + indicateur discret |
| `useTheme` ne gère pas `null` renvoyé par `useColorScheme` | Risque de thème `undefined` | Normaliser dans le provider de thème |
| `app-tabs.tsx` (NativeTabs instable) est inutilisé | Code mort | Supprimer ou remplacer par les `Tabs` JS |
| Le module admin interroge Mongo directement dans la route | Écart avec la règle de layering | Laissé tel quel (hors domaine), à refactorer si touché |
| Pas de script `test` côté mobile | Logique pure non testée | Ajouter `bun test` sur les modules purs |

## 3. Architecture cible

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ Mobile (Expo / RN)          │        │ API (Fastify / Bun)          │
│                             │        │                              │
│ Écrans ──────────────► SQLite│ push  │  routes /sync                │
│ (source de vérité)    │      │ ────► │    ↓                         │
│                       │ sync │       │  services (LWW, ownership)   │
│ React Query ◄─────────┘ engine│ ◄──── │    ↓                         │
│ (invalidation locale)        │ pull  │  repositories (MongoDB)     │
│                             │        │                              │
│ media_cache ◄── expo-file-system     │  /media ◄── volume dataset   │
└─────────────────────────────┘        └──────────────────────────────┘
```

- Toute écriture métier passe par une transaction SQLite puis marque l'entité
  `sync_state = pending`.
- Le moteur de sync pousse les entités modifiées et tire les changements serveur
  depuis un curseur. Il est déclenché au premier plan, après une séance, à la
  reconnexion détectée et manuellement.
- Les écrans lisent React Query, branché sur les repositories SQLite. Aucune requête
  HTTP directe dans un composant.
- Le serveur ne fait aucune règle de jeu : il valide, applique la dernière écriture et
  sert de relais entre appareils.

## 4. Schémas SQLite

Migrations par `PRAGMA user_version`. API asynchrone d'`expo-sqlite`. Dates stockées en
ISO 8601 UTC (`TEXT`), JSON stocké en `TEXT`. Booléens en `INTEGER` 0/1.

### 4.1 Colonnes communes aux entités synchronisées

```sql
id                  TEXT PRIMARY KEY,         -- UUID v4 client (ou "0001" catalogue)
user_id             TEXT NOT NULL,            -- absent/remplacé par owner_id pour exercises
created_at          TEXT NOT NULL,            -- ISO 8601
updated_at          TEXT NOT NULL,            -- ISO 8601, horloge client, règle LWW
deleted_at          TEXT,                     -- suppression logique
sync_state          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (sync_state IN ('pending','synced','error')),
sync_error          TEXT,                     -- dernier message d'erreur de push
server_updated_at   TEXT                      -- dernier accusé serveur / curseur
```

Index systématique : `(sync_state)`, `(user_id, updated_at)`.

### 4.2 `exercises`

Catalogue (`owner_id IS NULL`) et exercices persos (`owner_id = userId`) dans la même
table, pour partager les mêmes requêtes et le même rendu.

```sql
id                  TEXT PRIMARY KEY,
owner_id            TEXT,                     -- NULL = catalogue
is_custom           INTEGER NOT NULL DEFAULT 0,
name                TEXT NOT NULL,
name_normalized     TEXT NOT NULL,            -- minuscules, sans accents, espaces compactés
base_name_normalized TEXT NOT NULL,           -- sans parenthèses ni "v. N", pour regrouper
type                TEXT NOT NULL,            -- force|cardio|étirement|mobilité|équilibre|puissance|à vérifier
body_part           TEXT NOT NULL,
equipment           TEXT NOT NULL,            -- valeur normalisée
equipment_raw       TEXT,                     -- valeur d'origine (traçabilité)
target              TEXT NOT NULL,
muscle_group        TEXT NOT NULL,
secondary_muscles   TEXT NOT NULL,            -- JSON [string]
instructions        TEXT NOT NULL,
instruction_steps   TEXT NOT NULL,            -- JSON [string]
image_path          TEXT,                     -- "images/0001-xxxx.jpg"
gif_path            TEXT,                     -- "videos/0001-xxxx.gif"
attribution         TEXT,                     -- conservée, jamais affichée
tracking_type       TEXT NOT NULL             -- weight_reps|bodyweight_reps|reps|duration|distance
                    CHECK (tracking_type IN (...)),
duplicate_of        TEXT,                     -- id du catalogue canonique, si doublon exact
source              TEXT,                     -- JSON brut de l'entrée dataset
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

Index : `(owner_id, name_normalized)`, `(owner_id, base_name_normalized)`,
`(owner_id, body_part)`, `(owner_id, equipment)`, `(owner_id, muscle_group)`,
`(owner_id, target)`, `(deleted_at)`.

Pas de FTS5 en v1 : 1 324 lignes, une recherche `LIKE` sur `name_normalized` suffit et
évite une option de build native.

### 4.3 `exercise_variants`

```sql
id                  TEXT PRIMARY KEY,
user_id             TEXT NOT NULL,
exercise_id         TEXT NOT NULL,            -- exercice de base
linked_exercise_id  TEXT,                     -- exercice proche (même partie, cible ou matériel)
label               TEXT NOT NULL,            -- libellé affiché
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

Index : `(user_id, exercise_id)`, `(user_id, updated_at)`.

### 4.4 `workout_templates`

```sql
id                  TEXT PRIMARY KEY,
user_id             TEXT NOT NULL,
name                TEXT NOT NULL,
name_normalized     TEXT NOT NULL,
blocks              TEXT NOT NULL,            -- JSON, voir ci-dessous
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

`blocks` :

```json
[
  {
    "id": "uuid",
    "kind": "single",
    "rounds": 1,
    "exercises": [
      {
        "id": "uuid",
        "exerciseId": "uuid-ou-0001",
        "note": null,
        "restSec": 90,
        "fallbackVariantId": null,
        "sets": [
          { "id": "uuid", "kind": "warmup", "target": { "reps": 10, "weightKg": 40 } },
          { "id": "uuid", "kind": "work",   "target": { "reps": 8,  "weightKg": 80 } }
        ]
      }
    ]
  }
]
```

- `kind` du bloc : `single` | `superset` | `circuit`.
- `rounds` : nombre de passages ; 1 pour un bloc simple, ≥ 1 pour superset/circuit.
- `sets[].kind` : `warmup` | `work`.
- `target` : sous-ensemble de `reps`, `weightKg`, `durationSec`, `distanceM` selon le
  `tracking_type` de l'exercice.
- L'ordre est porté par l'ordre des tableaux (pas d'index stocké).

### 4.5 `routines`

```sql
id                  TEXT PRIMARY KEY,
user_id             TEXT NOT NULL,
name                TEXT NOT NULL,
name_normalized     TEXT NOT NULL,
status              TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','archived')),
is_cyclic           INTEGER NOT NULL DEFAULT 0,
template_ids        TEXT NOT NULL,            -- JSON [templateId] ordonné
next_index          INTEGER NOT NULL DEFAULT 0,
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

Une seule boucle `active` par utilisateur : invariant maintenu côté client dans la même
transaction que l'activation (les autres passent `archived`).

### 4.6 `exercise_favorites`

```sql
id                  TEXT PRIMARY KEY,
user_id             TEXT NOT NULL,
exercise_id         TEXT NOT NULL,
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

Index unique partiel : `(user_id, exercise_id) WHERE deleted_at IS NULL`.
Un favori supprimé puis recréé réutilise la même ligne (résurrection par `upsert`).

### 4.7 `sessions`

Une séance réalisée = un document JSON figé + un état réalisé séparé, plus des colonnes
indexées pour les listes et le calendrier.

```sql
id                  TEXT PRIMARY KEY,
user_id             TEXT NOT NULL,
template_id         TEXT,                     -- NULL si séance libre
routine_id          TEXT,                     -- NULL si hors boucle
status              TEXT NOT NULL
                    CHECK (status IN ('in_progress','completed','ended_early')),
started_at          TEXT NOT NULL,
finished_at         TEXT,
counted_in_routine  INTEGER NOT NULL DEFAULT 0,
snapshot            TEXT NOT NULL,            -- JSON copie figée du modèle
performed           TEXT NOT NULL,            -- JSON séries réalisées
notes               TEXT,
rest_ends_at        TEXT,                     -- timestamp de fin du chrono de repos
created_at, updated_at, deleted_at, sync_state, sync_error, server_updated_at
```

`snapshot` : copie complète du modèle au lancement (nom, blocs, exercices, cibles,
repos, variante de repli, notes). Ne change plus jamais.

`performed` :

```json
[
  {
    "blockId": "uuid",
    "blockIndex": 0,
    "exerciseId": "0001",
    "exerciseName": "relevé de buste 3/4",
    "position": 0,
    "variantId": null,
    "note": null,
    "sets": [
      {
        "id": "uuid",
        "kind": "work",
        "segments": [
          { "variantId": null, "reps": 12, "weightKg": null,
            "durationSec": null, "distanceM": null }
        ],
        "feeling": 4,
        "rpe": 8,
        "completedAt": "2026-12-06T10:05:00.000Z"
      }
    ]
  }
]
```

Index : `(user_id, started_at DESC)`, `(user_id, status)`, `(sync_state)`.

### 4.8 `media_cache` (locale, non synchronisée)

```sql
id                  TEXT PRIMARY KEY,         -- hash du chemin distant
exercise_id         TEXT NOT NULL,
remote_path         TEXT NOT NULL,            -- "images/0001-xxxx.jpg"
kind                TEXT NOT NULL CHECK (kind IN ('image','gif')),
local_uri           TEXT NOT NULL,            -- file://...
size_bytes          INTEGER NOT NULL,
status              TEXT NOT NULL CHECK (status IN ('pending','downloaded','error')),
pinned              INTEGER NOT NULL DEFAULT 0,
last_used_at        TEXT,
downloaded_at       TEXT
```

Index : `(exercise_id)`, `(status)`, `(pinned, last_used_at)`.
Aucune colonne de sync : le cache est propre à l'appareil.

### 4.9 Tables techniques

```sql
sync_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
   -- pull_cursor, last_push_at, last_pull_at, device_id, schema_version
app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
   -- theme_mode = system|light|dark, media_budget_mb
auth_cache(key TEXT PRIMARY KEY, value TEXT NOT NULL);
   -- user_profile, last_verified_at
```

## 5. Schémas MongoDB

Champs communs aux entités utilisateur : `_id` (string = UUID client), `userId`,
`createdAt`, `updatedAt` (horloge client, LWW), `deletedAt`, `serverUpdatedAt`
(horloge serveur, curseur), `schemaVersion`.

### 5.1 `exercises`

Même forme que SQLite. `_id` = `"0001"` pour le catalogue, UUID pour un exercice perso.
`ownerId` = `null` pour le catalogue, `userId` sinon.

```js
{
  _id: "0001",
  ownerId: null,               // null = catalogue
  isCustom: false,
  name, nameNormalized, baseNameNormalized,
  type, bodyPart, equipment, equipmentRaw, target, muscleGroup,
  secondaryMuscles: [String],
  instructions, instructionSteps: [String],
  imagePath, gifPath, attribution,
  trackingType,                // poids+reps | poids du corps+reps | reps | durée | distance
  duplicateOf: null,
  source: { ... },             // entrée brute du dataset
  createdAt, updatedAt, deletedAt: null,
  serverUpdatedAt, schemaVersion: 1
}
```

Index : `{ ownerId: 1, serverUpdatedAt: 1, _id: 1 }`, `{ ownerId: 1, nameNormalized: 1 }`,
`{ ownerId: 1, bodyPart: 1 }`, `{ ownerId: 1, equipment: 1 }`.

### 5.2 `exercise_variants`

```js
{ _id, userId, exerciseId, linkedExerciseId, label,
  createdAt, updatedAt, deletedAt, serverUpdatedAt, schemaVersion }
```

Index : `{ userId: 1, serverUpdatedAt: 1, _id: 1 }`, `{ userId: 1, exerciseId: 1 }`.

### 5.3 `workout_templates`

```js
{ _id, userId, name, nameNormalized, blocks: [...],
  createdAt, updatedAt, deletedAt, serverUpdatedAt, schemaVersion }
```

Index : `{ userId: 1, serverUpdatedAt: 1, _id: 1 }`, `{ userId: 1, nameNormalized: 1 }`.

### 5.4 `routines`

```js
{ _id, userId, name, nameNormalized, status, isCyclic, templateIds: [String],
  nextIndex, createdAt, updatedAt, deletedAt, serverUpdatedAt, schemaVersion }
```

Index : `{ userId: 1, serverUpdatedAt: 1, _id: 1 }`, `{ userId: 1, status: 1 }`.

### 5.5 `exercise_favorites`

```js
{ _id, userId, exerciseId, createdAt, updatedAt, deletedAt, serverUpdatedAt, schemaVersion }
```

Index : `{ userId: 1, serverUpdatedAt: 1, _id: 1 }`,
`{ userId: 1, exerciseId: 1 }` unique (résurrection par upsert).

### 5.6 `sessions`

```js
{ _id, userId, templateId, routineId, status,
  startedAt, finishedAt, countedInRoutine,
  snapshot: {...}, performed: [...], notes, restEndsAt,
  createdAt, updatedAt, deletedAt, serverUpdatedAt, schemaVersion }
```

Index : `{ userId: 1, serverUpdatedAt: 1, _id: 1 }`,
`{ userId: 1, startedAt: -1 }`, `{ userId: 1, status: 1 }`.

### 5.7 `catalog_meta`

```js
{ _id: "catalog", checksum, sourceVersion, importedAt, exerciseCount }
```

### 5.8 Cache médias côté serveur

Il n'y a **pas** de collection `media_cache` dans MongoDB : le cache est local à
l'appareil. Le serveur sert les fichiers du volume ; il ne journalise pas les
téléchargements.

## 6. Protocole de synchronisation

### 6.1 Écriture locale

1. Transaction SQLite : écriture de l'entité, `updated_at = now`,
   `sync_state = 'pending'`.
2. Notification interne (`dbEvents`) → invalidation React Query ciblée.
3. Déclenchement du moteur de sync (debounce 2 s, puis backoff).

### 6.2 Push des opérations

`POST /api/v1/sync/push`

```json
{
  "clientId": "uuid-appareil",
  "operations": [
    {
      "entity": "workoutTemplate",
      "op": "upsert",
      "id": "uuid",
      "updatedAt": "2026-12-06T10:00:00.000Z",
      "deletedAt": null,
      "data": { "...": "document complet" }
    }
  ]
}
```

- Maximum 100 opérations ou 1 Mo par requête.
- Une opération = un **upsert idempotent** d'entité. La file est matérialisée par
  `sync_state = pending` (pas de journal séparé).
- Ordre d'application du lot : `exercise` → `exerciseVariant` → `workoutTemplate` →
  `routine` → `exerciseFavorite` → `session`, pour que les références créées dans le
  même lot existent.
- Réponse : pour chaque opération, `status` (`applied` | `stale` | `rejected`),
  `serverUpdatedAt` et éventuellement `current` (version serveur).

Règles :
- `exercise` catalogue (`ownerId: null`) non modifiable → `rejected`.
- `exercise` perso : `ownerId` forcé à `userId` du JWT.
- Autres entités : `userId` forcé à `userId` du JWT ; une entité d'un autre utilisateur
  est introuvable (`rejected`).
- Références : `exerciseId`, `linkedExerciseId`, `templateIds` doivent exister parmi
  le catalogue, les entités de l'utilisateur ou le lot courant.

### 6.3 Pull par curseur

`GET /api/v1/sync/pull?cursor=<opaque>&limit=500`

```json
{
  "changes": [
    { "entity": "exercise", "id": "0001", "data": { "...": "..." },
      "serverUpdatedAt": "2026-12-06T10:00:00.123Z" }
  ],
  "nextCursor": "MjAyNi0xMi0wNlQxMDowMDowMC4xMjNafDAwMDE=",
  "hasMore": false
}
```

- Curseur = base64 de `serverUpdatedAt.toISOString()|id`.
- Requête par collection : `serverUpdatedAt > cursorTime` ou
  `(serverUpdatedAt = cursorTime ET _id > cursorId)`, tri `(serverUpdatedAt, _id)`,
  fusion k-way, limite globale.
- `exercises` : filtre `{ $or: [{ ownerId: null }, { ownerId: userId }] }`.
- Entités utilisateur : filtre `{ userId }`.
- Les suppressions logiques (`deletedAt`) sont des changements comme les autres.
- L'import du catalogue ne modifie `updatedAt`/`serverUpdatedAt` que si le contenu a
  changé (comparaison de hash), pour éviter de re-tirer 1 324 exercices à chaque sync.

### 6.4 Idempotence

- `_id` fourni par le client : un rejeu ne crée pas de doublon.
- Si `updatedAt` entrant ≤ `updatedAt` stocké → `stale`, aucune écriture, `current`
  renvoyé.
- Si `updatedAt` entrant > stocké, ou entité absente → écriture, `serverUpdatedAt = now`,
  `applied`.
- Un lot interrompu puis rejoué produit le même état final.

### 6.5 Conflits

- **Dernière écriture gagne par entité**, sur `updatedAt` client (règle du cahier des
  charges). Le serveur ne fusionne pas champ par champ.
- `stale` + `current` : le client adopte la version serveur si
  `current.updatedAt > local.updatedAt` ; sinon il conserve la sienne, reste `pending`
  et repousse au cycle suivant.
- Suppression logique : `deleted_at` gagne comme n'importe quel champ ; une résurrection
  ultérieure est une écriture plus récente.
- Une séance en cours est une entité comme une autre : ses modifications fréquentes
  sont poussées par lots ; le snapshot n'est jamais réécrit.

### 6.6 Déclencheurs, reprise et indicateur

- Déclencheurs : premier plan (`AppState`), fin d'enregistrement de séance, retour
  réseau détecté par un échec puis un succès, bouton « Synchroniser » dans les réglages.
- Backoff exponentiel (2 s → 5 min) en cas d'échec ; reprise au prochain déclencheur.
- État exposé à l'UI : `synced` (dernier push/pull OK), `pending` (écritures locales en
  attente), `offline` (échec réseau), `error` (rejet serveur). Rendu par une icône
  discrète, sans couleur d'accent.
- Aucune bibliothèque réseau dédiée en v1.

## 7. Catalogue : validation, normalisation, import

### 7.1 Validation du dataset

Fichiers : `data/exercises.fr.json` (2,25 Mo) et `data/exercises.fr.schema.json`.
Contrôle effectué contre le schéma fourni (types, enums, motifs, champs requis,
propriétés supplémentaires, unicité des ids) :

- **1 324 exercices**, **0 erreur** de validation, **0 avertissement**.
- 1 324 images + 1 324 GIFs, **0 fichier manquant, 0 orphelin**.
- Médias : images 8,88 Mo (moyenne 6,5 Ko), GIFs 128,74 Mo (moyenne 95 Ko,
  min 45 Ko, max 227 Ko), soit 139,9 Mo avec le JSON.
- Tous les `category` égalent `body_part`.
- `secondary_muscles` non vide partout, sans doublon interne.
- 9 noms strictement dupliqués (voir 7.4).

### 7.2 Type de suivi calculé à l'import

Règle appliquée dans cet ordre :

1. `type = cardio` → `duration`
2. `type ∈ {étirement, mobilité, équilibre}` → `duration`
3. `equipment = poids du corps` → `bodyweight_reps`
4. sinon → `weight_reps`

Répartition obtenue : **959 `weight_reps`**, **250 `bodyweight_reps`**,
**115 `duration`**. Aucun `reps` ni `distance` par défaut ; ces types restent
disponibles pour les exercices persos et via la table de corrections de l'import.

### 7.3 Table de normalisation proposée

Deux niveaux : **morphologique** (casse, accents, pluriels — appliqué automatiquement)
et **éditorial** (regroupements sémantiques — proposé, à valider).

**Matériel** (`equipment`, 28 valeurs distinctes) :

| Brut | Normalisé | Occurrences | Niveau |
|---|---|---|---|
| `bande élastique` | `élastique` | 7 | morphologique |
| `barre olympique` | `barre` | 2 | éditorial |
| `SkiErg` | `ski erg` | 1 | casse |
| `assisté` | `machine assistée` (libellé) | 15 | éditorial, sans fusion |
| autres | inchangés | — | — |

Valeurs conservées telles quelles : `poids du corps` (325), `haltère` (294),
`poulie` (157), `barre` (154), `machine guidée` (81), `élastique` (54),
`Smith machine` (48), `kettlebell` (41), `lesté` (36), `ballon de stabilité` (28),
`barre EZ` (23), `presse à cuisses` (15), `médecine-ball` (13), `corde` (10),
`rouleau` (8), `bosu` (3), `roulette abdominale` (2), `ergomètre à bras` (1),
`masse` (1), `pneu` (1), `simulateur d'escalier` (1), `trap bar` (1),
`vélo elliptique` (1), `vélo stationnaire` (1).

**Cible** (`target`, 19 valeurs distinctes, aucune quasi-duplication) :
`abdominaux` (169), `pectoraux` (158), `biceps` (151), `fessiers` (144),
`deltoïdes` (143), `triceps` (141), `haut du dos` (88), `dorsaux` (81),
`mollets` (59), `quadriceps` (44), `avant-bras` (37),
`système cardiovasculaire` (29), `ischio-jambiers` (28),
`colonne vertébrale` (19), `trapèzes` (15), `adducteurs` (6), `abducteurs` (5),
`dentelé antérieur` (5), `élévateur de la scapula` (2).

**Groupe musculaire** (`muscle_group`, 27 valeurs distinctes) :

| Brut | Normalisé | Occurrences | Niveau |
|---|---|---|---|
| `trapèze` | `trapèzes` | 36 | pluriel |
| `sangle abdominale` | `abdominaux` | 7 | éditorial |
| `soléaire` | `mollets` | 4 | éditorial |
| `deltoïdes` | `épaules` | 24 | éditorial |
| `grand dorsal` | `dorsaux` | 2 | éditorial |
| `dorsaux` | `dorsaux` | 1 | inchangé |
| `haut du dos` | `dorsaux` | 1 | éditorial |
| `fléchisseurs du poignet` | `avant-bras` | 2 | éditorial |
| `extenseurs du poignet` | `avant-bras` | 1 | éditorial |
| `poignets` | `avant-bras` | 1 | éditorial |

Valeurs conservées : `épaules` (191), `avant-bras` (165), `biceps` (164),
`triceps` (161), `ischio-jambiers` (127), `quadriceps` (110), `fessiers` (71),
`obliques` (67), `fléchisseurs de hanche` (66), `poitrine` (53), `trapèzes` (68
après fusion), `chevilles` (11), `mollets` (15 après fusion), `abdominaux` (9 après
fusion), `bas du dos` (6), `coiffe des rotateurs` (4), `grand dorsal` (2 avant fusion),
`rhomboïdes` (2), `mains` (1), `stabilisateurs de cheville` (1).

**Muscles secondaires** (`secondary_muscles`, 40 valeurs distinctes) :

| Brut | Normalisé | Occurrences | Niveau |
|---|---|---|---|
| `trapèze` | `trapèzes` | 47 | pluriel |
| `sangle abdominale` | `abdominaux` | 94 | éditorial |
| `bas des abdominaux` | `abdominaux` | 1 | éditorial |
| `dos` | `dorsaux` | 11 | éditorial |
| `grand dorsal` | `dorsaux` | 5 | éditorial |
| `haut des pectoraux` | `poitrine` | 3 | éditorial |
| `intérieur des cuisses` | `adducteurs` | 1 | éditorial |
| `muscles de la préhension` | `avant-bras` | 1 | éditorial |
| `stabilisateurs de cheville` | `chevilles` | 4 | éditorial |

Valeurs conservées notamment : `épaules` (400), `ischio-jambiers` (289),
`avant-bras` (277), `triceps` (268), `biceps` (194), `quadriceps` (161),
`mollets` (147), `fessiers` (136), `poitrine` (91), `fléchisseurs de hanche` (77),
`obliques` (72), `bas du dos` (71), `rhomboïdes` (54), `trapèzes` (80 après fusion),
`haut du dos` (37), `deltoïdes` (28), `deltoïdes postérieurs` (20), `brachial` (14),
`chevilles` (11), `pieds` (8), `coiffe des rotateurs` (6), `soléaire` (4),
`poignets` (3), `abdominaux` (97 après fusion), etc.

> Les valeurs brutes restent stockées dans `source` (JSON) pour la traçabilité. Les
> colonnes utilisées par les filtres contiennent les valeurs normalisées.

### 7.4 Doublons

- **9 noms strictement identiques** (2 occurrences chacun).
- **7 vraies paires de doublons** (mêmes partie du corps, matériel et cible) :
  `0088/1371` (extension mollets assis), `0454/1628` (curl araignée barre EZ),
  `0576/0577` (développé pectoraux machine), `0655/0656` (pompe sur ballon),
  `0673/2736` (tirage vertical prise inversée), `0697/1766` (leg curl inversé),
  `0763/1394` (extensions mollets inversées Smith machine).
  → conserver l'id le plus petit comme canonique, marquer l'autre `duplicate_of` ;
  l'UI les masque par défaut.
- **2 homonymes à cibles différentes** : `0048` (triceps) / `1257` (pectoraux) et
  `0324` (pectoraux) / `1623` (triceps). → conserver les deux, afficher la cible en
  sous-titre.
- **75 groupes de variantes parentétiques** (`(avec corde)`, `(vue de côté)`,
  `v. 2`, `(variante)`, `(homme)`, `(femme)`…) représentant 91 entrées
  supplémentaires. → ce ne sont pas des doublons : conserver les ids et les médias,
  ajouter `base_name_normalized` pour regrouper visuellement et améliorer la recherche.
- Aucun doublon de casse ou d'accent dans les noms, matériels, cibles ou groupes.
- 17 exercices `type = à vérifier` : conservés avec ce type et un badge discret.
  Deux sont manifestement du cardio (`3672`, `3318`) → correction de `tracking_type`
  en `duration` via la table de corrections de l'import.

### 7.5 Pipeline d'import

1. Lire `dataset/data/exercises.fr.json`, valider avec le schéma Zod dérivé du JSON
   Schema.
2. Normaliser les valeurs (table ci-dessus), calculer `tracking_type`, les clés de
   recherche et `duplicate_of`.
3. Calculer un hash du document normalisé ; comparer à `catalog_meta.checksum`.
4. `bulkWrite` par upsert `_id` ; ne mettre à jour `updatedAt`/`serverUpdatedAt` que si
   le hash change.
5. Écrire `catalog_meta` (checksum, date, nombre).
6. L'import est idempotent et exécuté au démarrage si le checksum diffère.

## 8. Stratégie média

### 8.1 Côté serveur

- Le dataset versionné est déplacé de `exercices-dataset/` vers `apps/api/dataset/`.
- En production, le répertoire est monté dans un **volume** (`/data/media`) ; au
  démarrage, s'il est vide ou si le checksum diffère, le contenu embarqué dans l'image
  y est copié (seed idempotent). Le volume permet de mettre à jour les médias sans
  reconstruire l'image.
- `GET /media/images/...` et `GET /media/videos/...` via `@fastify/static`, racine
  verrouillée sur le volume, `Cache-Control: public, max-age=31536000, immutable`,
  `ETag`/`Last-Modified`.
- Pas d'authentification sur les médias : ce sont des fichiers publics du catalogue.
- En développement, `MEDIA_DIR` pointe directement sur `apps/api/dataset`.

### 8.2 Côté client

- `expo-file-system` télécharge les fichiers dans le répertoire de cache de l'app ;
  `media_cache` suit l'état, la taille et le dernier usage.
- **Images** : téléchargées à la demande quand une ligne devient visible (liste,
  détail), concurrence limitée à 2–3.
- **GIFs** : téléchargés seulement au tap sur « voir l'animation », jamais en avance.
- Une vignette manquante affiche un placeholder monochrome ; l'échec n'est jamais
  bloquant.
- **Épinglage** (`pinned = 1`) : médias des exercices **favoris** et des exercices
  **utilisés** (présents dans au moins un modèle, une boucle, une séance réalisée, ou
  la séance en cours). Les médias épinglés ne sont jamais supprimés.
- **Nettoyage** : au démarrage et après une séance, les médias non épinglés sont
  évincés en LRU au-delà d'un budget (300 Mo par défaut, réglable). Les fichiers
  orphelins (absents de `media_cache`) sont supprimés. Aucun nettoyage pendant une
  séance en cours.
- Hors ligne : les médias épinglés et déjà téléchargés restent disponibles ; les autres
  peuvent manquer, sans empêcher la séance.

## 9. Architecture des écrans

```
(auth)/login, register
(app)/(tabs)/
  index            Accueil
  training         Entraînement  [Séances | Boucles]  (contrôle segmenté)
  exercises        Exercices
  history          Historique
(app)/
  settings         Réglages (icône en haut à droite de l'Accueil)
  exercises/[id]   Détail exercice (catalogue ou perso)
  exercises/new    Création d'un exercice perso
  exercises/[id]/edit
  templates/[id]   Éditeur de séance modèle
  templates/new
  routines/[id]    Éditeur de boucle
  routines/new
  session/[id]     Déroulé de séance (plein écran, modal)
  history/[id]     Détail d'une séance passée (lecture seule)
```

- **Accueil** : bannière « Reprendre la séance » si une séance est `in_progress`,
  carte de la prochaine séance de la boucle active (nom, exercices, durée estimée),
  boutons Démarrer / Passer cette séance, indicateur de sync, icône Réglages.
- **Entraînement** : contrôle segmenté `Séances | Boucles`.
  - Séances : liste des modèles, création, édition, duplication.
  - Boucles : liste, statut actif/archivé, création, ordre des modèles, cyclique,
    activation (archive les autres).
- **Exercices** : recherche, filtres (partie du corps, matériel, cible, favoris),
  liste virtualisée avec vignette, indicateur favori, badge « perso ». Détail :
  image/GIF, instructions et étapes, muscles, historique des dernières performances,
  variantes, action favori.
- **Historique** : calendrier mensuel (séances passées uniquement, marqueurs par
  statut) + liste chronologique ; détail en lecture seule.
- **Séance** : en-tête exercice, séries cibles et réalisées, saisie adaptée au type de
  suivi, segments, chrono de repos (timestamp), notes, ressenti/RPE, ajout/suppression
  de série ou d'exercice, option « ajouter définitivement au modèle », fin
  (terminée / en avance avec choix compter/ne pas compter).
- **Réglages** : thème (système/clair/sombre), compte, état de sync + bouton forcer,
  budget média + vider le cache, déconnexion.

Modales : sélecteur d'exercice, éditeur de série, création de variante, visionneuse
média, confirmation destructive.

## 10. Design system

- Palette monochrome uniquement, tokens clair/sombre. Aucun `primary` coloré : la
  sélection utilise un fond contrasté et une icône de coche.
- États par icônes Ionicons : sync (nuage/OK/erreur), favori (étoile pleine/vide),
  actif/archivé, statut de séance, type de suivi.
- Chiffres tabulaires (`fontVariant: ["tabular-nums"]`) et grande taille pour poids,
  répétitions et chrono.
- Cible tactile minimale 48 dp, `hitSlop` sur les icônes.
- Composants de base : `Screen`, `Section`, `Card`, `ListRow`, `IconButton`,
  `SegmentedControl`, `BigNumber`, `StatusIcon`, `EmptyState`, `ConfirmDialog`,
  `SyncBadge`.
- Fichier unique de libellés : `src/labels/fr.ts`.

## 11. Étapes

Chaque étape se termine par un résumé, un commit Conventionnel et une attente de
validation.

### Étape 1 — Analyse (livrée)
Audit du template, validation du dataset, comparaison SQLite/WatermelonDB, plan et
décisions. Aucun code fonctionnel.

### Étape 2 — Socle UI, navigation et nettoyage
- Palette monochrome, provider de thème (système/clair/sombre persisté), libellés FR.
- Navigation : 4 onglets (Accueil, Entraînement, Exercices, Historique), Réglages
  derrière l'icône de l'Accueil ; écrans vides.
- Composants de base 48 dp, chiffres tabulaires.
- Retrait de la démo `items` (mobile, API, contrats, tests) et des écrans `explore`.
- **Critère** : l'app démarre en clair/sombre, le choix manuel persiste, plus d'accent
  coloré ; lint/typecheck/tests verts.

### Étape 3 — Contrats partagés
- Schémas Zod + DTO : exercices, variantes, blocs/cibles, modèles, boucles, favoris,
  séances (snapshot/performed/segments), enveloppes push/pull.
- Fonction pure de calcul du `tracking_type`, normalisation de recherche, tests.
- **Critère** : aucun type métier dupliqué ; tests contrats.

### Étape 4 — Fondation SQLite
- `expo-sqlite`, provider, migrations `user_version`, repositories typés.
- Tables du §4, `sync_meta`, `app_settings`, `auth_cache`, `media_cache`.
- Événement de changement local pour invalider React Query.
- **Critère** : migration idempotente, CRUD local testé, aucune régression UI.

### Étape 5 — Catalogue, normalisation et médias
- Déplacement du dataset sous `apps/api/dataset/`, script d'import + normalisation +
  dédoublonnage, `catalog_meta`.
- Migrations Mongo 004+ (collections, validateurs, index).
- Route `/media` + volume + seed.
- Script de démarrage (migrations → import → serveur).
- **Critère** : 1 324 exercices importés, médias servis, import idempotent, tests.

### Étape 6 — API de synchronisation
- Repositories/services par entité, routes `push`/`pull`, curseur, LWW, ownership,
  validation référentielle, tests (conflits, rejeu, pagination, isolation).
- **Critère** : tests verts, rejouer un lot ne change rien.

### Étape 7 — Moteur de sync mobile
- Push par lots, pull paginé, curseur, application LWW, backoff, déclencheurs, état.
- Tests purs de fusion et de curseur.
- **Critère** : une séance créée hors ligne remonte et se réconcilie sans doublon.

### Étape 8 — Ouverture hors ligne et reprise
- Profil en cache, garde d'auth tolérante au réseau absent, suppression de l'écran
  bloquant, bandeau hors ligne, bannière « Reprendre la séance ».
- **Critère** : API coupée, l'app s'ouvre et une séance en cours est reprise.

### Étape 9 — Exercices, favoris et médias
- Liste/recherche/filtres, détail, historique, création/édition perso, variantes,
  favoris, téléchargement et cache média.
- **Critère** : parcours complet hors ligne après sync ; favoris épinglent les médias.

### Étape 10 — Modèles de séance
- Liste/éditeur, blocs simple/superset/circuit, sélecteur d'exercice, séries cibles par
  type de suivi, repos, variante de repli, notes, réordonnancement.
- **Critère** : modèle complet créé et modifié hors ligne.

#### Modèle de tours retenu

Un bloc porte `kind`, `rounds` et `restAfterBlockSec`. Un bloc `single` n'a qu'un tour
et un exercice. Un `superset` (2–3 exercices) et un `circuit` (≥ 3) répètent chacun de
leurs `items[]` dans l'ordre, puis appliquent `restAfterBlockSec` à la fin de chaque
tour, `rounds` fois. Les séries d'un item s'enchaînent avant l'item suivant. L'éditeur
livré construit des blocs simples ; les conversions superset/circuit sont visibles mais
désactivées (« Bientôt ») tant que le mode live n'existe pas.

### Étape 11 — Boucles et Accueil
- Création/édition de boucle (ordre, cyclique, activation unique), prochaine séance,
  passer cette séance.
- **Critère** : le curseur avance/reboucle correctement, sans créer d'historique.

#### Curseur et accueil livrés

`nextEntry`, `advance`, `shouldAdvanceOnCompletion` et `resolveCursorAfterEdit` sont des
fonctions pures testées. Une boucle cyclique revient à la première entrée et incrémente
`cycleCount` ; une boucle finie passe en statut `completed` après la dernière entrée.
« Passer cette séance » appelle `advance` après confirmation. L'accueil affiche le mois
(Monday-first), les jours avec séance terminée, la prochaine séance et les actions
Lancer/Passer. « Lancer » crée le snapshot et ouvre l'écran provisoire « Séance en
cours » ; la consommation du curseur à la fin de séance est branchée à l'étape 12.

### Étape 12 — Déroulé de séance
- Snapshot, saisie par type, segments, préremplissage, chrono timestamp,
  ajout/suppression avec option modèle, notes, ressenti/RPE, persistance, reprise,
  fin normale/en avance, règle hors boucle, avancement du curseur.
- **Critère** : séance complète en mode avion ; historique figé ; reprise après arrêt.

### Étape 13 — Historique et calendrier
- Calendrier mensuel passé, liste, détail lecture seule.
- **Critère** : navigation cohérente, données SQLite.

### Étape 14 — Finitions et contrôle qualité
- Indicateur de sync, états vides/erreur, audit FR, 48 dp, chiffres tabulaires,
  en-têtes COOP/COEP web, nettoyage, README/DECISIONS.
- **Critère** : lint/typecheck/tests verts, parcours vérifié Android/iOS/web.

## 12. Hors périmètre v1

- Publication sur les stores et champs source/licence par média (hors `attribution`).
- Notifications système du chrono de repos.
- Synchronisation temps réel, collaboration, partage de programmes.
- Import/export de programmes, montres connectées, mesures corporelles.
- Multilingue et unités autres que le kilogramme.
- Favoris de modèles/boucles (v1 : favoris d'exercices uniquement).

## 13. Journal

- [x] Étape 1 — Analyse et cadrage
- [x] Étape 2 — Socle UI, navigation et nettoyage
- [x] Étape 3 — Contrats partagés
- [x] Étape 4 — Fondation SQLite
- [x] Étape 5 — Catalogue, normalisation et médias
- [x] Étape 6 — API de synchronisation
- [x] Étape 7 — Moteur de sync mobile
- [x] Étape 8 — Ouverture hors ligne et reprise
- [x] Étape 9 — Exercices, favoris et médias (liste, recherche, filtres, détail,
  variantes, création/édition perso, favoris, cache média ; l'écran Historique reste
  volontairement vide à cette étape)
- [x] Étape 10 — Modèles de séance
- [x] Étape 11 — Boucles et Accueil
- [x] Étape 12 — Déroulé de séance
- [x] Étape 13 — Historique et calendrier
- [ ] Étape 14 — Finitions et contrôle qualité

### Journal — 2026-12-06, socle mobile

Livré sur `feat/mobile-foundation` : SQLite (migrations, repositories, file de sync),
authentification tolérante au hors-ligne, moteur push/pull LWW, thème noir et blanc,
design system, navigation à 4 onglets, onglet Exercices complet, cache média avec
épinglage/LRU, tests unitaires mobiles et `docs/TESTS.md`. Décisions et écarts :
D-037 à D-042 dans `DECISIONS.md`.

### Journal — 2026-12-06, séances, boucles et accueil

Livré sur `feat/templates-and-loops` : modèles normalisés (blocs/items/séries) avec
éditeur plein écran, boucles ordonnées avec curseur pur et statut `completed`, onglet
Entraînement (Séances | Boucles), accueil calendrier + prochaine séance, écran de séance
provisoire et historique des séances terminées. Migration 2 ajoute les tables enfants,
`routine_entries`, le curseur de boucle et les colonnes de boucle sur `sessions` ;
`/sync/push` et `/sync/pull` couvraient déjà ces entités, aucun changement d'API n'a été
nécessaire. Tests ajoutés : règles de curseur, duplication profonde, invariants de
boucle active, réconciliation après pull, immutabilité du snapshot, agrégation
calendrier, migration et aller-retour de synchronisation vers un client vierge.
Décisions : D-047 à D-058.

### Journal — 2026-12-07, mode live, récapitulatif et historique

Livré sur `feat/live-session` : machine à états pure et persistée (plan aplati, curseur,
repos par timestamp, notation en attente, segments, variantes), écran live complet
(en-tête, tours, barre de progression, chrono compact, saisie ancrée en bas, notation,
pilules d'étapes, options), éditions de plan répercutables ou permanentes, chrono de
repos avec son/haptique, notifications locales Android, `expo-keep-awake`, reprise de
séance, fin normale/en avance avec choix de comptage, récapitulatif indépendant du
modèle (volume, records, comparaison, note, correction, suppression) et historique
groupé par mois avec filtres, recherche et pagination. Les records sont recalculés
localement à partir des séries de travail, séparés par variante ; l'Epley est borné à
12 répétitions. Migration 3 ajoute `exercise_set_index` et les index d'historique ;
`/sync/push` et `/sync/pull` transportent les nouveaux champs live, et une séance
terminée ne peut plus être remplacée par une copie en cours. Tests ajoutés : plan et
transitions live, records/préremplissage/comparaison, actions persistées du repository,
éditions permanentes, fin sans série, LWW spécifique aux séances. Décisions : D-075 à
D-082.

### Journal — 2026-12-09, correctif étape 5 (mode live)

Cause des valeurs invisibles sur Android : base flex nulle dans une ligne dimensionnée
par son contenu, la zone de texte du `TextInput` s'effondre (le web masquait le problème
par son « shrink-to-fit »). Correctif : base/minWidth explicites, hauteur et padding des
champs, 40 sp tabulaires, champs en cartes, poids + reps côte à côte. Le poids
`bodyweight_reps` est de nouveau affiché (charge signée optionnelle, « — » si vide) ;
`fieldsFor` couvre les 5 `trackingType`. Refonte visuelle de l'écran live (en-tête sur
deux lignes, barre fine, pastilles numérotées globalement par exercice et centrées,
GIF centré cliquable, chrono compact, zone de série ancrée en bas, notation alignée sur
le même gabarit), libellé unique « Mettre à jour la séance modèle » avec explication par
action, et fiche exercice plein écran depuis le nom/GIF sans quitter la séance. Tests de
rendu ajoutés (RNTL + mock `react-native` partagé via préchargement Bun) et scénario
Android exécuté sur émulateur, captures dans `docs/`. Décisions : D-085.

### Journal — 2026-12-11, corrections d'usage du mode live

Corrections demandées après essai sur appareil : valeur de série pleine largeur
(100 kg et 10,25 entiers) et boutons −/+ réduits ; ressenti en 5 emojis pleine largeur
et RPE par curseur 1–10 avec explication ; chrono rouge à ≤ 10 s ; bascule d'aperçu
GIF/description et aide sur « Ajouter un segment » ; navigation précédent/suivant entre
exercices. « Passer cet exercice » masque l'exercice du plan courant sans toucher à
l'instantané (`skippedExerciseIds`), le préremplissage remonte à la séance n-2 et affiche
« à définir » sans historique ; « Modifier cet exercice » remplace l'édition du modèle
dans les Options. Les contrôles de mise à jour du modèle disparaissent des Options : en
fin de séance, une comparaison de la liste aplatie des exercices (poids, cibles et
nombre de séries ignorés) propose ajouts, retraits et réordonnancement dans une feuille
« Mettre à jour la séance modèle ? ». Les écrans de connexion/inscription remontent
au-dessus du clavier. Piège Android corrigé au passage : le pied de page passait sous la
barre de navigation sans `minHeight: 0` sur les ancêtres `flexShrink`, et un `onLayout`
peut recevoir une mise en page nulle. Tests ajoutés : `buildPlanFor`/`skipExercise`,
`template-diff`, repository (instantané figé), rendu live. Vérifié sur émulateur,
captures dans `docs/`. Décisions : D-086.

### Journal — 2026-12-11, création REST, jetons d'API et serveur MCP

Livré sur `feat/live-sessions-recap-history` : `POST /workout-templates` crée
l'agrégat complet depuis un client externe (UUID serveur, `serverUpdatedAt` pour
apparaître dans `GET /sync/pull`, idempotence `clientRequestId` par index unique,
422 français avec chemin de champ), avec `GET /workout-templates` et
`GET /workout-templates/{id}`. Les jetons d'API (`vidar_...`, SHA-256, portées
`workouts:read`, `workouts:create`, `exercises:read`) s'ajoutent à l'auth Bearer
sans jamais pouvoir créer d'autre jeton ni appeler `/admin/*` ou `/sync/*` ; limite
de débit par jeton et `lastUsedAt`. `GET /loops` complète la lecture des boucles.
Le workspace `apps/mcp` expose 7 outils (recherche/fiche d'exercice, liste/fiche de
séance, création, liste/boucle active) en streamable HTTP sans état protégé par
`MCP_AUTH_TOKEN`, avec stdio en second ; les 422 du backend sont relayés tels quels.
Documentation : `docs/API.md`, `docs/MCP.md`, `docs/TESTS.md` §6. Décisions :
D-087 à D-090.
