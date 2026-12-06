# API Vidar

Fastify 5 + MongoDB, exécutée avec Bun. Toutes les routes sont préfixées par `/api/v1`.

## Développement

```sh
bun install
cp apps/api/.env.exemple apps/api/.env   # puis adapter MONGO_URL, JWT_SECRET, JWT_REFRESH_SECRET
bun run --cwd apps/api db:migrate
bun run --cwd apps/api db:import-catalog
bun run --cwd apps/api dev               # ou: bun run --cwd apps/api start
```

Le dataset est versionné dans `apps/api/dataset` (`data/exercises.fr.json`, `images/`, `videos/`).
L'import est idempotent : le relancer ne duplique rien, n'écrase aucune correction
manuelle (`catalog.corrections.json` + documents `locked`) et ne recopie pas les médias
déjà présents. Les fichiers sont copiés vers `MEDIA_DIR`, servis sous `/api/v1/media/`
avec `Cache-Control: public, immutable` (les chemins média ne changent jamais).

## Production — derrière `vidar.sleipnir.ovh`

### 1. Variables d'environnement

| Variable | Exemple | Rôle |
|---|---|---|
| `NODE_ENV` | `production` | Active les logs JSON et le CORS strict |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Écoute HTTP interne |
| `MONGO_URL` | `mongodb://user:pass@mongo:27017/vidar?authSource=admin` | MongoDB |
| `JWT_SECRET` | 32+ caractères aléatoires | Access token |
| `JWT_REFRESH_SECRET` | 32+ caractères aléatoires, différent | Refresh token |
| `CORS_ORIGINS` | `https://vidar.sleipnir.ovh` | Origines autorisées, séparées par des virgules |
| `MEDIA_DIR` | `/data/media` | Volume média (persistant) |
| `DATASET_DIR` | `/workspace/apps/api/dataset` | Dataset source, lu à chaque démarrage |
| `MEDIA_CACHE_MAX_AGE` | `365d` | Cache des médias |
| `SYNC_LOG_TTL_DAYS` | `30` | Rétention du journal de sync |
| `BODY_LIMIT_BYTES` | `4000000` | Taille max des requêtes (batchs de sync) |

Aucune de ces valeurs ne doit être commitée : `.env` est gitignoré.

### 2. Lancement

```sh
docker compose up -d --build
```

Le conteneur `api` exécute `bun apps/api/src/start.ts`, qui applique les migrations,
importe le catalogue puis démarre le serveur. Le volume `media_data` est monté sur
`/data/media` ; le supprimer force une nouvelle copie des médias au prochain démarrage.

### 3. HTTPS

L'API écoute en HTTP sur le réseau Docker. Terminer TLS sur un reverse proxy
(Caddy, nginx, Traefik) et proxifier `https://vidar.sleipnir.ovh/api/*` vers
`http://api:3000/api/*`. Exemple Caddy :

```caddyfile
vidar.sleipnir.ovh {
	encode zstd gzip
	reverse_proxy api:3000
}
```

Le client mobile pointe sur `https://vidar.sleipnir.ovh/api/v1` via `EXPO_PUBLIC_API_URL`.
Les cookies d'authentification sont `Secure` en production : HTTPS est obligatoire.

### 4. Sauvegardes

- MongoDB : `mongodump` régulier de la base `vidar`.
- Médias : le volume peut être reconstruit depuis le dataset ; sauvegarder `MEDIA_DIR`
  uniquement si le dataset n'est plus disponible.
- Export utilisateur : `GET /api/v1/export` renvoie un JSON complet (hors catalogue).

## Tests

```sh
bun run test        # mongodb-memory-server, aucun service externe requis
bun run typecheck
bun run lint
```
