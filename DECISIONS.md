# Journal des décisions

Chaque décision prise par défaut sur un point ambigu y est consignée avec sa
motivation. Une décision peut être révisée : on ajoute alors une nouvelle entrée qui
remplace explicitement l'ancienne.

---

## D-001 — Dataset versionné sous `apps/api/dataset/`
**Date** : 2026-12-06
**Décision** : les images (12 Mo), les GIFs (126 Mo) et le JSON du catalogue sont
déplacés de `exercices-dataset/` vers `apps/api/dataset/` et versionnés dans Git.
**Pourquoi** : l'API sert les médias et importe le catalogue ; l'image Docker de l'API
copie `apps/api`, donc le déploiement reste autonome, sans étape manuelle ni CDN
externe. Les fichiers sont petits individuellement (max ~230 Ko) et le total reste
raisonnable pour un dépôt privé.
**Alternatives écartées** : hébergement externe/CDN (dépendance et attribution
incertaines), volume serveur manuel (déploiement fragile).

## D-002 — `expo-sqlite` brut, sans ORM
**Date** : 2026-12-06
**Décision** : base locale via `expo-sqlite`, SQL écrit à la main, migrations par
`PRAGMA user_version`, repositories typés.
**Pourquoi** : le schéma et les requêtes de synchronisation sont spécifiques ; un ORM
ajouterait une couche d'abstraction et des dépendances sans bénéfice décisif. Le SQL
reste proche de la source de vérité et testable.
**Alternatives écartées** : Drizzle, Kysely, WatermelonDB.

## D-003 — JSON pour les blocs de modèle et le snapshot de séance
**Date** : 2026-12-06
**Décision** : les blocs d'un modèle et le contenu complet d'une séance sont stockés
en JSON dans une colonne, accompagnés de colonnes indexées pour les métadonnées
(nom, statut, dates, identifiants de modèle/boucle). Les recherches dans le JSON
(préremplissage, exercices d'une séance) utilisent les fonctions JSON1 de SQLite.
**Pourquoi** : la séance est l'unité de conflit LWW ; un document unique rend la
synchronisation idempotente et le snapshot naturellement figé. Les colonnes de
métadonnées couvrent les listes et le calendrier sans lire le JSON.
**Alternatives écartées** : tables normalisées par bloc/série (multiplication des
entités de sync, conflits fins et coûteux).

## D-004 — File de synchronisation = état `sync_state` par ligne
**Date** : 2026-12-06
**Décision** : la file d'opérations rejouable est matérialisée par un statut
(`pending` / `synced` / `error`) sur chaque entité, et non par un journal d'opérations
distinct. Le push envoie toutes les entités `pending` ; le serveur applique un upsert
idempotent.
**Pourquoi** : rejouer un lot est sans effet de bord par construction (LWW + upsert),
et il n'y a pas de risque de désynchronisation entre un journal et l'état réel. Une
entité modifiée plusieurs fois hors ligne n'est envoyée qu'une fois, dans son dernier
état.
**Alternatives écartées** : table d'opérations avec rejeu séquentiel (complexité et
doublons sans gain).

## D-005 — Curseur de pull basé sur `serverUpdatedAt` + `id`
**Date** : 2026-12-06
**Décision** : le serveur horodate chaque écriture (`serverUpdatedAt`, horloge
serveur) ; le curseur est le couple `(serverUpdatedAt, id)` encodé en base64.
**Pourquoi** : l'`updatedAt` client peut être dans le futur, dans le passé ou identique
entre deux entités ; il ne peut pas servir de curseur fiable. Le couple
horodatage + identifiant assure un ordre total et stable sans compteur global.
**Alternatives écartées** : compteur séquentiel par utilisateur (écriture
supplémentaire, contention), curseur uniquement temporel (pertes/duplications à la
milliseconde).

## D-006 — Dernière écriture gagne sur `updatedAt` client, par entité
**Date** : 2026-12-06
**Décision** : en cas de conflit, l'entité dont l'`updatedAt` client est le plus grand
l'emporte. La réponse de push renvoie la version serveur retenue ; le client l'applique
si elle est plus récente.
**Pourquoi** : règle explicitement demandée par le cahier des charges. Le risque
d'horloge décalée entre appareils est accepté pour un usage personnel.
**Alternatives écartées** : fusion champ par champ, horloge serveur comme arbitre.

## D-007 — Surcharge du type de suivi par utilisateur
**Date** : 2026-12-06
**Décision** : le `tracking_type` du catalogue est calculé à l'import ; l'utilisateur
peut le modifier via une entité `exercise_overrides` (userId + exercice + type). Le
document catalogue reste en lecture seule côté client.
**Pourquoi** : le cahier des charges indique un type « calculé à l'import, modifiable »
alors que le catalogue est en lecture seule. La surcharge par utilisateur concilie les
deux sans permettre à un utilisateur de modifier le catalogue partagé.
**Alternatives écartées** : édition globale du catalogue (réservée à l'admin, écrase
les choix des autres), champ modifiable directement sur l'exercice (viole la lecture
seule).

## D-008 — Médias servis par l'API, cache disque côté client
**Date** : 2026-12-06
**Décision** : les images et GIFs sont servis par `GET /media/...` depuis le conteneur
API, avec cache HTTP long. Le client utilise `expo-image` (`cachePolicy="disk"`).
**Pourquoi** : un seul déploiement à gérer, pas de duplication des médias dans le
bundle mobile, et les médias déjà consultés restent disponibles hors ligne.
**Limite acceptée** : un média jamais consulté n'est pas disponible hors ligne.

## D-009 — SQLite web en alpha, natif prioritaire
**Date** : 2026-12-06
**Décision** : `expo-sqlite` est utilisé sur toutes les plateformes. Le déploiement web
ajoute les en-têtes `Cross-Origin-Opener-Policy` et `Cross-Origin-Embedder-Policy`
requis par SQLite web.
**Pourquoi** : une seule couche de données et un vrai offline sur le web. Le support
web d'`expo-sqlite` est documenté comme alpha ; Android et iOS restent la cible
principale et le web est vérifié en fin de projet.
**Alternatives écartées** : adaptateur IndexedDB spécifique au web (double
implémentation et double couverture de tests).

## D-010 — Ouverture de l'app tolérante au réseau absent
**Date** : 2026-12-06
**Décision** : si `/auth/me` échoue mais qu'un profil est en cache et que les jetons
existent, l'app s'ouvre en mode hors ligne. L'écran bloquant « backend indisponible »
est supprimé ; l'état réseau est signalé par un indicateur discret.
**Pourquoi** : un écran d'erreur au démarrage contredirait l'exigence de fonctionnement
100 % hors ligne. Les jetons expirés n'empêchent pas l'usage local ; la sync reprendra
après reconnexion et rafraîchissement.

## D-011 — Modèle de suivi et champs optionnels
**Date** : 2026-12-06
**Décision** :
- Types de suivi : `weight_reps`, `bodyweight_reps`, `reps`, `duration`, `distance`.
- Une série réalisée contient un ou plusieurs segments
  `{ variantId?, reps?, weightKg?, durationSec?, distanceM? }`.
- `feeling` (1–5) et `rpe` (1–10) sont portés par la série et non par la séance : cela
  permet le préremplissage « ressenti / difficulté / variante précédents » au niveau
  de l'exercice.
- La charge est signée en kg pour `bodyweight_reps` (lest positif, assistance négative).
**Pourquoi** : cohérence avec la boucle de préremplissage et simplicité du modèle LWW.

## D-012 — Statuts et règles de boucle
**Date** : 2026-12-06
**Décision** :
- Statuts de séance : `in_progress`, `completed`, `ended_early`.
- Une séance hors boucle n'avance le curseur que si son modèle est identique à la
  prochaine séance de la boucle active.
- « Passer cette séance » avance le curseur et ne crée aucune ligne dans `sessions`.
- « Terminée en avance » demande à la fin « compter / ne pas compter » ; compter avance
  le curseur, et le booléen `counted_in_routine` est persisté.
**Pourquoi** : application directe du cahier des charges, sans entité artificielle
pour les séances passées.

## D-013 — Une seule boucle active : invariant client
**Date** : 2026-12-06
**Décision** : l'unicité de la boucle active est garantie par le client (activation
d'une boucle ⇒ archivage des autres dans la même transaction SQLite). Le serveur ne
l'impose pas.
**Pourquoi** : la synchronisation est de l'état par entité, pas une transaction
multi-entités ; imposer l'invariant côté serveur sur un push partiel créerait des
conflits artificiels. Un usage personnel sur un appareil à la fois rend le risque
acceptable.

## D-014 — Pas de bibliothèque réseau dédiée en v1
**Date** : 2026-12-06
**Décision** : la reconnexion est déduite des échecs de push et des passages au premier
plan ; pas d'ajout de NetInfo/Expo Network.
**Pourquoi** : le moteur de sync est déjà piloté par des déclencheurs et un backoff.
Une dépendance supplémentaire n'apporte pas de bénéfice mesurable pour un usage
personnel.
**Alternative** : ajouter `expo-network` plus tard si l'expérience le justifie.

## D-015 — Chrono de repos par horodatage, sans notification système
**Date** : 2026-12-06
**Décision** : la fin du repos est stockée comme timestamp (`restEndsAt`) dans la
séance en cours ; l'UI calcule le restant à chaque rendu. Aucune notification locale en
v1.
**Pourquoi** : exigence explicite de ne jamais stocker un compteur, et survit aux mises
en arrière-plan/reprises. Les notifications sortent du périmètre de la v1.

## D-016 — Identifiants
**Date** : 2026-12-06
**Décision** : UUID v4 générés côté client pour toutes les entités utilisateur ; le
`_id` Mongo reprend cet UUID. Les exercices du catalogue gardent leur identifiant
`"0001"` à 4 chiffres.
**Pourquoi** : création hors ligne sans coordination serveur, idempotence du push,
aucune collision possible entre les deux espaces d'identifiants.

## D-017 — Code en anglais, interface en français
**Date** : 2026-12-06
**Décision** : identifiants, fichiers et tests en anglais (conventions du dépôt) ;
tous les textes affichés proviennent de `apps/mobile/src/labels/fr.ts`.
**Pourquoi** : cohérence avec le code existant et interdiction d'un système i18n.

## D-018 — Suppression de la démo `items` du template
**Date** : 2026-12-06
**Décision** : le module `items` (API, contrats, écrans, hooks, tests) est retiré à
l'étape 1, une fois le socle UI posé. `auth`, `admin`, `health`, les plugins et les
migrations du template sont conservés.
**Pourquoi** : code de démonstration hors domaine ; le laisser exposerait un endpoint
public inutile et brouillerait les conventions. Le module reste consultable dans
l'historique Git.
