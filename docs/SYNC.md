# Synchronisation hors ligne

L'app mobile est **offline-first** : chaque appareil écrit d'abord dans sa base locale
(SQLite/Expo) puis pousse ses opérations à l'API et tire les changements des autres
appareils. Deux endpoints portent tout le protocole :

| Méthode | Chemin | Rôle |
|---|---|---|
| `POST` | `/api/v1/sync/push` | Envoie 1–100 opérations, idempotentes, appliquées dans l'ordre des dépendances. |
| `GET` | `/api/v1/sync/pull` | Renvoie les changements postérieurs à un curseur, groupés par entité. |

Principes :

- **Identifiants client** : l'appareil génère les UUID des entités et des opérations.
  Les identifiants du catalogue (`0001`–`1324`, motif `^\d{4}$`) sont réservés et refusés.
- **Idempotence** : rejouer un `operationId` déjà traité renvoie le résultat d'origine
  sans réécrire la donnée (index unique `(userId, operationId)` dans `sync_log`).
- **Dernière écriture gagnante (LWW)** : l'opération n'est appliquée que si son
  `updatedAt` est strictement supérieur à celui de la version serveur. Une version égale
  ou plus ancienne est renvoyée en `stale` avec la version serveur dans `current`.
- **Suppression logique** : `action: "delete"` écrit un tombstone (`deletedAt`) ; le
  document reste visible dans les pull pour que les autres appareils le suppriment.
- **Aucune perte silencieuse** : chaque opération reçoit un résultat `applied`, `stale`
  ou `rejected` (avec `reason`).

## Entités synchronisables

| `entityType` | Contenu | Collection Mongo | Champs du `payload` |
|---|---|---|---|
| `exercise` | Exercice perso de l'utilisateur | `exercises` (`ownerId` = utilisateur) | `name`, `type`, `bodyPart`, `equipment`, `target`, `muscleGroup`, `secondaryMuscles[]`, `instructions`, `instructionSteps[]`, `trackingType`, `createdAt` |
| `exerciseVariant` | Variante d'un exercice | `exercise_variants` | `exerciseId`, `linkedExerciseId`, `label`, `createdAt` |
| `workoutTemplate` | Séance modèle | `workout_templates` | `name`, `note`, `blocks[]` (blocs `single`/`superset`/`circuit` avec `rounds`, `restAfterBlockSec`, `items[]` → exercices, `sets[]` cibles), `createdAt` |
| `routine` | Boucle (curseur + statut) | `routines` | `name`, `status` (`active`/`archived`/`completed`), `isCyclic`, `entries[]` (`id`, `workoutTemplateId`), `cursorIndex`, `cycleCount`, `createdAt` |
| `exerciseFavorite` | Favori | `exercise_favorites` | `exerciseId`, `createdAt` |
| `session` | Séance réalisée ou en cours | `sessions` | `templateId`, `loopId`, `loopEntryId`, `status` (`in_progress`/`completed`/`ended_early`), `startedAt`, `endedAt`, `countedInLoop`, `snapshot`, `performed[]` (séries et segments), `notes`, `restEndsAt`, `createdAt` |
| `settings` | Réglages utilisateur | `user_settings` | `themeMode` (`system`/`light`/`dark`), `mediaBudgetMb`, `createdAt` |

Le catalogue partagé (`ownerId: null`) n'est **jamais** synchronisé : il est identique
pour tous et importé côté serveur (`bun run import:exercises`).

### Détail des entités à état particulier

- **Séance en cours (reprise)** : `status: "in_progress"`, `endedAt: null`,
  `restEndsAt` peut être renseigné. L'app pousse la séance à chaque série terminée pour
  pouvoir la reprendre sur un autre appareil ; un pull renvoie la version la plus récente.
- **Séance terminée en avance** : `status: "ended_early"` avec `endedAt` non nul.
  Une séance terminée normalement utilise `status: "completed"`. Dans les deux cas,
  `countedInLoop` indique si elle consomme le curseur de la boucle.
- **Boucle (curseur)** : `cursorIndex` pointe sur la prochaine entrée (`entries[]`) à
  faire ; il doit rester dans les bornes. `cycleCount` compte les tours terminés.
  `status` vaut `active`, `archived` ou `completed` (boucle finie arrivée au bout, non
  archivée automatiquement). Une seule boucle peut être `active` par utilisateur : la
  réconciliation locale après pull garde la plus récemment modifiée.
- **Favoris** : un seul favori actif par `(utilisateur, exerciseId)`. Un doublon est
  renvoyé en `stale` avec la version existante.
- **Réglages** : une seule ligne par utilisateur. Un appareil qui pousse un nouvel
  identifiant de réglages reçoit `rejected` et doit mettre à jour l'identifiant existant
  (indiqué dans `reason`).

## Format d'une opération

```json
{
  "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
  "entityType": "session",
  "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
  "action": "create",
  "updatedAt": "2026-12-06T10:00:00.000Z",
  "deletedAt": null,
  "payload": {
    "status": "completed",
    "startedAt": "2026-12-06T09:00:00.000Z",
    "endedAt": "2026-12-06T10:00:00.000Z",
    "countedInLoop": true,
    "snapshot": { "templateId": null, "name": "Séance du matin", "blocks": [] },
    "performed": [],
    "notes": "Séance complète",
    "createdAt": "2026-12-06T09:00:00.000Z",
    "templateId": null,
    "loopId": null,
    "restEndsAt": null
  }
}
```

| Champ | Type | Rôle |
|---|---|---|
| `operationId` | string (1–100) | UUID client, **clé d'idempotence**. Rejouer le même identifiant ne réapplique rien. |
| `entityType` | enum | `exercise`, `exerciseVariant`, `workoutTemplate`, `routine`, `exerciseFavorite`, `session`, `settings`. |
| `entityId` | string (1–100) | UUID client de l'entité (jamais un id catalogue). |
| `action` | enum | `create`, `update` ou `delete`. |
| `updatedAt` | ISO 8601 | Horloge client, utilisée pour le LWW. |
| `deletedAt` | ISO 8601 \| null | Date de suppression logique ; `null` par défaut. OBLIGATOIRE en pratique pour `action: "delete"`. |
| `payload` | objet \| null | Entité complète (tous les champs sauf `id`, `updatedAt`, `deletedAt` serveur). `null` accepté pour `delete`. |

Le lot envoyé est `{ "clientId": "iphone-corentin", "operations": [ … ] }` :
1 à 100 opérations, `clientId` n'est qu'un identifiant d'appareil pour le journal.

## Ordre d'application et validations

Même si le client envoie les opérations dans le désordre, le serveur les réordonne par
dépendance :

`exercise` → `exerciseVariant` → `workoutTemplate` → `routine` → `exerciseFavorite`
→ `session` → `settings`

À l'intérieur d'un même type, l'ordre du lot est conservé. Les références sont
vérifiées contre les identifiants déjà connus du serveur **et** ceux du lot :

| Opération | Références vérifiées |
|---|---|
| `exerciseVariant` | `exerciseId`, `linkedExerciseId` existent et sont visibles. |
| `workoutTemplate` | chaque `exerciseId` des `items[]`, et `fallbackVariantId` s'il est fourni. |
| `routine` | chaque `workoutTemplateId` des `entries[]`. |
| `exerciseFavorite` | `exerciseId`. |
| `session` | aucune référence obligatoire (le `snapshot` fige la séance). |

Un exercice, une variante, une séance modèle, une boucle ou une séance appartenant à un
autre utilisateur est traité comme introuvable (`rejected`), jamais comme modifiable.

## Réponse de `POST /sync/push`

```json
{
  "results": [
    {
      "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
      "entityType": "session",
      "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
      "status": "applied",
      "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
    },
    {
      "operationId": "9a8b7c6d-5e4f-3a2b-1c0d-9e8f7a6b5c4d",
      "entityType": "exerciseVariant",
      "entityId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      "status": "rejected",
      "reason": "Exercice introuvable."
    }
  ],
  "cursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafA",
  "serverTime": "2026-12-06T10:00:00.003Z"
}
```

- `results` : un résultat par opération, **dans l'ordre d'entrée**.
- `status` :
  - `applied` — écrit (ou rejoué à l'identique) ;
  - `stale` — le serveur a gardé une version plus récente ; `current` contient cette
    version et `reason` l'explique ;
  - `rejected` — refusé ; `reason` est un message lisible.
- `cursor` : position **juste après ce lot**. Un `pull` avec ce curseur ne renvoie rien
  de ce qui vient d'être écrit, mais bien les changements suivants (y compris ceux
  d'autres appareils).
- `serverTime` : horloge serveur au moment du lot.

### Motifs de rejet

| `reason` | Cause |
|---|---|
| `Les identifiants du catalogue sont réservés.` | `entityId` d'exercice au format `^\d{4}$`. |
| `Le catalogue est en lecture seule.` | Modification/suppression d'un exercice `ownerId: null`. |
| `Exercice introuvable.` / `Exercice lié introuvable.` | Référence absente ou appartenant à un autre utilisateur. |
| `Séance modèle introuvable.` / `Variante de repli introuvable.` | Référence de séance modèle invalide. |
| `Boucle introuvable.` / `Séance introuvable.` / `Variante introuvable.` / `Favori introuvable.` | Entité appartenant à un autre utilisateur. |
| `Payload manquant.` | `payload: null` sur une action `create`/`update`. |
| `Des réglages existent déjà (<id>) : mettez à jour cet identifiant.` | Deuxième ligne de réglages pour le même utilisateur. |

## Réponse de `GET /sync/pull`

```json
{
  "changes": {
    "exercise": [],
    "exerciseVariant": [],
    "workoutTemplate": [],
    "routine": [],
    "exerciseFavorite": [],
    "session": [
      {
        "id": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
        "data": {
          "templateId": null,
          "loopId": null,
          "status": "completed",
          "startedAt": "2026-12-06T09:00:00.000Z",
          "endedAt": "2026-12-06T10:00:00.000Z",
          "countedInLoop": true,
          "snapshot": {
            "templateId": null,
            "name": "Séance du matin",
            "blocks": [{
              "id": "block-1",
              "kind": "single",
              "rounds": 1,
              "items": [{
                "id": "template-exercise-1",
                "exerciseId": "0001",
                "note": null,
                "restSec": 90,
                "fallbackVariantId": null,
                "sets": [{
                  "id": "set-1",
                  "kind": "work",
                  "target": { "reps": 10, "weightKg": 40, "durationSec": null, "distanceM": null }
                }]
              }]
            }]
          },
          "performed": [{
            "blockId": "block-1",
            "blockIndex": 0,
            "exerciseId": "0001",
            "exerciseName": "Développé couché",
            "position": 0,
            "variantId": null,
            "note": "Bonne sensation",
            "sets": [{
              "id": "performed-set-1",
              "kind": "work",
              "segments": [
                { "variantId": null, "reps": 10, "weightKg": 40, "durationSec": null, "distanceM": null },
                { "variantId": null, "reps": 8, "weightKg": 30, "durationSec": null, "distanceM": null }
              ],
              "feeling": 4,
              "rpe": 8,
              "completedAt": "2026-12-06T09:10:00.000Z"
            }]
          }],
          "notes": "Séance complète",
          "restEndsAt": null,
          "createdAt": "2026-12-06T09:00:00.000Z"
        },
        "deletedAt": null,
        "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
      }
    ],
    "settings": []
  },
  "nextCursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafDFjMmQzZTRmLTVhNmItN2M4ZC05ZTBmLTFhMmIzYzRkNWU2Zg",
  "hasMore": false,
  "limit": 500
}
```

- `changes` : toutes les clés sont **toujours présentes**, même vides.
- `data` : payload de l'entité. Un tombstone (`deletedAt` non nul) conserve sa dernière
  donnée pour permettre une éventuelle restauration.
- `nextCursor` : à renvoyer au prochain pull. `null` quand aucun changement n'a jamais
  été vu et qu'aucun curseur n'était fourni.
- `hasMore` : `true` s'il reste des changements ; rappeler `pull(nextCursor)` jusqu'à
  `false`.
- `limit` : 1–1000, défaut **500**. Le curseur est opaque (base64url de
  `serverUpdatedAt|id`) ; ne pas le construire à la main.

Sans `cursor`, le pull renvoie **tout** l'état synchronisé de l'utilisateur (première
synchronisation d'un appareil). Une entité supprimée n'apparaît plus que sous forme de
tombstone.

## Exemple complet — séance réalisée

1. L'appareil A pousse la séance (avec ses séries, segments et statut) :

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/sync/push \
  -H "Authorization: Bearer $TOKEN_A" \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "client-a",
    "operations": [{
      "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
      "entityType": "session",
      "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
      "action": "create",
      "updatedAt": "2026-12-06T10:00:00.000Z",
      "deletedAt": null,
      "payload": {
        "templateId": null,
        "loopId": null,
        "status": "completed",
        "startedAt": "2026-12-06T09:00:00.000Z",
        "endedAt": "2026-12-06T10:00:00.000Z",
        "countedInLoop": true,
        "snapshot": {
          "templateId": null,
          "name": "Séance du matin",
          "blocks": [{
            "id": "block-1",
            "kind": "single",
            "rounds": 1,
            "items": [{
              "id": "template-exercise-1",
              "exerciseId": "0001",
              "note": null,
              "restSec": 90,
              "fallbackVariantId": null,
              "sets": [{
                "id": "set-1",
                "kind": "work",
                "target": { "reps": 10, "weightKg": 40, "durationSec": null, "distanceM": null }
              }]
            }]
          }]
        },
        "performed": [{
          "blockId": "block-1",
          "blockIndex": 0,
          "exerciseId": "0001",
          "exerciseName": "Développé couché",
          "position": 0,
          "variantId": null,
          "note": "Bonne sensation",
          "sets": [{
            "id": "performed-set-1",
            "kind": "work",
            "segments": [
              { "variantId": null, "reps": 10, "weightKg": 40, "durationSec": null, "distanceM": null },
              { "variantId": null, "reps": 8, "weightKg": 30, "durationSec": null, "distanceM": null }
            ],
            "feeling": 4,
            "rpe": 8,
            "completedAt": "2026-12-06T09:10:00.000Z"
          }]
        }],
        "notes": "Séance complète",
        "restEndsAt": null,
        "createdAt": "2026-12-06T09:00:00.000Z"
      }
    }]
  }'
```

```json
{
  "results": [{
    "operationId": "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
    "entityType": "session",
    "entityId": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
    "status": "applied",
    "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
  }],
  "cursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafA",
  "serverTime": "2026-12-06T10:00:00.003Z"
}
```

2. L'appareil B (même utilisateur) tire les changements :

```sh
curl "https://vidar-api.sleipnir.ovh/api/v1/sync/pull?limit=500" \
  -H "Authorization: Bearer $TOKEN_B"
```

```json
{
  "changes": {
    "exercise": [],
    "exerciseVariant": [],
    "workoutTemplate": [],
    "routine": [],
    "exerciseFavorite": [],
    "session": [{
      "id": "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
      "data": {
        "templateId": null,
        "loopId": null,
        "status": "completed",
        "startedAt": "2026-12-06T09:00:00.000Z",
        "endedAt": "2026-12-06T10:00:00.000Z",
        "countedInLoop": true,
        "snapshot": { "templateId": null, "name": "Séance du matin", "blocks": [] },
        "performed": [{ "exerciseId": "0001", "sets": [{ "id": "performed-set-1" }] }],
        "notes": "Séance complète",
        "restEndsAt": null,
        "createdAt": "2026-12-06T09:00:00.000Z"
      },
      "deletedAt": null,
      "serverUpdatedAt": "2026-12-06T10:00:00.003Z"
    }],
    "settings": []
  },
  "nextCursor": "MjAyNi0xMi0wNlQxMDowMDowMC4wMDNafDFjMmQzZTRmLTVhNmItN2M4ZC05ZTBmLTFhMmIzYzRkNWU2Zg",
  "hasMore": false,
  "limit": 500
}
```

3. L'appareil A rejoue exactement le même `push` (retry réseau) : la réponse est
identique (`applied`), la séance n'est **pas** dupliquée et `serverUpdatedAt` ne change
pas. L'appareil B peut ensuite tirer à partir du `cursor` renvoyé par son pull pour ne
recevoir que les changements suivants.

## Couverture

Toutes les entités de travail définies dans `CLAUDE.md` sont synchronisables :

| Entité métier | `entityType` | Reprise / état couvert |
|---|---|---|
| Exercices perso | `exercise` | création, modification, suppression logique |
| Variantes | `exerciseVariant` | lien facultatif vers un exercice proche |
| Séances modèles | `workoutTemplate` | blocs, `items[]`, séries cibles, variante de repli |
| Boucles | `routine` | `entries[]`, `cursorIndex`, `cycleCount`, `status` (active/archivée/terminée) |
| Séances réalisées | `session` | séries, segments (drop sets), `in_progress`/`completed`/`ended_early`, `countedInLoop` |
| Favoris | `exerciseFavorite` | unicité par exercice |
| Réglages | `settings` | une ligne par utilisateur |

Le journal `sync_log` conserve le résultat de chaque `operationId` pendant
`SYNC_LOG_TTL_DAYS` (30 jours par défaut). Un client qui rejoue une opération plus
ancienne que la rétention peut la voir réappliquée : il doit conserver localement
l'ensemble de ses `operationId` déjà confirmés.
