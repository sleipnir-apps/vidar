# API Vidar — référence HTTP

Toutes les routes sont servies sous **`/api/v1`** (constante `API_PREFIX`).
La documentation interactive OpenAPI est disponible sur **`GET /docs`** hors production
(`@fastify/swagger-ui`). Ce document est la référence courte ; `docs/SYNC.md` détaille la
synchronisation hors ligne.

- **Base locale** : `http://localhost:3000/api/v1`
- **Production** : `https://vidar-api.sleipnir.ovh/api/v1`
- **Sonde de monitoring** : `GET /health` à la racine du serveur (hors `/api/v1`)

## Authentification

| Mécanisme | Détail |
|---|---|
| Access token | JWT signé `JWT_SECRET`, durée `JWT_ACCESS_EXPIRES` (5 min par défaut). En-tête `Authorization: Bearer <token>`. |
| Refresh token | JWT séparé (`JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES`, 90 jours, avec `jti` révocable). |
| Livraison du refresh token | **Web** : cookie `refresh_token` `httpOnly` (envoyé automatiquement). **Mobile/natif** : dans le corps JSON, à stocker dans `expo-secure-store`. Le choix se fait avec l'en-tête `X-Client-Platform: web \| mobile \| native \| ios \| android`. |
| Rôles | `user` (par défaut) ou `admin` (routes `/admin/*`). |

`POST /auth/refresh` et `POST /auth/logout` révoquent l'ancien refresh token (rotation).
Un access token n'est pas révocable : il expire en 5 minutes.

## Erreurs

Toutes les erreurs partagent l'enveloppe suivante (`requestId` = identifiant de la requête) :

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Exercice introuvable.",
    "details": []
  },
  "requestId": "c263eaac-ee25-46f0-8675-170f07c4f057"
}
```

| Code | HTTP | Sens |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Corps, paramètre ou filtre invalide (`details` = erreurs Zod). |
| `UNAUTHORIZED` | 401 | Jeton absent, expiré ou invalide. |
| `FORBIDDEN` | 403 | Jeton valide mais action interdite (admin, catalogue en lecture seule). |
| `NOT_FOUND` | 404 | Ressource inexistante ou appartenant à un autre utilisateur. |
| `CONFLICT` | 409 | Conflit métier (email déjà enregistré, réglages déjà présents…). |
| `RATE_LIMITED` | 429 | `RATE_LIMIT_MAX` requêtes par `RATE_LIMIT_WINDOW` (100/min par défaut). |
| `INTERNAL_ERROR` | 500 | Erreur inattendue. |

## Pagination

Les listes paginées renvoient `{ data, meta: { page, limit, total, totalPages } }`.
`page` démarre à 1, `limit` est borné à 100.

---

## Table des endpoints

### Santé

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/health` | public | aucune | Mongo joignable + nombre d'exercices du catalogue (`degraded` si 0). |

```sh
curl https://vidar-api.sleipnir.ovh/api/v1/health
```

```json
{
  "status": "ok",
  "database": "connected",
  "catalogExercises": 1324,
  "timestamp": "2026-12-06T10:00:00.000Z"
}
```

### Auth

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `POST` | `/auth/register` | public | aucune | Crée un compte, renvoie l'utilisateur + access token (+ refresh token pour le mobile). |
| `POST` | `/auth/login` | public | aucune | Authentifie email/mot de passe, renvoie les tokens. |
| `POST` | `/auth/refresh` | public | refresh token (cookie ou corps) | Échange un refresh token contre un nouvel access token (rotation). |
| `POST` | `/auth/logout` | user | Bearer | Révoque le refresh token présenté (204). |
| `GET` | `/auth/me` | user | Bearer | Profil de l'utilisateur courant. |

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -H "X-Client-Platform: mobile" \
  -d '{"email":"user@example.com","password":"SuperSecret123"}'
```

```json
{
  "user": {
    "id": "664a1b2c3d4e5f6a7b8c9d0e",
    "email": "user@example.com",
    "displayName": "Jean Dupont",
    "role": "user",
    "createdAt": "2026-07-27T10:00:00.000Z",
    "updatedAt": "2026-07-27T10:00:00.000Z"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…"
}
```

Sans `X-Client-Platform: mobile`, `refreshToken` arrive dans le cookie
`refresh_token` (`HttpOnly`, `Secure` et `SameSite=None` en production — HTTPS
obligatoire —, `SameSite=Lax` en développement, `path=/api/v1/auth`). En développement
uniquement, il est **aussi** renvoyé dans le corps : un web local (`localhost:8081`)
et une API sur IP LAN sont cross-site, et le navigateur n'envoie alors jamais le cookie
`SameSite=Lax`. En production, le corps web ne contient que `accessToken`.

### Jetons d'API

Les jetons d'API servent aux clients externes (serveur MCP, scripts). Ils remplacent
le JWT dans l'en-tête `Authorization: Bearer vidar_...` et ne peuvent **jamais**
créer un autre jeton ni appeler une route admin ou `/sync/*`. Le secret n'est affiché
qu'une fois, à la création ; seul son hash SHA-256 est stocké.

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `POST` | `/auth/api-tokens` | user | JWT uniquement | Crée un jeton, renvoie le secret en clair une seule fois (201). |
| `GET` | `/auth/api-tokens` | user | JWT uniquement | Liste les jetons de l'utilisateur, sans secret. |
| `DELETE` | `/auth/api-tokens/{id}` | user | JWT uniquement | Révoque un jeton (204). Idempotent. |

Portées disponibles :

| Portée | Routes autorisées |
|---|---|
| `workouts:read` | `GET /workout-templates`, `GET /workout-templates/{id}`, `GET /loops` |
| `workouts:create` | `POST /workout-templates` |
| `exercises:read` | `GET /exercises`, `GET /exercises/{id}`, `/exercises/filters`, `/exercises/{id}/similar` |

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/auth/api-tokens \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Claude Desktop",
    "scopes": ["workouts:read", "workouts:create", "exercises:read"],
    "expiresAt": null
  }'
```

```json
{
  "token": {
    "id": "8b1f2a3c-4d5e-6f70-8192-a3b4c5d6e7f8",
    "name": "Claude Desktop",
    "scopes": ["workouts:read", "workouts:create", "exercises:read"],
    "createdAt": "2026-12-11T10:00:00.000Z",
    "lastUsedAt": null,
    "expiresAt": null,
    "revokedAt": null
  },
  "secret": "vidar_YmFzZTY0dXJs…"
}
```

Un jeton expiré ou révoqué renvoie 401 ; une portée insuffisante renvoie 403 avec
le nom de la portée manquante. `lastUsedAt` est mis à jour à chaque appel réussi.

### Séances modèles

Création complète d'une séance modèle (blocs, exercices, séries), sans passer par
`/sync/push`. Le serveur génère tous les identifiants et écrit `serverUpdatedAt` :
la séance apparaît immédiatement dans le `GET /sync/pull` des autres appareils.
Aucune route de mise à jour ou de suppression n'existe pour l'instant.

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `POST` | `/workout-templates` | user | Bearer (JWT ou jeton `workouts:create`) | Crée la séance complète (201). |
| `GET` | `/workout-templates` | user | Bearer (JWT ou jeton `workouts:read`) | Liste paginée des séances non supprimées. |
| `GET` | `/workout-templates/{id}` | user | Bearer (JWT ou jeton `workouts:read`) | Séance complète ; 404 si absente ou appartenant à un autre utilisateur. |

Champs cibles acceptés selon le `trackingType` de l'exercice :

| `trackingType` | Champs cibles |
|---|---|
| `weight_reps` | `targetReps`, `targetWeightKg` |
| `bodyweight_reps` | `targetReps`, `targetWeightKg` |
| `reps` | `targetReps` |
| `duration` | `targetDurationSec` |
| `distance` | `targetDistanceM` |

Les autres champs cibles doivent rester `null`. `kind: "single"` exige exactement
un exercice, `superset` entre 2 et 3, `circuit` au moins 3. Chaque série de travail
doit avoir au moins une cible strictement positive. `clientRequestId` est une clé
d'idempotence facultative : rejouer le même identifiant renvoie la séance déjà créée.

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/workout-templates \
  -H "Authorization: Bearer vidar_..." \
  -H "Content-Type: application/json" \
  -d '{
    "clientRequestId": "mcp-2026-12-11-push",
    "name": "Push du lundi",
    "note": "Semaine 1",
    "blocks": [
      {
        "kind": "single",
        "items": [
          {
            "exerciseId": "0001",
            "sets": [
              { "kind": "warmup", "targetReps": 15, "targetWeightKg": 20 },
              { "kind": "work", "targetReps": 10, "targetWeightKg": 40 }
            ]
          }
        ]
      }
    ]
  }'
```

```json
{
  "id": "6f2a1c3e-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
  "name": "Push du lundi",
  "note": "Semaine 1",
  "blocks": [
    {
      "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      "kind": "single",
      "rounds": 1,
      "restAfterBlockSec": 0,
      "items": [
        {
          "id": "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
          "exerciseId": "0001",
          "note": null,
          "restSec": null,
          "fallbackVariantId": null,
          "sets": [
            {
              "id": "3c4d5e6f-7a8b-4c9d-0e1f-2a3b4c5d6e7f",
              "kind": "warmup",
              "restSec": null,
              "target": { "reps": 15, "weightKg": 20, "durationSec": null, "distanceM": null }
            }
          ]
        }
      ]
    }
  ],
  "createdAt": "2026-12-11T10:00:00.000Z",
  "updatedAt": "2026-12-11T10:00:00.000Z",
  "deletedAt": null
}
```

Une charge invalide renvoie 422 avec le chemin exact de chaque champ fautif :

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "La séance modèle est invalide.",
    "details": [
      {
        "path": "blocks[0].items[0].sets[1].targetReps",
        "message": "Le champ targetReps n'est pas utilisé pour un exercice de type duration."
      }
    ]
  }
}
```

### Boucles

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/loops` | user | Bearer (JWT ou jeton `workouts:read`) | Liste paginée des boucles (routines), statut compris. |

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/loops?page=1&limit=20" \
  -H "Authorization: Bearer vidar_..."
```

```json
{
  "data": [
    {
      "id": "9a8b7c6d-5e4f-3a2b-1c0d-9e8f7a6b5c4d",
      "name": "Push Pull",
      "status": "active",
      "isCyclic": true,
      "entries": [{ "id": "entry-1", "workoutTemplateId": "6f2a1c3e-4b5d-4e6f-8a9b-0c1d2e3f4a5b" }],
      "cursorIndex": 0,
      "cycleCount": 3,
      "createdAt": "2026-12-01T10:00:00.000Z",
      "updatedAt": "2026-12-11T10:00:00.000Z",
      "deletedAt": null
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

### Admin

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/admin/users` | admin | Bearer (claim `role: admin`) | Liste paginée des utilisateurs, sans hash de mot de passe. |

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/admin/users?page=1&limit=2" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": [
    {
      "id": "664a1b2c3d4e5f6a7b8c9d0e",
      "email": "user@example.com",
      "displayName": "Jean Dupont",
      "role": "user",
      "createdAt": "2026-07-27T10:00:00.000Z",
      "updatedAt": "2026-07-27T10:00:00.000Z"
    }
  ],
  "meta": { "total": 42, "page": 1, "limit": 2, "totalPages": 21 }
}
```

### Exercices

Le schéma `Exercise` ci-dessous est identique partout (`GET`, `POST`, `PATCH`,
`/similar`, favoris, export, sync). `image` et `gifUrl` sont des URL **relatives** :
préfixez-les avec l'origine de l'API et envoyez le jeton pour les télécharger.

```json
{
  "id": "0025",
  "source": "catalog",
  "name": "développé couché à la barre",
  "type": "force",
  "bodyPart": "poitrine",
  "equipment": "barre",
  "target": "pectoraux",
  "muscleGroup": "triceps",
  "secondaryMuscles": ["triceps", "épaules"],
  "instructions": "Allongez-vous sur le banc, saisissez la barre…",
  "instructionSteps": ["Saisir la barre.", "Descendre contrôlé.", "Pousser."],
  "trackingType": "weight_reps",
  "image": "/api/v1/media/images/0025-EIeI8Vf.jpg",
  "gifUrl": "/api/v1/media/videos/0025-EIeI8Vf.gif",
  "attribution": "© Gym visual — https://gymvisual.com/",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2026-12-06T10:00:00.000Z"
}
```

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/exercises` | user | Bearer | Liste filtrée/triée par nom : catalogue + exercices perso de l'utilisateur. |
| `GET` | `/exercises/filters` | user | Bearer | Valeurs distinctes + compteurs pour `bodyPart`, `equipment`, `target`, `muscle`, `type`, `trackingType`. |
| `GET` | `/exercises/{id}` | user | Bearer | Un exercice (catalogue ou perso), 404 sinon. |
| `POST` | `/exercises` | user | Bearer | Crée un exercice perso (201). |
| `PATCH` | `/exercises/{id}` | user | Bearer | Modifie un exercice perso ; 403 sur le catalogue. |
| `DELETE` | `/exercises/{id}` | user | Bearer | Suppression logique d'un exercice perso (204) ; 403 sur le catalogue. |
| `GET` | `/exercises/{id}/similar` | user | Bearer | Suggestions triées par score de pertinence (voir ci-dessous). |

Paramètres de `GET /exercises` (tous facultatifs, combinés en **ET**) :

| Paramètre | Type | Défaut | Description |
|---|---|---|---|
| `search` | string (≤ 120) | — | Recherche sur le nom, insensible aux accents et à la casse (« developpe » trouve « développé »). |
| `bodyPart` | string | — | Partie du corps exacte. |
| `target` | string | — | Muscle cible exact. |
| `secondaryMuscle` | string | — | Muscle présent dans `secondaryMuscles`. |
| `muscle` | string | — | Cible **ou** muscle secondaire. |
| `equipment` | string | — | Matériel exact (valeur normalisée). |
| `type` | enum | — | `à vérifier`, `cardio`, `équilibre`, `étirement`, `force`, `mobilité`, `puissance`. |
| `trackingType` | enum | — | `weight_reps`, `bodyweight_reps`, `reps`, `duration`, `distance`. |
| `source` | enum | `all` | `catalog`, `custom` ou `all`. |
| `includeDuplicates` | boolean | `false` | Affiche les 7 doublons connus du catalogue (`duplicateOf`). |
| `page` | integer ≥ 1 | `1` | Numéro de page. |
| `limit` | integer 1–100 | `20` | Taille de page. |

Un **doublon** est une entrée du catalogue marquée `duplicateOf` à l'import : même nom
de base normalisé, même partie du corps, même matériel et même cible qu'une autre entrée
(7 paires identifiées dans le dataset, 1324 documents au total). `meta.total` compte
**toujours** tous les exercices correspondants, doublons inclus ; seul `data` les masque
par défaut.

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/exercises?limit=1" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": [
    {
      "id": "0025",
      "source": "catalog",
      "name": "développé couché à la barre",
      "type": "force",
      "bodyPart": "poitrine",
      "equipment": "barre",
      "target": "pectoraux",
      "muscleGroup": "triceps",
      "secondaryMuscles": ["triceps", "épaules"],
      "instructions": "Allongez-vous sur le banc, saisissez la barre…",
      "instructionSteps": ["Saisir la barre.", "Descendre contrôlé.", "Pousser."],
      "trackingType": "weight_reps",
      "image": "/api/v1/media/images/0025-EIeI8Vf.jpg",
      "gifUrl": "/api/v1/media/videos/0025-EIeI8Vf.gif",
      "attribution": "© Gym visual — https://gymvisual.com/",
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2026-12-06T10:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 1, "total": 1324, "totalPages": 1324 }
}
```

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/exercises/filters" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "bodyPart": [{ "value": "poitrine", "count": 120 }],
  "equipment": [{ "value": "barre", "count": 210 }],
  "target": [{ "value": "pectoraux", "count": 95 }],
  "muscle": [{ "value": "triceps", "count": 180 }],
  "type": [{ "value": "force", "count": 870 }],
  "trackingType": [{ "value": "weight_reps", "count": 780 }]
}
```

`POST /exercises` — obligatoires : `name`, `bodyPart`, `equipment`, `target`,
`trackingType`. Facultatifs : `type` (défaut `à vérifier`), `muscleGroup` (défaut
`target`), `secondaryMuscles`, `instructions`, `instructionSteps`.

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/exercises \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Développé haltères",
    "bodyPart": "poitrine",
    "equipment": "haltère",
    "target": "pectoraux",
    "trackingType": "weight_reps"
  }'
```

```json
{
  "id": "7d9f4b2e-3c1a-4f5e-8b6d-2a9c0e1f4b7d",
  "source": "custom",
  "name": "Développé haltères",
  "type": "à vérifier",
  "bodyPart": "poitrine",
  "equipment": "haltère",
  "target": "pectoraux",
  "muscleGroup": "pectoraux",
  "secondaryMuscles": [],
  "instructions": "",
  "instructionSteps": [],
  "trackingType": "weight_reps",
  "image": null,
  "gifUrl": null,
  "attribution": null,
  "createdAt": "2026-12-06T10:00:00.000Z",
  "updatedAt": "2026-12-06T10:00:00.000Z"
}
```

`GET /exercises/{id}/similar?limit=10` — score de pertinence : `+4` même nom de base
normalisé, `+3` même cible, `+1` même matériel, `+0.5` même partie du corps, `+1` par
muscle secondaire partagé (plafonné à `+3`). `limit` : 1–20, défaut 10.

### Variantes

Une variante est un libellé propre à l'utilisateur pour un exercice (« prise serrée »),
éventuellement lié à un exercice proche du catalogue.

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/exercises/{id}/variants` | user | Bearer | Variantes de l'utilisateur pour cet exercice. |
| `POST` | `/exercises/{id}/variants` | user | Bearer | Crée une variante (201) ; `linkedExerciseId` facultatif. |
| `PATCH` | `/variants/{id}` | user | Bearer | Modifie `label` et/ou `linkedExerciseId`. |
| `DELETE` | `/variants/{id}` | user | Bearer | Suppression logique (204). |

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/exercises/0001/variants \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"label":"Prise serrée","linkedExerciseId":"0002"}'
```

```json
{
  "id": "3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b",
  "exerciseId": "0001",
  "linkedExerciseId": "0002",
  "label": "Prise serrée",
  "createdAt": "2026-12-06T10:00:00.000Z",
  "updatedAt": "2026-12-06T10:00:00.000Z",
  "deletedAt": null
}
```

### Sync

Synchronisation hors ligne idempotente. Voir **`docs/SYNC.md`** pour les entités, le
format des opérations et un exemple complet.

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `POST` | `/sync/push` | user | Bearer | Applique 1–100 opérations et renvoie un résultat par opération + un curseur. |
| `GET` | `/sync/pull` | user | Bearer | Renvoie les changements après un curseur, groupés par entité. |

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/sync/push \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "iphone-corentin",
    "operations": [
      {
        "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
        "entityType": "exerciseFavorite",
        "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
        "action": "create",
        "updatedAt": "2026-12-06T10:00:00.000Z",
        "payload": { "exerciseId": "0001", "createdAt": "2026-12-06T09:59:00.000Z" }
      }
    ]
  }'
```

```json
{
  "results": [
    {
      "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
      "entityType": "exerciseFavorite",
      "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
      "status": "applied",
      "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
    }
  ],
  "cursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafA",
  "serverTime": "2026-12-06T10:00:00.003Z"
}
```

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/sync/pull?limit=500" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "changes": {
    "exercise": [],
    "exerciseVariant": [],
    "workoutTemplate": [],
    "routine": [],
    "exerciseFavorite": [
      {
        "id": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
        "data": { "exerciseId": "0001", "createdAt": "2026-12-06T09:59:00.000Z" },
        "deletedAt": null,
        "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
      }
    ],
    "session": [],
    "settings": []
  },
  "nextCursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafDFjMmQzZTRmLTVhNmItN2M4ZC05ZTBmLTFhMmIzYzRkNWU2Zg",
  "hasMore": false,
  "limit": 500
}
```

### Médias

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/media/{chemin}` | user | Bearer | Sert une image/GIF du volume `MEDIA_DIR`. |

Réponses : `200` avec le binaire et les en-têtes `Cache-Control: public, max-age=31536000,
immutable`, `ETag` et `X-Content-Type-Options: nosniff` ; `304` si `If-None-Match`
correspond ; `401` sans jeton ; `404` si le fichier n'existe pas ; `429` au-delà de la
limite. Les chemins média ne changent jamais : le cache peut être permanent.

```sh
curl -D - -o /tmp/0001.gif \
  -H "Authorization: Bearer $TOKEN" \
  https://vidar-api.sleipnir.ovh/api/v1/media/videos/0025-EIeI8Vf.gif
```

```http
HTTP/1.1 200 OK
cache-control: public, max-age=31536000, immutable
etag: "W/\"5f-1a2b3c4d\""
content-type: image/gif
x-content-type-options: nosniff
content-length: 95
```

### Export

| Méthode | Chemin | Rôle | Authentification | Description |
|---|---|---|---|---|
| `GET` | `/export` | user | Bearer | Sauvegarde JSON complète des données de l'utilisateur (hors catalogue). |

```sh
curl https://vidar-api.sleipnir.ovh/api/v1/export \
  -H "Authorization: Bearer $TOKEN" -o vidar-export.json
```

```json
{
  "exportedAt": "2026-12-06T10:00:00.000Z",
  "schemaVersion": 1,
  "user": {
    "id": "664a1b2c3d4e5f6a7b8c9d0e",
    "email": "user@example.com",
    "displayName": "Jean Dupont",
    "role": "user",
    "createdAt": "2026-07-27T10:00:00.000Z",
    "updatedAt": "2026-07-27T10:00:00.000Z"
  },
  "customExercises": [],
  "variants": [],
  "workoutTemplates": [],
  "routines": [],
  "favorites": [],
  "sessions": [],
  "settings": {
    "themeMode": "dark",
    "mediaBudgetMb": 500,
    "id": "664a1b2c3d4e5f6a7b8c9d0e",
    "createdAt": "2026-07-27T10:00:00.000Z",
    "updatedAt": "2026-12-06T09:00:00.000Z"
  }
}
```

`settings` vaut `null` tant que l'utilisateur n'a jamais synchronisé ses réglages.
