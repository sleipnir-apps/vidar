# Serveur MCP Vidar

`apps/mcp` expose Vidar à un client MCP (Claude Desktop, Claude Code, etc.) pour
**lire** le catalogue, les séances modèles et les boucles, et **créer** des séances
modèles complètes. Le serveur ne supprime ni ne modifie rien : toute édition reste
dans l'application.

```
apps/mcp/
  src/main.ts    point d'entrée (HTTP par défaut, --stdio en second)
  src/server.ts  création du serveur MCP, transports HTTP et stdio
  src/tools.ts   les 7 outils et leurs schémas Zod
  src/client.ts  client HTTP vers l'API Vidar
  src/env.ts     variables d'environnement validées par Zod
  .env.example   modèle de configuration, sans secret
```

## 1. Créer un jeton d'API Vidar

Le serveur MCP s'authentifie auprès du backend avec un jeton d'API `vidar_...`, pas
avec le JWT de l'application. Créez-en un depuis un compte connecté :

```sh
curl -X POST https://vidar-api.sleipnir.ovh/api/v1/auth/api-tokens \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Claude Desktop",
    "scopes": ["workouts:read", "workouts:create", "exercises:read"]
  }'
```

La réponse contient `secret` (`vidar_...`) **une seule fois** : copiez-le
immédiatement. Seul son hash SHA-256 est stocké côté serveur. Pour révoquer un jeton :
`DELETE /api/v1/auth/api-tokens/{id}` (avec le JWT, jamais avec le jeton lui-même).

## 2. Configurer

Copiez `apps/mcp/.env.example` vers `apps/mcp/.env` et renseignez :

| Variable | Rôle | Exemple |
|---|---|---|
| `VIDAR_API_URL` | Racine de l'API, `/api/v1` compris | `https://vidar-api.sleipnir.ovh/api/v1` |
| `VIDAR_API_TOKEN` | Jeton d'API Vidar | `vidar_...` |
| `MCP_AUTH_TOKEN` | Bearer exigé par le transport HTTP | `openssl rand -hex 32` |
| `MCP_HTTP_HOST` | Interface d'écoute | `127.0.0.1` |
| `MCP_HTTP_PORT` | Port d'écoute | `3333` |

Les variables sont validées au démarrage (`src/env.ts`) et le processus échoue avec
un message lisible si l'une manque. Aucun secret ne doit être commité : `.env` est
ignoré par git, seul `.env.example` est versionné.

## 3. Démarrer

```sh
bun install
bun run --cwd apps/mcp start        # HTTP streamable, http://127.0.0.1:3333/mcp
bun run --cwd apps/mcp start:stdio  # stdio, pour un client qui lance le processus
bun run --cwd apps/mcp dev          # HTTP avec rechargement
```

Le transport HTTP est le mode principal : il sert un unique endpoint `POST /mcp`
(protocole MCP streamable). Chaque requête doit porter
`Authorization: Bearer $MCP_AUTH_TOKEN` ; sans ce jeton, la réponse est 401.

## 4. Exposer le transport HTTP

Pour un client distant, exposez le port avec un tunnel. Exemple avec `cloudflared` :

```sh
cloudflared tunnel --url http://127.0.0.1:3333
# puis utilisez https://<sous-domaine>.trycloudflare.com/mcp
```

`MCP_AUTH_TOKEN` protège l'accès ; ne le placez jamais dans une URL. Pour un accès
durable, préférez un tunnel nommé ou un reverse proxy avec HTTPS. Le serveur ne
journalise jamais les jetons (ni celui du MCP, ni celui de l'API Vidar).

## 5. Configurer le client MCP

### Claude Desktop — stdio

```json
{
  "mcpServers": {
    "vidar": {
      "command": "bun",
      "args": ["/chemin/absolu/vidar/apps/mcp/src/main.ts", "--stdio"],
      "env": {
        "VIDAR_API_URL": "https://vidar-api.sleipnir.ovh/api/v1",
        "VIDAR_API_TOKEN": "vidar_...",
        "MCP_AUTH_TOKEN": "valeur-longue-aleatoire"
      }
    }
  }
}
```

`MCP_AUTH_TOKEN` n'est pas utilisé en stdio mais reste requis par la validation de
configuration ; mettez la même valeur que dans `.env`.

### Client HTTP distant

```json
{
  "mcpServers": {
    "vidar": {
      "url": "https://<sous-domaine>.trycloudflare.com/mcp",
      "headers": { "Authorization": "Bearer $MCP_AUTH_TOKEN" }
    }
  }
}
```

Selon le client, le champ peut s'appeler `headers`, `httpUrl` ou passer par un
connecteur OAuth ; l'essentiel est l'URL `/mcp` et l'en-tête `Authorization` Bearer.

## 6. Outils

| Outil | Portée Vidar | Lecture seule | Rôle |
|---|---|---|---|
| `search_exercises` | `exercises:read` | oui | Recherche par nom, `trackingType`, matériel, muscle ou partie du corps. |
| `get_exercise` | `exercises:read` | oui | Fiche complète d'un exercice (consignes, muscles, `trackingType`). |
| `list_workout_templates` | `workouts:read` | oui | Liste paginée des séances modèles. |
| `get_workout_template` | `workouts:read` | oui | Séance complète (blocs, exercices, séries). |
| `create_workout_template` | `workouts:create` | non | Crée une séance modèle complète. |
| `list_loops` | `workouts:read` | oui | Boucles de l'utilisateur avec leur statut. |
| `get_active_loop` | `workouts:read` | oui | Boucle active, ou `{ "activeLoop": null }`. |

Ordre recommandé pour une création : `search_exercises` → `get_exercise` si un doute
sur le `trackingType` → `create_workout_template`. Les descriptions des outils
rappellent quels champs cible vont avec quel `trackingType`.

### Exemple — rechercher un exercice

```json
{ "query": "développé couché", "trackingType": "weight_reps", "limit": 5 }
```

```json
{
  "total": 3,
  "page": 1,
  "limit": 5,
  "exercises": [
    {
      "id": "0001",
      "name": "Développé couché",
      "trackingType": "weight_reps",
      "equipment": "barre",
      "muscleGroup": "Pectoraux"
    }
  ]
}
```

### Exemple — créer une séance

```json
{
  "clientRequestId": "claude-push-2026-12-11",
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
}
```

Règles rappelées par le schéma : nom non vide, au moins un bloc ; `single` = 1
exercice, `superset` = 2 à 3, `circuit` ≥ 3 ; au moins une cible strictement
positive par série de travail ; champs cible cohérents avec le `trackingType`.
`clientRequestId` rend l'appel idempotent : un nouvel essai avec la même clé renvoie
la séance déjà créée, sans doublon. La séance est immédiatement visible dans
`GET /sync/pull`, donc dans l'application au prochain rafraîchissement.

## 7. Erreurs

- **401** : `MCP_AUTH_TOKEN` absent ou faux (transport), ou jeton Vidar inconnu,
  révoqué ou expiré (backend).
- **403** : le jeton Vidar n'a pas la portée de l'outil appelé.
- **422** : la séance est invalide ; le backend renvoie `details` avec le chemin
  exact du champ (`blocks[0].items[1].sets[2].targetReps`). Le serveur MCP relaie
  ce corps **tel quel** (outil marqué `isError`), ce qui permet au client de
  corriger la charge et de réessayer.
- **404** : séance, exercice ou boucle introuvable, ou appartenant à un autre compte.

## 8. Sécurité

- Ne commitez jamais `.env` ni un jeton réel ; seul `.env.example` est versionné.
- Accordez le minimum de portées : sans `workouts:create`, un jeton compromis ne
  peut pas créer de séance ; sans `workouts:read`, il ne peut rien lire.
- Un jeton d'API ne peut ni créer d'autres jetons, ni appeler `/admin/*` ou
  `/sync/*` : ces routes restent réservées au JWT de l'application.
- Révoyez et recréez le jeton après une exposition suspecte. `lastUsedAt` permet
  de repérer une utilisation inattendue.
- `MCP_AUTH_TOKEN` protège le transport HTTP ; changez-le si vous changez de tunnel
  ou si le client est partagé.
