# Tests — socle mobile (étape 3)

Ce document liste les preuves automatisées et le scénario manuel du socle mobile :
SQLite local, authentification, synchronisation, thème, navigation et onglet
Exercices.

## 1. Tests automatisés

```sh
bun run lint
bun run typecheck
bun run test
```

Résultats au 2026-12-06 :

- `bun run lint` : 0 erreur, 0 avertissement (contrats, API, mobile).
- `bun run typecheck` : 0 erreur (contrats, API, mobile).
- `bun run test` : 94 tests API + 19 tests mobile, 0 échec.

Tests mobiles (adaptateur `bun:sqlite` en mémoire, même interface que
`expo-sqlite`) :

| Fichier | Ce qui est couvert |
|---|---|
| `src/db/migrations.test.ts` | base vide → dernière version, tables/index créés, `schema_version` + `PRAGMA user_version`, rejeu sans effet |
| `src/data/exercise.repository.test.ts` | normalisation accents/casse, recherche locale, filtres combinés (AND), muscle cible ou secondaire, pagination |
| `src/sync/sync-queue.test.ts` | ordre de prise des opérations, fusion create/update, delete prioritaire, backoff exponentiel plafonné à 1 h |
| `src/sync/sync-engine.test.ts` | un lot rejoué conserve le même `operationId` et ne crée pas de doublon |
| `src/sync/sync-apply.test.ts` | pull paginé, curseur final, page invalide → curseur non avancé et page annulée, LWW |
| `src/data/media-cache.repository.test.ts` | total du cache, éviction LRU des non-épinglés, épinglage/désépinglage |

## 2. Scénario manuel (Android)

> Non exécuté dans cet environnement : aucun émulateur/appareil Android n'est attaché
> à la session. Les commandes ci-dessous sont le protocole à rejouer avant validation
> finale ; les résultats automatisés ci-dessus sont, eux, vérifiés.

Pré-requis : API lancée (`bun run dev:api`), MongoDB disponible, catalogue importé.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 bun run start   # puis « a » pour Android
```

### 2.1 Premier lancement connecté

1. Se connecter avec un compte valide.
2. Onglet Exercices : la progression « n / 1 324 » s'affiche, puis la liste.
3. Ouvrir un exercice : le GIF se télécharge, les instructions numérotées et les
   métadonnées sont présentes.
4. Mettre 3 exercices en favori, créer un exercice perso, ajouter une variante.
5. Vérifier que l'indicateur passe de « En attente (n) » à « Synchronisé ».

### 2.2 Mode avion et redémarrage complet

1. Activer le mode avion, tuer l'application, la relancer.
2. Vérifier : l'app s'ouvre sans écran bloquant ; catalogue, recherche (sans
   accents), filtres, favoris, détails et médias déjà vus restent utilisables.
3. Créer un exercice perso et un favori hors ligne.
4. Vérifier l'indicateur « En attente (n) » puis « Hors ligne ».
5. Revenir en ligne : la file se vide, l'indicateur affiche « Synchronisé ».
6. Contrôler l'absence de doublons via `GET /exercises?source=custom` et `GET /export`.

### 2.3 Second appareil

1. Se connecter avec le même compte sur une base locale vierge.
2. Vérifier que l'exercice perso, ses variantes et les favoris sont restaurés.

### 2.4 Expiration du jeton

1. En ligne, attendre l'expiration de l'access token (5 min) puis effectuer une action :
   le refresh est transparent, aucun logout.
2. En mode avion avec un access token expiré : l'app reste utilisable, aucun logout.
3. Avec un refresh token révoqué : retour à l'écran de connexion.

### 2.5 Cache média

1. Remplir le cache au-delà de 150 Mo (ou abaisser temporairement le budget).
2. Vérifier que les médias épinglés (favoris, exercices de modèles) restent présents
   et que les plus anciens non épinglés sont supprimés.

## 3. Limites connues

- La resynchronisation du catalogue reparcourt toutes les pages (pas de delta serveur).
- Le serveur n'a pas été modifié pour cette étape : le contrat `/sync/push` couvrait
  déjà exercices persos, favoris et variantes.
- Les écrans séance/boucle/calendrier/historique restent des placeholders, conformément
  au périmètre de l'étape.
