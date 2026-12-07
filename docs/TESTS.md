# Tests — séances, boucles et accueil (étape 4)

Ce document couvre les preuves automatisées et le scénario manuel de l'étape
« séances modèles, boucles, accueil et calendrier ». Aucun écran de mode live, de
chrono, de notation ou d'historique détaillé n'est inclus dans cette étape.

## 1. Tests automatisés

```sh
bun run lint
bun run typecheck
bun run test
```

Résultats au 2026-12-07 :

- `bun run lint` : 0 erreur, 0 avertissement (contrats, API, mobile).
- `bun run typecheck` : 0 erreur (contrats, API, mobile).
- `bun run test` : 21 tests contrats + 97 tests API + 81 tests mobile, 0 échec.

Les tests mobiles utilisent `bun:sqlite` en mémoire derrière la même interface que
`expo-sqlite`, donc migrations et repositories sont exercés sans appareil.

| Fichier | Ce qui est couvert |
|---|---|
| `src/db/migrations.test.ts` | base vide → dernière version, tables `workout_blocks`/`workout_items`/`workout_sets`/`routine_entries`, colonnes de curseur et de boucle, rejeu sans effet |
| `src/domain/loop-rules.test.ts` | `nextEntry`, `advance` (tour suivant, bouclage cyclique, fin d'une boucle finie, boucle inactive), `shouldAdvanceOnCompletion` (séance comptée, annulée, autre boucle, séance libre), `resolveCursorAfterEdit` (réordonnancement, suppression, liste vide) |
| `src/domain/template.test.ts` | séries par défaut, duplication profonde sans référence partagée, comptage, estimation de durée, validation (nom, blocs, forme simple/superset/circuit, séries, cibles) |
| `src/data/workout-template.repository.test.ts` | création/lecture ordonnée, mise à jour qui remplace les enfants, suppression refusée tant qu'une boucle référence le modèle, duplication, requête des exercices épinglables |
| `src/data/routine.repository.test.ts` | activation unique (création et activation), statut `active` forcé en archivé sans activation, avancement persistant du curseur/`cycleCount`/statut `completed`, `setCursor` borné, duplication, `templateIds`, réconciliation après pull et opération de sync mise en file |
| `src/data/session.repository.test.ts` | instantané indépendant au démarrage, édition/suppression du modèle sans effet sur la séance, entrée de boucle figée, refus modèle absent/vide, agrégation calendrier locale (séances terminées seulement), tombstone |
| `src/data/sync-roundtrip.test.ts` | modèle + boucle + séance créés hors ligne poussés puis tirés vers un client vierge par `pullAll`, sans opération locale créée |
| `src/data/media-cache.repository.test.ts` | total du cache, éviction LRU, épinglage, `pinnedExerciseIds` |
| `src/data/exercise.repository.test.ts` | normalisation accents/casse, recherche locale, filtres combinés, plusieurs valeurs par facette (OR) et combinaison entre facettes (AND), pagination, comptes adaptatifs (facette courante exclue de son propre comptage, recherche incluse) |
| `src/sync/sync-queue.test.ts` | ordre de prise, fusion create/update, delete prioritaire, backoff |
| `src/sync/sync-engine.test.ts` | rejeu d'un lot avec le même `operationId`, sans doublon |
| `src/sync/sync-apply.test.ts` | pull paginé, curseur final, page invalide annulée, LWW |
| `src/api/client.test.ts` | refresh web : envoi du token `sessionStorage` dans le corps, rotation conservée, repli sur le cookie sans token local, fin de session sur 401 |
| `src/features/media/media-cache.service.web.test.ts` | téléchargement d'une image en 401 → refresh → nouvelle tentative avec le token tourné, mutualisation de deux demandes concurrentes |

Côté contrats, `src/schemas/domain.test.ts` couvre les formes des modèles, des boucles
et des séances (`loopEntryId` exige `loopId`, séance finie avec `endedAt`, etc.).

Côté API, les tests existants de `sync.test.ts` continuent de couvrir push/pull, les
conflits LWW, l'idempotence et l'isolation entre utilisateurs ; aucun endpoint n'a été
ajouté. `auth.test.ts` couvre en plus la livraison web du refresh token (cookie
`HttpOnly` scopé sur `/api/v1/auth`, présent dans le corps uniquement hors production)
et son renouvellement avec rotation, par cookie comme par corps.

## 2. Scénario manuel (10 étapes)

> Non exécuté dans cet environnement : aucun émulateur ou appareil Android n'est
> attaché à la session. Le démarrage Android n'a donc **pas** été vérifié pour cette
> étape ; le protocole ci-dessous est à rejouer avant validation finale. Les tests
> automatisés, le lint et le typecheck ci-dessus sont, eux, vérifiés.

Pré-requis : API lancée (`bun run dev:api`), MongoDB disponible, un compte enregistré.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 bun run start   # puis « a » pour Android
```

1. **Créer une séance hors ligne.** Onglet Entraînement → Séances → « Créer une
   séance ». Nom, note, deux exercices, trois séries de travail par exercice, repos
   libre et variante de repli. Enregistrer. Vérifier la carte : nom, nombre
   d'exercices et durée estimée.
2. **Dupliquer et éditer.** Menu de la carte → Dupliquer. Vérifier le suffixe
   « (copie) ». Modifier la copie (un exercice retiré) : l'original ne change pas.
3. **Créer une boucle.** Onglet Boucles → « Créer une boucle ». Ajouter les deux
   séances, changer le point de départ, activer. Vérifier : une seule boucle active,
   la boucle est en tête de liste, la carte affiche « Prochaine : … ».
4. **Éditer la boucle active.** Retirer l'entrée courante, réordonner. Vérifier que le
   curseur reste sur la même entrée si elle existe, sinon sur l'index suivant.
5. **Prochaine séance.** Accueil : la carte affiche le modèle, le nom de la boucle, la
   position et le nombre d'exercices. « Lancer » ouvre « Séance en cours : mode live à
   l'étape 5 ». « Annuler la séance » la supprime.
6. **Passer une séance.** Accueil → « Passer », confirmer. La prochaine séance change.
   Sur une boucle cyclique, la dernière entrée reboucle sur la première.
7. **Calendrier.** `bun run seed:dev` (ou `bun run seed:dev <email>`), puis
   synchroniser. Les jours des séances terminées portent un point ; une séance en
   cours n'en porte pas. Toucher un jour ouvre la feuille, puis le détail provisoire
   « Bientôt ».
8. **Second appareil.** Se connecter avec le même compte sur une base locale vierge :
   modèles, boucles (curseur, statut), séances et historique sont restaurés ; une seule
   boucle reste active.
9. **Suppression protégée.** Supprimer un modèle utilisé par une boucle : refus avec le
   nom de la boucle. Retirer le modèle de la boucle, puis supprimer : la suppression
   passe.
10. **Historique figé.** Démarrer une séance depuis un modèle, puis modifier et
    supprimer ce modèle. Rouvrir la séance : le snapshot (nom, exercices, séries) est
    inchangé. Tuer l'app, la relancer hors ligne : le modèle supprimé reste absent, la
    séance et son snapshot restent présents.

## 3. Limites connues

- Le mode live, le chrono de repos, la notation et le détail d'historique sont hors
  périmètre (étapes suivantes) ; la fin de séance n'avance pas encore le curseur.
- L'éditeur ne crée que des blocs simples ; superset et circuit sont modélisés et
  validés, mais les conversions sont désactivées avec « Bientôt ».
- La suppression d'un modèle référencé par une boucle est refusée plutôt que compensée.
- Le seed `seed:dev` écrit dans MongoDB pour le compte le plus ancien (ou l'email
  fourni) et refuse `NODE_ENV=production` ; les séances portent `[SEED-DEV]`.
- Sur le web, l'OPFS n'autorise qu'un seul onglet à ouvrir la base à la fois. Un second
  onglet affiche l'écran « Base locale indisponible » ; fermer l'autre onglet puis
  réessayer suffit.
- En développement uniquement, le refresh web utilise aussi le corps de la réponse et
  `sessionStorage`, car une page `localhost` et une API sur IP LAN sont cross-site et
  le cookie `SameSite=Lax` n'y est jamais envoyé. La production reste cookie-only.
