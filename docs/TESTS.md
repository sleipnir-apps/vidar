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

Résultats au 2026-12-11 :

- `bun run lint` : 0 erreur, 0 avertissement (contrats, API, MCP, mobile).
- `bun run typecheck` : 0 erreur (contrats, API, MCP, mobile).
- `bun run test` : 26 tests contrats + 116 tests API + 158 tests mobile + 13 tests
  MCP, 0 échec.

Les tests mobiles utilisent `bun:sqlite` en mémoire derrière la même interface que
`expo-sqlite`, donc migrations, repositories et logique de séance sont exercés sans
appareil. Les rendus de composants utilisent React Native Testing Library avec un mock
`react-native` complet partagé, enregistré une seule fois via
`apps/mobile/bunfig.toml` (`src/test/react-native-preload.ts`) pour éviter que les
mocks partiels ne fuient entre fichiers.

| Fichier | Ce qui est couvert |
|---|---|
| `src/domain/session-plan.test.ts` | plan aplati simple/superset/circuit (ordre, tours, repos de série/round, dernier pas sans repos), `buildPlanFor` (plan complet sans exclusion, exercices passés masqués et étapes renumérotées), `skipExercise` (exercice du bloc ignoré, superset entier et exclusions conservées, bloc inconnu sans effet), validation (id stable, chrono, notation en attente), notation (ressenti/RPE, note, étape suivante ouverte), navigation sans effet, repos sauté, fin terminée/en avance, ajout/suppression de série, conversion de bloc à la suppression d'exercice, ajout d'exercice, réordonnancement, variante de repli, reconstruction du plan qui conserve les pas validés, réconciliation du curseur et de la notation en attente |
| `src/domain/session-records.test.ts` | volume poids × reps (segments, séries de travail seulement), Epley borné à 1–12 reps, records globaux et par variante (poids, reps, 1RM, volume de séance, reps à poids donné, durée, distance), `bestWorkSet`, détection de nouveaux records, préremplissage (même position → dernière série de travail → cible du modèle, variante de repli), « Dernière fois », totaux de séance, comparaison avec la séance précédente sur les exercices communs |
| `src/domain/template-diff.test.ts` | même liste sans changement, poids/cibles/séries ignorés, exercices ajoutés et retirés, réordonnancement, doublon compté comme un ajout, aplatissement d'un bloc superset |
| `src/data/session.repository.test.ts` | instantané figé, starter de boucle, refus modèle absent/vide, calendrier, tombstone, validation/notation/correction persistées et relues, refus de finir sans série validée, avancement de boucle seulement si la séance est comptée, édition de plan qui conserve les pas validés, refus de supprimer la dernière série validée, exercice passé masqué sans toucher à l'instantané, éditions permanentes répercutées sur le modèle |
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
| `src/components/session/__tests__/session-values.test.ts` | champs attendus pour les 5 `trackingType`, poids toujours présent pour `weight_reps` et `bodyweight_reps` (charge signée optionnelle), valeurs formatées (`42,5`, `2:05`, `1 500`, `—`) |
| `src/components/session/__tests__/numeric-stepper.test.tsx` | valeur, libellé, unité, tiret quand vide, ±, bornes et valeurs négatives, valeur pleine largeur et police adaptative (snapshot) |
| `src/components/session/__tests__/segment-editor.test.tsx` | rendu des 5 `trackingType` (poids/reps, poids du corps, reps seules, durée, distance) et en-têtes de segment uniquement au-delà d'un segment |
| `src/components/session/__tests__/theme-contrast.test.ts` | contraste WCAG ≥ 4,5:1 des textes sur fond et surface, en clair et en sombre |
| `src/components/session/__tests__/session-pills.test.ts` | numérotation globale par exercice (1, 2, 3… et non 1, 2, 3, 1, 2, 3), sélection, échauffement, état validé |
| `src/components/session/__tests__/live-session-view.test.tsx` | en-tête et méta compacte, barre de progression, pastilles numérotées, ouverture/fermeture de la fiche exercice sans mutation, sans changement de `currentStepIndex`, `restEndsAt` ni `pendingRating` |

Côté contrats, `src/schemas/domain.test.ts` couvre les formes des modèles, des boucles
et des séances, y compris les champs live (`restEndsAt`, `restStepIndex`,
`pendingRating`, `pausedMs`) et l'exigence d'au moins un segment par série.

Côté API, `sync.test.ts` couvre push/pull, les conflits LWW, l'idempotence et
l'isolation entre utilisateurs ; aucun endpoint n'a été ajouté.

| Fichier | Ce qui est couvert |
|---|---|
| `src/modules/workout-templates/workout-template.test.ts` | création de l'agrégat complet (UUID serveur, cibles `target`), une création valide par `trackingType`, superset et circuit, nom vide, aucun bloc, bloc `single` à 2 exercices, superset à 1, circuit à 2, exercice inconnu, variante inconnue, champ cible incohérent, série de travail sans cible positive, idempotence `clientRequestId` (même id, un seul document), présence dans `GET /sync/pull` et lecture par le propriétaire, 404 pour un autre utilisateur, 401 sans jeton |
| `src/modules/auth/api-token.test.ts` | création (secret `vidar_` renvoyé une fois, hash SHA-256 seul stocké, aucun secret dans la liste), refus de payloads invalides et d'une expiration passée, accès lecture/création avec les bonnes portées, mise à jour de `lastUsedAt`, 403 mauvaise portée, 401 jeton révoqué/expiré, interdiction de créer un jeton, d'appeler `/admin/*` ou `/sync/push`, révocation d'un jeton d'autrui en 404 |
| `apps/mcp/src/mcp.test.ts` (workspace MCP) | chaque outil contre un backend de test (filtres transmis, réponses compactes), relais d'un 422 backend tel quel, validation locale avant appel, refus du transport HTTP sans jeton, `initialize` autorisé, comparaison de jeton en temps constant, enregistrement des 7 outils via transport en mémoire |

## 2. Scénario manuel (13 étapes)

> Le parcours ci-dessous a été rejoué sur l'émulateur Android après les corrections du
> 2026-12-11 ; le détail vérifié et les captures sont en § 4 et § 5. Les notifications
> en arrière-plan, iOS et l'optimisation batterie restent à vérifier sur un appareil
> réel. Le lint, le typecheck et les tests automatisés ci-dessus sont vérifiés.

Pré-requis : API lancée (`bun run dev:api`), MongoDB disponible, un compte enregistré,
un modèle avec au moins trois séries et un deuxième exercice, une boucle active.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 bun run start   # puis « a » pour Android
```

1. **Démarrer et reprendre.** Accueil → « Lancer ». Vérifier l'en-tête (exercice,
   « Exercice 1/N », « Série 1/3 », barre de progression), la navigation
   « Exercice précédent / suivant », le bouton Options et le retour. Quitter l'écran,
   revenir : la bannière « Depuis … » propose « Reprendre » et « Abandonner ». La
   reprendre retrouve la même série.
2. **Valider une série.** Saisir poids/reps avec −/+, puis au clavier : la valeur reste
   entière (100, 10,25). Valider : la série passe à l'état validé, le chrono de repos
   démarre (500 ms, chiffres tabulaires), l'icône de notation s'ouvre. Le temps passe
   en rouge à partir de 10 s. Le son et l'haptique se déclenchent à zéro ; « Passer »
   masque le chrono.
3. **Notation.** Modifier les valeurs, choisir un ressenti parmi les 5 emojis (ils
   occupent toute la largeur), déplacer le curseur RPE de 1 à 10 (le libellé à côté
   explique la valeur), ajouter une note, valider. « Faire une série de plus » ajoute
   une série après celle qui vient d'être validée. La série suivante s'affiche,
   préremplie avec la même position de la dernière séance ; sans historique, la ligne
   affiche « Dernière fois · à définir ».
4. **Aperçu et segments.** Basculer l'aperçu au centre entre GIF et description
   (étapes numérotées). Lire l'explication sous « Ajouter un segment » (« Un segment =
   une partie de la série, par exemple un dropset. »). Ajouter un segment (drop set),
   le supprimer par balayage **et** par le bouton corbeille. Changer la variante d'un
   segment. Vérifier la somme des segments dans le récapitulatif.
5. **Superset/circuit.** Sur un bloc à plusieurs exercices, vérifier l'ordre des tours,
   le libellé « Tour x/y », la liste compacte des exercices et l'absence de repos entre
   les exercices d'un même tour.
6. **Options — passer / modifier.** La feuille Options ne propose plus d'édition du
   modèle. « Passer cet exercice » demande confirmation puis masque l'exercice du plan
   courant (la fois suivante, la préremplissage vient de la séance n-2). « Modifier cet
   exercice » ouvre une feuille : ajouter une série, retirer la dernière série non
   validée, changer la variante de repli, retirer l'exercice. Aucune de ces actions ne
   touche le modèle.
7. **Options — écran, fin.** Désactiver « Garder l'écran allumé » puis le réactiver.
   Terminer la séance une fois toutes les séries validées : si les exercices, leur
   nombre ou leur ordre diffèrent du modèle, une feuille « Mettre à jour la séance
   modèle ? » liste les ajouts, retraits et réordonnancements (les poids ne sont pas
   comparés) et propose de mettre à jour ou de terminer sans mise à jour. Sans
   différence, la fin est directe.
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
13. **Connexion au clavier.** Sur mobile, ouvrir Connexion puis toucher un champ :
    l'écran remonte et le bouton « Se connecter » reste visible au-dessus du clavier.
    Faire défiler, fermer le clavier en glissant : le bouton reste atteignable. Même
    vérification sur Inscription.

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

## 4. Correctif étape 5 — mode live (visuel, Android, libellés, fiche exercice)

### 4.1 Cause racine (valeurs invisibles sur Android)

La zone de série plaçait les champs dans une ligne dimensionnée par son contenu
(`flexDirection: "row"` sans base explicite). Sur Yoga/Android, un `flex: 1` à
l'intérieur de cette ligne se résout avec une base nulle : la zone de texte du
`TextInput` s'effondre et la valeur n'est plus peinte. Le web masquait le problème car
le `TextInput` y est dimensionné par son contenu (« shrink-to-fit »).

Correctifs : base explicite et `minWidth` sur les champs, hauteur minimale et padding
du `TextInput`, `fontVariant: ["tabular-nums"]`, `includeFontPadding: false`,
`textAlignVertical: "center"`, et `adjustsFontSizeToFit` sur les libellés longs. Les
valeurs passent à 40 sp, chaque champ est dans une carte avec libellé au-dessus, et
poids + répétitions sont côte à côte lorsque le type le permet. Détails et alternatives
rejetées : `DECISIONS.md` D-085.

### 4.2 Cause du poids manquant

`fieldsFor` n'exposait le champ poids que pour `weight_reps` ; `bodyweight_reps`
n'affichait que les répétitions. Le poids est désormais **toujours** affiché pour
`weight_reps` et `bodyweight_reps`, avec une charge optionnelle et signée (assistance
négative possible). Vide, il affiche « — » et n'est jamais masqué. Les autres types
(`reps`, `duration`, `distance`) n'affichent pas de poids.

`trackingType` testés : `weight_reps` (hack squat à la barre, 40 kg × 10),
`bodyweight_reps` (demi-squat sauté, « — » × 8), `reps` (Pompes test, 12),
`duration` (Gainage test, 1:00), `distance` (Course test, 1 000 m).

### 4.3 Scénario Android exécuté

Appareil : émulateur `emulator-5554` (x86_64, API 34), Expo Go SDK 57, API locale.
Compte de test local. Séance de 5 exercices couvrant les 5 `trackingType`.

| # | Scénario | Résultat |
|---|---|---|
| 1 | Reps/poids visibles pour poids+reps, poids du corps, reps seules, durée, distance | OK — 40/10, « — »/8, 12, 1:00, 1 000 |
| 2 | Écran live sans espace vide ni texte coupé à 200 % de police | OK — aucun chevauchement, bouton non rogné |
| 3 | Ouvrir la fiche depuis le nom et revenir pendant le repos | OK — chrono et notation conservés, aucune mutation ; GIF mis en pause puis repris |
| 4 | Ajouter un exercice avec et sans « Mettre à jour la séance modèle » | OK à l'époque — interrupteur retiré depuis (voir § 5) |
| 5 | Thème clair / sombre | OK — valeurs et libellés lisibles dans les deux thèmes |

Captures (avant → après) :

- ![Avant — valeurs invisibles](live-android-before.png)
- ![Après — valeurs visibles](live-android-after.png)
- ![Police système 200 %](live-android-font-200.png)
- ![Thème sombre](live-android-dark.png)
- ![Interrupteur « Mettre à jour la séance modèle » — retiré depuis](live-android-template-switch.png)

### 4.4 Non vérifié

- iOS (aucun simulateur disponible).
- Appareil physique : installation via APK, notifications de repos en arrière-plan,
  optimisation batterie.
- Fiche exercice sur un exercice sans média en mode hors ligne total (le placeholder
  sobre « Aperçu indisponible » a été vérifié en ligne sur un exercice perso sans GIF).

## 5. Correctif étape 5 bis — corrections d'usage du mode live

### 5.1 Changements

- Valeur de série pleine largeur et police adaptative : 100 kg et 10,25 s'affichent en
  entier ; les boutons −/+ sont plus petits et la carte garde le focus clavier.
- Ressenti : 5 emojis sur toute la largeur ; RPE par curseur 1–10 (`PanResponder`, sans
  dépendance native) avec l'explication à droite.
- Chrono de repos en rouge à partir de 10 s.
- Aperçu central : bascule GIF / description, et explication de « Ajouter un segment ».
- Navigation « Exercice précédent / suivant » en plus des pastilles de série.
- Options : « Passer cet exercice » (confirmation, préremplissage depuis n-2, « à
  définir » sans historique) et « Modifier cet exercice » (séries, variante de repli,
  retrait) remplacent l'édition du modèle ; rien n'est écrit dans le modèle.
- Fin de séance : comparaison de la liste aplatie des exercices (ajouts, retraits,
  réordonnancement ; poids, cibles et nombre de séries ignorés) et feuille « Mettre à
  jour la séance modèle ? » avec « Terminer sans mettre à jour ».
- Connexion / inscription : l'écran remonte au-dessus du clavier.

### 5.2 Scénario Android exécuté (2026-12-11)

| # | Scénario | Résultat |
|---|---|---|
| 1 | Poids 40/100 et 10,25, boutons −/+ réduits | OK — valeur complète, boutons accessibles |
| 2 | Chrono de repos | OK — 0:05 affiché en rouge, barre et « Passer » visibles |
| 3 | Ressenti, RPE, note, OK, « Faire une série de plus » | OK — emojis pleine largeur, curseur 1–10, pied de page au-dessus de la barre système |
| 4 | Aperçu GIF / description et aide de segment | OK — bascule conservée pendant la séance, GIF chargé |
| 5 | Navigation précédent / suivant entre exercices | OK — exercice 3/3 puis précédent, état des séries conservé |
| 6 | Passer / modifier un exercice | OK — confirmation, exercice masqué, plan renuméroté, instantané intact |
| 7 | Fin de séance avec différence de liste | OK — « Retiré : Pompes test », « Les poids et les cibles ne sont pas comparés. », fin sans mise à jour laisse le modèle intact |
| 8 | Fin de séance sans différence | OK — récapitulatif direct, aucune feuille de mise à jour |
| 9 | Connexion au clavier | OK — bouton « Se connecter » visible au-dessus du clavier |

Captures :

- ![Chrono rouge et notation](live-android-rest-red.png)
- ![Feuille de mise à jour du modèle](live-android-template-update.png)

### 5.3 Non vérifié

- iOS et appareil physique.
- Inscription au clavier (même composant que la connexion, vérifiée sur Connexion).
- Thème sombre et police système 200 % après ces changements.

## 6. Étape 6 — création REST, jetons d'API et serveur MCP

### 6.1 Preuves automatisées

```sh
bun run lint
bun run typecheck
bun run test
```

Couverture ajoutée (détail dans le tableau de la section 1) : création REST par
`trackingType`, rejets 422 avec chemin, idempotence, visibilité dans `/sync/pull`,
jetons (création, portées, révocation, expiration, routes interdites), et les 7 outils
MCP contre un backend de test avec relais d'erreur 422.

### 6.2 Scénario manuel (à exécuter sur appareil)

Prérequis : API locale ou staging, application connectée avec un compte, MCP configuré
comme dans `docs/MCP.md`.

| # | Étape | Attendu |
|---|---|---|
| 1 | `POST /auth/api-tokens` avec le JWT et les portées `workouts:read`, `workouts:create`, `exercises:read` | 201, `secret` `vidar_...` affiché une seule fois ; la réponse ne contient ni `hash` ni secret dans `token` |
| 2 | `GET /auth/api-tokens` avec le JWT | Le jeton apparaît, `lastUsedAt` null, aucun secret |
| 3 | Démarrer `bun run --cwd apps/mcp start`, appeler `/mcp` sans `Authorization` | 401 |
| 4 | Appeler `search_exercises` avec `{"query":"développé couché"}` | Exercices du catalogue avec `id` et `trackingType` |
| 5 | Appeler `get_exercise` sur un résultat | Fiche complète, consignes et `trackingType` |
| 6 | Appeler `create_workout_template` avec un exercice `weight_reps`, `targetReps` et `targetWeightKg` | Séance créée, UUID renvoyés, `created: true` |
| 7 | Rejouer le même appel avec le même `clientRequestId` | Même `id` de séance, aucun doublon |
| 8 | Envoyer un `trackingType` incohérent (par exemple `targetWeightKg` sur un exercice `duration`) | 422 relayé par l'outil, `details[].path` = `blocks[0].items[0].sets[0].targetWeightKg` |
| 9 | Dans l'application, déclencher une synchronisation (ou rouvrir l'onglet Séances) | La séance apparaît sans avoir été créée dans l'app |
| 10 | Ouvrir la séance dans l'éditeur | Blocs, séries et cibles corrects ; une modification dans l'éditeur est possible et se synchronise normalement |
| 11 | `GET /loops` avec le jeton, puis `get_active_loop` | Liste des boucles ; la boucle active est renvoyée, ou `{ "activeLoop": null }` |
| 12 | Appeler `create_workout_template` avec un jeton sans `workouts:create` | 403 avec la portée manquante |
| 13 | Révoquer le jeton puis rappeler un outil | 401 |
| 14 | Tenter `POST /auth/api-tokens` avec le jeton d'API | 401 : un jeton ne peut pas en créer un autre |

### 6.3 Non vérifié

- Scénario 6.2 sur émulateur/appareil : l'étape valide les contrats, l'API et les
  outils MCP en tests automatisés, mais la synchronisation visuelle dans
  l'application n'a pas été rejouée sur appareil dans cette passe.
- Client MCP tiers réel (Claude Desktop, tunnel cloudflared) : configuration
  documentée et transport exercé via `initialize` en test, pas de session cliente
  externe.
- iOS et appareil physique.
