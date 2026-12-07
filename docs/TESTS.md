# Tests — mode live, récapitulatif et historique (étape 5)

Ce document couvre les preuves automatisées et le scénario manuel de l'étape
« déroulé de séance, récapitulatif et historique ». Il remplace le document de
l'étape 4 pour les parcours live ; les tests de modèles, boucles et calendrier
restent valables.

## 1. Tests automatisés

```sh
bun run lint
bun run typecheck
bun run test
```

Résultats au 2026-12-07 :

- `bun run lint` : 0 erreur, 0 avertissement (contrats, API, mobile).
- `bun run typecheck` : 0 erreur (contrats, API, mobile).
- `bun run test` : 21 tests contrats + 97 tests API + 115 tests mobile, 0 échec.

Les tests mobiles utilisent `bun:sqlite` en mémoire derrière la même interface que
`expo-sqlite`, donc migrations, repositories et logique de séance sont exercés sans
appareil.

| Fichier | Ce qui est couvert |
|---|---|
| `src/domain/session-plan.test.ts` | plan aplati simple/superset/circuit (ordre, tours, repos de série/round, dernier pas sans repos), validation (id stable, chrono, notation en attente), notation (ressenti/RPE, note, étape suivante ouverte), navigation sans effet, repos sauté, fin terminée/en avance, ajout/suppression de série, conversion de bloc à la suppression d'exercice, ajout d'exercice, réordonnancement, variante de repli, reconstruction du plan qui conserve les pas validés, réconciliation du curseur et de la notation en attente |
| `src/domain/session-records.test.ts` | volume poids × reps (segments, séries de travail seulement), Epley borné à 1–12 reps, records globaux et par variante (poids, reps, 1RM, volume de séance, reps à poids donné, durée, distance), `bestWorkSet`, détection de nouveaux records, préremplissage (même position → dernière série de travail → cible du modèle, variante de repli), « Dernière fois », totaux de séance, comparaison avec la séance précédente sur les exercices communs |
| `src/data/session.repository.test.ts` | instantané figé, starter de boucle, refus modèle absent/vide, calendrier, tombstone, validation/notation/correction persistées et relues, refus de finir sans série validée, avancement de boucle seulement si la séance est comptée, édition de plan qui conserve les pas validés, refus de supprimer la dernière série validée, éditions permanentes répercutées sur le modèle |
| `src/sync/sync-apply.test.ts` | pull paginé, curseur final, page invalide annulée, LWW, séance terminée jamais ressuscitée par une copie en cours plus récente, séance terminée plus récente appliquée |
| `src/sync/sync-queue.test.ts` | ordre de prise, fusion create/update (agrégat complet), delete prioritaire, backoff |
| `src/sync/sync-engine.test.ts` | rejeu d'un lot avec le même `operationId`, sans doublon |
| `src/data/sync-roundtrip.test.ts` | modèle + boucle + séance créés hors ligne poussés puis tirés vers un client vierge par `pullAll` |
| `src/db/migrations.test.ts` | base vide → dernière version, tables et colonnes, migration 3 (`exercise_set_index`, index d'historique), rejeu sans effet |
| `src/domain/loop-rules.test.ts` | `nextEntry`, `advance`, `shouldAdvanceOnCompletion`, `resolveCursorAfterEdit` |
| `src/domain/template.test.ts` | séries par défaut, duplication profonde, comptage, estimation de durée, validation des blocs |
| `src/data/workout-template.repository.test.ts` | CRUD ordonné, suppression protégée, duplication, exercices épinglables |
| `src/data/routine.repository.test.ts` | activation unique, curseur/statut, duplication, réconciliation après pull |
| `src/data/exercise.repository.test.ts` | normalisation, recherche, filtres, comptes adaptatifs, pagination |
| `src/api/client.test.ts` | refresh web et rotation de token |
| `src/features/media/media-cache.service.web.test.ts` | téléchargement média après refresh |

Côté contrats, `src/schemas/domain.test.ts` couvre les formes des modèles, des boucles
et des séances, y compris les champs live (`restEndsAt`, `restStepIndex`,
`pendingRating`, `pausedMs`) et l'exigence d'au moins un segment par série.

Côté API, `sync.test.ts` couvre push/pull, les conflits LWW, l'idempotence et
l'isolation entre utilisateurs ; aucun endpoint n'a été ajouté.

## 2. Scénario manuel (12 étapes)

> Non exécuté sur appareil dans cet environnement : l'émulateur Android a été lancé
> sans fenêtre et n'a pas pu être validé visuellement. Les notifications en
> arrière-plan, iOS et l'optimisation batterie restent à vérifier sur un appareil
> réel. Le lint, le typecheck et les tests automatisés ci-dessus sont vérifiés.

Pré-requis : API lancée (`bun run dev:api`), MongoDB disponible, un compte enregistré,
un modèle avec au moins trois séries et un deuxième exercice, une boucle active.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 bun run start   # puis « a » pour Android
```

1. **Démarrer et reprendre.** Accueil → « Lancer ». Vérifier l'en-tête (exercice,
   « Exercice 1/N », « Série 1/3 », barre de progression), le bouton Options et le
   retour. Quitter l'écran, revenir : la bannière « Depuis … » propose « Reprendre » et
   « Abandonner ». La reprendre retrouve la même série.
2. **Valider une série.** Saisir poids/reps avec −/+, puis au clavier. Valider : la
   série passe à l'état validé, le chrono de repos démarre (500 ms, chiffres
   tabulaires), l'icône de notation s'ouvre. Le son et l'haptique se déclenchent à
   zéro ; « Passer » masque le chrono.
3. **Notation.** Modifier les valeurs, choisir un ressenti (5 choix) et un RPE 1–10,
   ajouter une note, valider. La série suivante s'affiche, préremplie avec la même
   position de la dernière séance. « Dernière fois » affiche la série de référence.
4. **Segments.** Ajouter un segment (drop set), le supprimer par balayage **et** par
   le bouton corbeille. Changer la variante d'un segment. Vérifier la somme des
   segments dans le récapitulatif.
5. **Superset/circuit.** Sur un bloc à plusieurs exercices, vérifier l'ordre des tours,
   le libellé « Tour x/y », la liste compacte des exercices et l'absence de repos entre
   les exercices d'un même tour.
6. **Options — éditer.** Réordonner les exercices non commencés (flèches), ajouter un
   exercice (fin ou après l'exercice courant, 3 séries, case « définitif »), ajouter ou
   supprimer une série non validée. Vérifier qu'une série validée ne peut pas être
   supprimée. Cocher « définitif » puis rouvrir le modèle : l'édition y figure.
7. **Options — variante, écran, fin.** Changer la variante pour cette série, les
   suivantes, ou la variante de repli du modèle. Désactiver « Garder l'écran allumé »
   puis le réactiver. Terminer la séance une fois toutes les séries validées.
8. **Fin en avance.** Abandonner une série non validée, puis Options → « Terminer ».
   Vérifier « Terminer en avance ? », les deux choix « compter / ne pas compter dans la
   boucle », et que le choix modifie le curseur de la boucle. Une séance sans aucune
   série validée est refusée.
9. **Récapitulatif.** Vérifier nom, date, durée, exercices, séries de travail, volume
   (poids × reps), détail par exercice (segments, variante, ressenti, RPE), badges de
   records et comparaison à la séance précédente (icônes, pas de couleur). Modifier la
   note ; recharger : elle persiste.
10. **Correction et suppression.** « Corriger la séance » → confirmer → modifier une
    série → enregistrer : le volume, les records et la comparaison se recalculent.
    Supprimer la séance : elle disparaît de l'historique et du calendrier.
11. **Historique.** Onglet Historique : groupes par mois, filtres Tout/Terminées/En
    avance, recherche par séance ou exercice, badges « Terminée »/« En avance »/« Non
    comptée ». Faire défiler pour charger plus de résultats. Ouvrir un détail, revenir.
12. **Exercice et hors ligne.** Détail d'un exercice : records globaux et par variante,
    historique des séances, navigation vers une séance. Couper le réseau : valider
    encore une série, terminer, consulter l'historique et les records. Relancer l'app :
    tout est présent. Rétablir le réseau et vérifier la synchronisation sur un second
    appareil.

## 3. Limites connues

- Les notifications de fin de repos ne sont testées que par le code : le comportement
  Android en arrière-plan, le canal à importance haute, iOS et l'optimisation
  batterie restent à valider sur appareil. Sur le web, le module de notifications est
  un no-op et le son dépend du navigateur.
- Le glisser-déposer des exercices n'est pas implémenté : le réordonnancement utilise
  des flèches haut/bas, accessibles et testables, dans la feuille Options.
- Les blocs superset/circuit ne peuvent toujours pas être créés depuis l'éditeur de
  modèle (conversions « Bientôt »), mais le mode live les déroule correctement.
- Le rapprochement avec un appareil qui aurait la même séance en cours se limite à un
  signalement dans la bannière (une séance principale + « Autre séance en cours ») ;
  il n'y a pas de fusion automatique.
- Le chargement de l'historique est incrémental par pages de 100 (maximum 1 000) ;
  au-delà, une recherche ou un filtre reste nécessaire.
- Sur le web, l'OPFS n'autorise qu'un seul onglet à ouvrir la base ; fermer l'autre
  onglet puis réessayer suffit.
