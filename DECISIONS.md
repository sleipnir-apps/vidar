# Journal des décisions

Chaque décision prise par défaut sur un point ambigu y est consignée avec sa
motivation. Une décision peut être révisée : on ajoute alors une nouvelle entrée qui
remplace explicitement l'ancienne.

---

## D-001 — Dataset versionné sous `apps/api/dataset/`
**Date** : 2026-12-06
**Décision** : les images (8,88 Mo), les GIFs (128,74 Mo) et le JSON du catalogue
(2,25 Mo) sont déplacés de `exercices-dataset/` vers `apps/api/dataset/` et versionnés
dans Git.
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
**En clair** : il y a deux façons de concevoir une file de synchronisation.
1. *Journal d'opérations* : chaque action est écrite dans une file (« créer la séance
   X », « modifier la série Y »), puis rejouée dans l'ordre. Si tu modifies la même
   série dix fois hors ligne, la file contient dix opérations ; si une échoue ou est
   rejouée, il faut gérer l'ordre et les doublons, et la file peut diverger des
   données réelles.
2. *État par ligne* (notre choix) : chaque ligne (séance, modèle, exercice…) porte une
   colonne `sync_state` valant `pending`, `synced` ou `error`. Quand le réseau
   revient, on envoie toutes les lignes `pending` dans leur état actuel ; le serveur
   les enregistre par identifiant (UUID), en remplaçant l'ancienne version. Dix
   modifications hors ligne = une seule ligne envoyée, dans son état final.
   Renvoyer deux fois le même lot ne crée aucun doublon : c'est ce qu'on appelle
   « rejouable et idempotent ». Il n'y a pas de file séparée à maintenir : la file,
   c'est l'ensemble des lignes `pending`.
**Alternatives écartées** : table d'opérations avec rejeu séquentiel (complexité et
doublons sans gain).

## D-005 — Curseur de pull basé sur `serverUpdatedAt` + `id`
**Date** : 2026-12-06
**Décision** : le serveur horodate chaque écriture (`serverUpdatedAt`, horloge
serveur) ; le curseur est le couple `(serverUpdatedAt, id)` encodé en base64.
**Pourquoi** : l'`updatedAt` client peut être dans le futur, dans le passé ou identique
entre deux entités ; il ne peut pas servir de curseur fiable. Le couple
horodatage + identifiant assure un ordre total et stable sans compteur global.
**En clair** : au lieu de redemander tout le catalogue et tout l'historique à chaque
synchronisation, le client garde un **signet** (le curseur). Le serveur date chaque
écriture avec sa propre horloge (`serverUpdatedAt`) et le client retient le dernier
signet reçu, par exemple `2026-12-06T10:15:00.123Z|a1b2-uuid`. Au prochain pull, il
demande « tout ce qui est après ce signet ». C'est comme un marque-page dans un livre.
Pourquoi ajouter l'identifiant ? Parce que deux écritures peuvent avoir lieu dans la
même milliseconde : avec le seul horodatage, l'une des deux pourrait être sautée. Le
couple (horodatage, identifiant) donne un ordre strict. Le serveur horodate parce que
l'horloge d'un téléphone peut être fausse ; l'`updatedAt` du client ne sert qu'à
départager les conflits, pas à paginer.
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

## D-007 — Type de suivi du catalogue en lecture seule
**Date** : 2026-12-06 (révisée après retour utilisateur)
**Décision** : le `tracking_type` du catalogue est calculé à l'import et n'est pas
modifiable dans l'application. Aucune table de surcharge par utilisateur n'est créée.
Une correction éventuelle d'une mauvaise détection se fait dans le script d'import,
via une petite table explicite `id → type` (les cas connus), puis un réimport. Les
exercices créés par l'utilisateur, eux, ont un `tracking_type` éditable.
**Pourquoi** : choix de l'utilisateur de ne pas ajouter cette fonctionnalité pour
l'instant. Cela supprime une entité de synchronisation et un écran de réglage. La
correction par réimport reste possible sans redéploiement de l'app.
**Alternatives écartées** : surcharge par utilisateur (`exercise_overrides`),
édition directe du catalogue côté client.

## D-008 — Médias servis par l'API, cache disque explicite côté client
**Date** : 2026-12-06 (révisée à l'étape 1)
**Décision** : les images et GIFs sont servis par `GET /media/...` depuis le conteneur
API, avec cache HTTP long. Le client les télécharge via `expo-file-system` dans son
répertoire de cache et suit chaque fichier dans la table locale `media_cache` (état,
taille, dernier usage, épinglage). `expo-image` sert au rendu des images déjà
téléchargées, pas de cache opaque.
**Pourquoi** : un seul déploiement à gérer, pas de duplication des médias dans le
bundle mobile, et un contrôle explicite de ce qui reste hors ligne et de ce qui est
nettoyé (favoris et exercices utilisés épinglés).
**Limite acceptée** : un média jamais téléchargé n'est pas disponible hors ligne, sauf
s'il est épinglé (téléchargement en amont).

## D-009 — SQLite web en alpha, natif prioritaire
**Date** : 2026-12-06
**Décision** : `expo-sqlite` est utilisé sur toutes les plateformes. Le déploiement web
ajoute les en-têtes `Cross-Origin-Opener-Policy` et `Cross-Origin-Embedder-Policy`
requis par SQLite web.
**Pourquoi** : une seule couche de données et un vrai offline sur le web. Le support
web d'`expo-sqlite` est documenté comme alpha ; Android et iOS restent la cible
principale et le web est vérifié en fin de projet.
**En clair** : le template déploie aussi une version web de l'app. Dans un navigateur,
`expo-sqlite` fait tourner SQLite compilé en WebAssembly et range la base dans le
stockage privé du navigateur (OPFS). Pour des raisons de sécurité, les navigateurs
n'autorisent ce stockage que sur une page servie avec deux en-têtes HTTP particuliers
(`Cross-Origin-Opener-Policy` et `Cross-Origin-Embedder-Policy`). Sans eux, la base
locale ne fonctionne pas sur le web. Il suffit de les ajouter à la configuration nginx
du front. Le mot « alpha » signifie que le support web est jeune et peut avoir des
bugs ; Android et iOS, eux, sont stables. Si tu ne comptes jamais utiliser la version
web, on peut au contraire l'exclure du périmètre et afficher un message « application
mobile uniquement ». Par défaut, je garde le web fonctionnel mais secondaire.
**Alternatives écartées** : adaptateur IndexedDB spécifique au web (double
implémentation et double couverture de tests), abandon du web (à décider si besoin).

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
l'étape 2, une fois le socle UI posé. `auth`, `admin`, `health`, les plugins et les
migrations du template sont conservés.
**Pourquoi** : code de démonstration hors domaine ; le laisser exposerait un endpoint
public inutile et brouillerait les conventions. Le module reste consultable dans
l'historique Git.
**En clair** : le template dont part le projet contient une petite fonctionnalité de
démonstration appelée « Items » (une liste de tâches générique). Elle sert uniquement
à montrer comment brancher une route API, un schéma Zod, un écran et des tests. Elle
n'a rien à voir avec la musculation : elle ajoute un onglet « Items », des routes
`/items` et du code mort une fois le vrai domaine en place. La proposition est de la
retirer au moment où on pose la nouvelle navigation ; tout le reste du template
(authentification, admin, santé, migrations) est conservé, et le code supprimé reste
visible dans l'historique Git. Si tu préfères la garder comme bac à sable, dis-le et
on la laisse.

## D-019 — Navigation : quatre onglets, réglages sur l'Accueil
**Date** : 2026-12-06
**Décision** : onglets `Accueil` / `Entraînement` / `Exercices` / `Historique`.
`Entraînement` affiche un contrôle segmenté `Séances | Boucles` (un seul écran, deux
listes). Les réglages sont un écran de pile accessible par une icône en haut à droite
de l'Accueil. Les écrans de détail et le déroulé de séance sont des routes de pile hors
onglets ; le déroulé de séance s'ouvre en modal plein écran.
**Pourquoi** : respecte la navigation demandée, garde la barre d'onglets à quatre
entrées stables et évite un cinquième onglet « Réglages » peu utilisé.
**Alternatives écartées** : onglet Réglages dédié ; onglets imbriqués
`Séances`/`Boucles` (deux barres d'onglets superposées).

## D-020 — Normalisation du catalogue à l'import, valeurs brutes conservées
**Date** : 2026-12-06
**Décision** : l'import applique la table de normalisation du `PLAN.md` (§7.3) :
minuscules sans accents, espaces compactés, pluriels alignés (`trapèze` → `trapèzes`),
et regroupements éditoriaux explicites (`sangle abdominale` → `abdominaux`, `dos` →
`dorsaux`, `soléaire` → `mollets`, etc.). La valeur d'origine reste dans le JSON
`source`. `name_normalized` sert à la recherche, `base_name_normalized` (sans
parenthèses ni « v. N ») à regrouper les variantes.
**Pourquoi** : les filtres et la recherche doivent être prévisibles malgré les
incohérences du dataset. Conserver la source permet de revenir sur un choix sans
perdre l'information.
**Alternatives écartées** : normalisation à la volée côté client (coût à chaque
requête, résultats différents selon la version de l'app), correction manuelle des 1 324
entrées.

## D-021 — Doublons du dataset : tout conserver, marquer les doublons exacts
**Date** : 2026-12-06
**Décision** : aucun exercice n'est supprimé du catalogue. Les 7 paires de doublons
exacts (même nom, même partie du corps, même matériel, même cible) reçoivent
`duplicate_of` = identifiant canonique (le plus petit) ; l'UI les masque par défaut avec
une option « afficher les doublons ». Les 2 paires d'homonymes à cible différente sont
conservées et affichées avec leur cible en sous-titre. Les 75 groupes de variantes
parentétiques restent des exercices distincts, regroupés visuellement par
`base_name_normalized`.
**Pourquoi** : les identifiants et les médias restent stables (pas de rupture de
référence dans les séances), et l'utilisateur peut choisir la fiche qu'il préfère.
**Alternatives écartées** : suppression des doublons à l'import (perte d'ids et de
médias), fusion automatique des variantes (risque de confondre des exercices
différents).

## D-022 — Favoris d'exercices uniquement en v1
**Date** : 2026-12-06
**Décision** : la table `exercise_favorites` ne couvre que les exercices. Les modèles
et les boucles n'ont pas de favori en v1.
**Pourquoi** : le cahier des charges mentionne les favoris sans préciser les entités ;
les exercices sont le cas d'usage principal (accès rapide et épinglage des médias). Cela
limite les entités de synchronisation et les écrans.
**Alternative** : généraliser plus tard avec une colonne `entity_type` si le besoin
apparaît.

## D-023 — Cache média : épinglage puis éviction LRU
**Date** : 2026-12-06
**Décision** : les médias des exercices favoris et des exercices utilisés (modèles,
boucles, séances, séance en cours) sont épinglés et jamais supprimés. Les autres sont
téléchargés à la demande (images à l'affichage, GIF au tap) et évincés en LRU au-delà
d'un budget de 300 Mo, réglable. Aucun nettoyage pendant une séance en cours.
**Pourquoi** : garantit que la séance et les exercices habituels restent utilisables
hors ligne, tout en bornant l'espace disque sur mobile.
**Alternatives écartées** : tout télécharger (139 Mo imposés à l'installation),
cache opaque d'`expo-image` seul (pas de contrôle de l'épinglage ni du budget).

## D-024 — Migrations et import du catalogue au démarrage de l'API
**Date** : 2026-12-06
**Décision** : le point d'entrée de production exécute, dans l'ordre, les migrations
MongoDB puis l'import idempotent du catalogue, avant de démarrer Fastify. En
développement, le compose continue de lancer le runner ; le même script est utilisé.
**Pourquoi** : l'audit a montré que les conteneurs déployés ne lançaient aucune
migration (seul le compose local le faisait). Sans cela, les collections, validateurs
et index de synchronisation n'existeraient pas en staging/production. L'import compare
un checksum et ne réécrit que ce qui a changé.
**Alternatives écartées** : étape de déploiement séparée (facile à oublier), migration
manuelle (contraire à l'automatisation du template).

## D-025 — `expo-sqlite` plutôt que WatermelonDB
**Date** : 2026-12-06
**Décision** : `expo-sqlite` avec SQL écrit à la main, pas de WatermelonDB.
**Comparaison** :

| Critère | `expo-sqlite` | WatermelonDB |
|---|---|---|
| Intégration Expo | module officiel, config plugin, aucun build custom | nécessite Babel (decorators legacy), JSI, config native ; pas d'Expo Go |
| Web | WASM + OPFS, alpha mais même API | Webpack + LokiJS, hors du flux Metro/Expo standard |
| Modèle de données | SQL relationnel + JSON1, schéma libre | tables typées, relations, observables |
| Sync | à écrire (push/pull, LWW) | protocole intégré (`lastPulledAt`, `changes`, `deleted`, `conflictResolver`) |
| Contraintes Vidar | snapshot figé, segments JSON, curseur `(serverUpdatedAt, id)`, LWW par entité | protocole conçu pour une synchronisation par table ; le snapshot et le curseur personnalisé demandent des contournements |
| Performance | requêtes indexées natives | très bonne, cache mémoire et observables |
| Maintenance | suivi du SDK Expo | version npm 0.28.0, commits espacés (dernier visible août 2025), écosystème plus restreint |
| Complexité | SQL et migrations à écrire | moins de SQL, mais couplage au framework et à son protocole |

**Pourquoi** : le modèle de Vidar (document de séance figé, synchronisation par entité
avec LWW et curseur serveur) ne correspond pas au protocole de WatermelonDB ; on
écrirait de toute façon la sync. `expo-sqlite` est officiel, suit les versions d'Expo,
fonctionne avec Metro sur toutes les plateformes et laisse le schéma entièrement
maîtrisé.
**Alternatives écartées** : WatermelonDB (poids d'intégration et protocole inadapté),
Drizzle/Kysely (couche supplémentaire sans gain pour ce volume).

## D-026 — Pas de recherche plein texte en v1
**Date** : 2026-12-06
**Décision** : la recherche d'exercices utilise `LIKE` sur `name_normalized` et
`base_name_normalized`, avec les filtres indexés. Pas de FTS5.
**Pourquoi** : 1 324 lignes, des requêtes instantanées, et FTS5 ajoute une option de
compilation et une table à maintenir en synchronisation.
**Alternative** : FTS5 plus tard si le catalogue grandit fortement.

## D-027 — Design system monochrome, états par icônes
**Date** : 2026-12-06
**Décision** : tokens clair/sombre en noir et blanc (fond, surface, bordure, texte,
texte secondaire, fond inversé). Aucune couleur d'accent ni de danger : la sélection
utilise un fond contrasté + icône de coche ; les actions destructrices utilisent une
icône de corbeille et une confirmation. Chiffres tabulaires et grande taille pour
poids, répétitions et chrono ; cibles tactiles ≥ 48 dp.
**Pourquoi** : exigence explicite du cahier des charges ; garantit un rendu identique
sur Android et iOS sans dépendre des couleurs système.
**Alternatives écartées** : accent bleu du template, rouge pour les actions
destructrices (introduirait une couleur d'accent).

## D-028 — API métier = synchronisation uniquement
**Date** : 2026-12-06
**Décision** : les entités métier ne reçoivent pas de routes CRUD REST. L'API expose
`POST /sync/push`, `GET /sync/pull`, les routes d'authentification, de santé et de
média. Les services et repositories restent découpés par domaine et testés
directement.
**Pourquoi** : le client écrit toujours dans SQLite d'abord ; un CRUD REST parallèle
créerait deux chemins d'écriture et des risques de divergence. Une seule voie de
synchronisation rend le comportement hors ligne et en ligne identique.
**Alternatives écartées** : CRUD REST par entité (duplication de la logique et de la
validation), GraphQL (dépendance et complexité inutiles).

## D-029 — Volume média seedé depuis l'image
**Date** : 2026-12-06
**Décision** : en production, les médias sont servis depuis un volume monté
(`/data/media`). Au démarrage, si le volume est vide ou si le checksum du dataset
diffère, l'API y copie le contenu embarqué dans l'image. Le dataset reste versionné
dans le dépôt et dans l'image ; le volume permet les mises à jour sans reconstruction.
**Pourquoi** : répond à la demande d'un volume serveur derrière Fastify tout en gardant
un déploiement autonome et reproductible. Le seed est idempotent et peu coûteux
(139 Mo, une fois).
**Alternatives écartées** : volume monté manuellement (dépend d'une opération humaine),
service de stockage externe (dépendance supplémentaire).

## D-030 — Exercices « à vérifier » et corrections ciblées
**Date** : 2026-12-06
**Décision** : les 17 exercices de type `à vérifier` sont importés et affichés avec un
badge discret. La table de corrections de l'import force `duration` pour `3672` et
`3318`, manifestement du cardio. Aucune autre correction de type n'est appliquée sans
vérification manuelle.
**Pourquoi** : ne pas inventer de type pour des entrées ambiguës, tout en corrigeant les
deux cas évidents pour que la séance propose la bonne saisie.
**Alternative** : exclure ces exercices du catalogue (perte de contenu valide).

## D-031 — Intégrité référentielle vérifiée au push, dans l'ordre du lot
**Date** : 2026-12-06
**Décision** : le serveur applique un lot dans l'ordre `exercise` →
`exerciseVariant` → `workoutTemplate` → `routine` → `exerciseFavorite` → `session`, et
vérifie que chaque référence (`exerciseId`, `linkedExerciseId`, `templateIds`) existe
déjà ou est créée dans le même lot. Une référence invalide rejette l'opération
(`rejected`) sans bloquer les autres.
**Pourquoi** : éviter les documents orphelins tout en permettant de créer un exercice
perso et le modèle qui l'utilise hors ligne, puis de les pousser ensemble.
**Alternative** : accepter les références pendantes et réparer plus tard (données
incohérentes, écrans vides difficiles à diagnostiquer).

## D-032 — Journal de sync côté serveur
**Date** : 2026-12-06
**Décision** : chaque opération poussée est tracée dans une collection `sync_log`
(`userId`, `clientId`, entité, id, statut, dates) avec un index TTL de 30 jours. Ce
journal est un outil d'audit et de diagnostic, pas la file d'attente du client : la file
d'attente hors ligne reste locale (SQLite, `sync_state` par ligne).
**Pourquoi** : répond à la demande d'un « journal de sync » sans créer deux sources de
vérité pour les écritures. Le TTL borne le stockage.
**Alternative** : faire du journal serveur la source des pushes (rejoue, doublons,
croissance non bornée).

## D-033 — Une seule collection `exercises`
**Date** : 2026-12-06
**Décision** : exercices du catalogue (`ownerId: null`) et exercices personnels
(`ownerId: <userId>`) vivent dans `exercises`, discriminés par `ownerId`, plutôt que dans
deux collections. Les identifiants du catalogue (`^\d{4}$`) sont réservés et immuables.
**Pourquoi** : recherche, filtres et suggestions proches balaient un seul index ; le
sync ne doit pas fusionner deux sources.
**Alternatives** : `custom_exercises` séparée (jointures applicatives, pagination
double), duplication du catalogue par utilisateur (1 324 documents × N utilisateurs).

## D-034 — Corrections manuelles préservées par `locked`
**Date** : 2026-12-06
**Décision** : l'import lit `catalog.corrections.json` (surcharges ciblées) et ignore
tout document dont le champ `locked` vaut `true`. La comparaison se fait par hash du
contenu normalisé ; relancer l'import ne réécrit que ce qui a changé.
**Pourquoi** : satisfaire l'idempotence sans écraser une correction manuelle faite en
base. Un exercice verrouillé reste servi tel quel jusqu'à déverrouillage explicite.
**Alternative** : écraser systématiquement depuis la source (corrections perdues à chaque
redéploiement).

## D-035 — Médias sous `/api/v1/media`
**Date** : 2026-12-06
**Décision** : le volume média est monté dans le préfixe API (`/api/v1/media/…`), avec
`Cache-Control: public, max-age=31536000, immutable` et `X-Content-Type-Options:
nosniff`. Le chemin d'un média ne change jamais pour un exercice donné.
**Pourquoi** : le client n'a qu'une seule base d'URL (`EXPO_PUBLIC_API_URL`), et le cache
long est sûr puisque les chemins sont immuables. Le reverse proxy TLS n'a qu'un upstream.
**Alternative** : servir les médias à la racine (deux origines/chemins à configurer côté
mobile et proxy).

## D-036 — Égalité d'horodatage traitée comme `stale`
**Date** : 2026-12-06
**Décision** : un push dont `updatedAt` est égal ou antérieur à la version serveur
renvoie `stale` avec l'entité courante, sans réécriture. Un rejeu exact est donc `stale`
mais ne crée ni doublon ni version supplémentaire.
**Pourquoi** : LWW déterministe et idempotent en effet, même si le client rejoue son
propre lot après une réponse perdue.
**Alternative** : réappliquer les égalités (`applied`), ce qui ferait avancer
`serverUpdatedAt` à chaque rejeu et provoquerait du trafic de pull inutile.

## D-037 — URL d'API par défaut pour l'émulateur Android
**Date** : 2026-12-06
**Décision** : `EXPO_PUBLIC_API_URL` vaut par défaut `http://10.0.2.2:3000`, l'alias
de la machine hôte depuis l'émulateur Android. Le fichier `.env` permet de pointer
vers un appareil physique, le staging ou la production.
**Pourquoi** : l'étape cible Android en priorité ; `localhost` désignerait l'émulateur
lui-même et non l'API.
**Alternative** : obliger à renseigner l'URL à chaque lancement (friction inutile).

## D-038 — Resynchronisation du catalogue par re-pagination complète
**Date** : 2026-12-06
**Décision** : au démarrage connecté, si le catalogue n'a pas été synchronisé depuis
24 h, l'app reparcourt `GET /exercises?source=catalog` page par page et fait des
upserts idempotents. La progression (`catalog_page`, `catalog_total`) est persistée
après chaque page ; un téléchargement interrompu reprend à la page suivante.
**Pourquoi** : l'API n'expose pas d'horodatage global du catalogue à comparer, et les
1 324 exercices restent un volume modeste. L'upsert par identifiant rend le rejeu sûr.
**Alternative** : endpoint dédié `catalog/updatedAt` + delta (à ajouter si le catalogue
grossit fortement).

## D-039 — Médias protégés par le jeton d'accès
**Date** : 2026-12-06
**Décision** : les téléchargements `expo-file-system` envoient `Authorization: Bearer`
et `X-Client-Platform: mobile`. En cas de 401, le jeton est rafraîchi une fois puis la
requête est rejouée ; un échec réseau conserve le fichier absent et affiche le
placeholder, sans boucle de retry.
**Pourquoi** : les médias sont servis derrière l'authentification de l'API ; le cache
disque évite de re-télécharger à chaque affichage.
**Alternative** : URLs signées (complexité serveur supplémentaire pour un bénéfice nul
sur un client authentifié).

## D-040 — Budget média par défaut à 150 Mo
**Date** : 2026-12-06
**Décision** : le plafond du cache média est de 150 Mo par utilisateur, réglable via
`user_settings.media_budget_mb`. Au-delà, les fichiers non épinglés sont évincés du
plus ancien au plus récent (`last_used_at`). Les favoris et les exercices présents
dans un modèle sont épinglés.
**Pourquoi** : répond au défaut demandé pour cette étape, tout en laissant la valeur
configurable côté serveur.
**Alternative** : 300/500 Mo (PLAN initial), trop agressif pour un premier socle.

## D-041 — Transactions imbriquées = jointure de transaction
**Date** : 2026-12-06
**Décision** : l'adaptateur `SqlDatabase` compte la profondeur de transaction. Un
repository qui appelle `withTransactionAsync` pendant l'application d'une page de pull
rejoint la transaction ouverte par le moteur, au lieu d'ouvrir un `BEGIN` imbriqué.
**Pourquoi** : SQLite refuse les transactions imbriquées ; l'application des données
et l'avancée du curseur doivent rester atomiques. Une erreur dans une écriture remonte
et fait annuler toute la page, curseur compris.
**Alternative** : dupliquer chaque méthode `applyPull` en version « sans transaction »
(risque d'oubli et de double code).

## D-042 — Réglages médias locaux, réglages de compte synchronisés
**Date** : 2026-12-06
**Décision** : le thème et le budget média passent par `user_settings` et sont donc
synchronisés ; l'option « GIF favoris en Wi-Fi » reste strictement locale.
**Pourquoi** : le thème et le budget sont des préférences de compte utiles sur un
second appareil ; le téléchargement en Wi-Fi dépend du réseau de l'appareil.
**Alternative** : tout synchroniser (option Wi-Fi sans effet sur un appareil sans
réseau mobile) ou tout garder local (thème perdu à la réinstallation).

## D-043 — Filtres calculés localement, `/exercises/filters` en diagnostic
**Date** : 2026-12-06
**Décision** : les valeurs et compteurs de filtres affichés viennent toujours de
SQLite (`getFilterValues`), afin de fonctionner hors ligne et d'inclure les exercices
personnels. L'endpoint `GET /exercises/filters` n'est pas interrogé à chaque
synchronisation : ses compteurs ne connaissent que le catalogue et divergeraient donc
systématiquement. Il reste disponible pour un audit manuel.
**Pourquoi** : une vérification automatique produirait de faux écarts et un appel
réseau inutile au démarrage.
**Alternative** : ne compter que le catalogue et retarder l'affichage des exercices
persos dans les facettes.

## D-044 — Build web : wasm Metro et en-têtes COOP/COEP
**Date** : 2026-12-06
**Décision** : `apps/mobile/metro.config.js` ajoute `wasm` aux extensions d'assets et
pose les en-têtes `Cross-Origin-Embedder-Policy: credentialless` et
`Cross-Origin-Opener-Policy: same-origin` sur le serveur de développement. La cible
prioritaire reste Android ; le web sert de cible secondaire de vérification.
**Pourquoi** : `expo-sqlite` charge son build web (alpha) via un worker qui importe un
module WebAssembly. Sans ces réglages, Metro échoue au bundle avec
« Worker chunk not found » (et le worker exige `SharedArrayBuffer`, donc COOP/COEP).
**Alternative** : exclure expo-sqlite du web avec un adaptateur factice — le web
n'aurait alors aucune base locale, contrairement au reste de l'app.

## D-045 — Web en rendu « single » (SPA) plutôt que statique
**Date** : 2026-12-06
**Décision** : `web.output` passe de `static` à `single` dans `app.config.ts`.
**Pourquoi** : en développement, le rendu statique des routes bundlait le worker
d'`expo-sqlite` via `getStaticResourcesAsync` et échouait systématiquement avec
« Worker chunk not found ». Le bundle web normal (lazy) fonctionne, le worker est servi
et l'export de production émet bien `worker-<hash>.js`. L'app est entièrement
authentifiée et rendue côté client : le rendu statique n'apporte rien ici.
**Conséquence** : l'hébergement web doit renvoyer `index.html` pour les routes
profondes (`/exercise/:id`, etc.) ; sans cela, un rechargement direct renvoie 404.
**Alternatives écartées** : désactiver le lazy bundling (`EXPO_NO_METRO_LAZY=1`) —
le bundle se construit mais le worker échoue à l'exécution (« Bundle splitting is
required for Web Worker imports »), car la table des chemins asynchrones n'est plus
générée. Garder `static` en production et `single` en développement — configuration
divergente entre les deux modes, plus difficile à diagnostiquer.

## D-046 — Web : médias en blob mémoire et alertes via window
**Date** : 2026-12-06
**Décision** : sur web, `media-cache.service.web.ts` remplace le cache disque par un
`fetch` authentifié (jeton d'accès, refresh unique sur 401) converti en URL `blob:`
gardée en mémoire pour la session. `Alert.alert`, non implémenté par
react-native-web, est remplacé par `showAlert` (window.alert / window.confirm).
**Pourquoi** : `expo-file-system` ne télécharge pas de fichiers dans le navigateur, et
les médias de l'API exigent `Authorization` qu'une balise `<img>` ne peut pas envoyer.
Les URL blob conservent l'animation des GIF et évitent un cache persistant inutile en
développement web.
**Alternative** : autoriser un jeton en query string sur `/media` (surface d'attaque
supplémentaire) ou un cache IndexedDB (complexité non justifiée pour une cible
secondaire).

## D-047 — Ordre porté par les tableaux, pas par une colonne `position` en DTO

**Date** : 2026-12-06
**Décision** : le contrat partagé (`WorkoutTemplateData`, `RoutineDataBase`) expose des
tableaux ordonnés (`blocks`, `items`, `sets`, `entries`) sans champ `position` redondant.
Les tables SQLite stockent bien une colonne `position`, réécrite à partir de l'index du
tableau à chaque sauvegarde.
**Pourquoi** : une seule source d'ordre évite les incohérences entre le tableau et sa
colonne ; le serveur Mongo stocke le même tableau ordonné, donc l'aller-retour de sync
ne peut pas réordonner les données.
**Alternative** : exposer `position` dans le DTO (deux vérités à maintenir).

## D-048 — Statut `completed` distinct de `archived`

**Date** : 2026-12-06
**Décision** : une boucle finie qui a consommé sa dernière entrée passe en
`status: "completed"`, avec `cursorIndex` sur la dernière entrée et `cycleCount`
incrémenté. Elle n'est pas archivée automatiquement.
**Pourquoi** : l'utilisateur doit distinguer une boucle terminée d'une boucle rangée
volontairement, pouvoir la consulter/dupliquer, et décider lui-même de l'archiver ou de
la réactiver.
**Alternative** : réutiliser `archived` (perte d'information) ou créer un booléen
`finished` séparé (deux champs à réconcilier).

## D-049 — Suppression d'un modèle refusée tant qu'une boucle le référence

**Date** : 2026-12-06
**Décision** : `WorkoutTemplateRepository.delete` lève `TemplateInUseError` avec les
boucles concernées ; l'UI affiche leurs noms et demande de les modifier d'abord.
**Pourquoi** : supprimer silencieusement une entrée de boucle changerait le déroulé sans
consentement, et laisser une entrée pointant vers un tombstone produirait une « Séance
indisponible » durable. Les séances déjà réalisées restent intactes : leur snapshot est
indépendant.
**Alternative** : retirer automatiquement l'entrée de la boucle (perte de programme non
demandée) ou autoriser la référence morte (boucle cassée).

## D-050 — Trois séries de travail préremplies à l'ajout d'un exercice

**Date** : 2026-12-06
**Décision** : un exercice ajouté reçoit trois séries `work` avec des cibles par défaut
selon le `trackingType` (10 reps, 60 s ou 1 000 m) ; la charge reste vide pour un suivi
poids+reps. `restSec` reste `null` afin d'utiliser le repos par défaut de l'exercice.
**Pourquoi** : c'est le cas le plus fréquent, la saisie reste rapide, et chaque valeur
reste modifiable. Les séries d'échauffement sont ajoutées explicitement.
**Alternative** : une seule série (édition plus longue) ou des cibles inventées en kg
(risque de données fausses).

## D-051 — Réordonnancement par boutons Monter/Descendre

**Date** : 2026-12-06
**Décision** : blocs, exercices et entrées de boucle se réordonnent avec des boutons
48 dp ; pas de drag-and-drop dans cette étape.
**Pourquoi** : comportement identique sur Android, iOS et web, accessible au lecteur
d'écran, sans dépendance de gestes supplémentaire.
**Alternative** : `react-native-draggable-flatlist` (nouvelle dépendance, web moins fiable).

## D-052 — Superset/circuit visibles mais désactivés dans l'éditeur

**Date** : 2026-12-06
**Décision** : le modèle de données, les contrats, la validation et le calcul de durée
gèrent `superset` et `circuit`, mais l'éditeur ne crée que des blocs `single`. Les
conversions sont affichées avec le badge « Bientôt ».
**Pourquoi** : la spécification autorisait explicitement ce repli pour cette étape ; le
mode live (étape 12) est le vrai consommateur des tours multiples, et l'ajouter à
l'éditeur sans exécution testable aurait produit une UI incomplète.
**Alternative** : livrer un éditeur multi-exercices sans pouvoir le dérouler.

## D-053 — Calendrier et liste du jour groupés sur la date locale

**Date** : 2026-12-06
**Décision** : l'agrégation utilise `date(started_at, 'localtime')` et les bornes de
mois sont calculées en heure locale. Seules les séances `completed` et `ended_early`
produisent un point ; une séance `in_progress` apparaît dans la feuille du jour mais pas
dans les compteurs.
**Pourquoi** : l'utilisateur voit le jour de son fuseau, pas le jour UTC ; une séance
commencée à 00 h 30 à Paris ne doit pas apparaître la veille. Une séance en cours n'est
pas un historique.
**Alternative** : grouper en UTC (décalages visibles) ou inclure `in_progress` (points
qui disparaissent à l'annulation).

## D-054 — Brouillon de boucle conservé en mémoire pendant la création d'un modèle

**Date** : 2026-12-06
**Décision** : « Créer une nouvelle séance » depuis l'éditeur de boucle passe par un
store mémoire (`loop-draft.store.ts`) ; l'éditeur de modèle enregistre son résultat puis
revient, et l'éditeur de boucle l'ajoute à ses entrées non enregistrées via
`useFocusEffect`.
**Pourquoi** : aucune écriture partielle de boucle n'est nécessaire et le brouillon
survit à la navigation sans être persisté dans SQLite.
**Alternative** : créer d'abord une boucle vide (viole la validation ≥ 1 entrée) ou
persister les brouillons (nettoyage et migration supplémentaires).

## D-055 — Réconciliation des boucles actives après le pull complet

**Date** : 2026-12-06
**Décision** : `reconcileActiveRoutines` ne s'exécute qu'une fois toutes les pages de
pull appliquées, dans une transaction : la boucle active la plus récemment modifiée est
conservée, les autres sont archivées et une opération `update` est mise en file.
**Pourquoi** : réconcilier page par page archiverait une boucle avant l'arrivée d'une
version plus récente dans une page suivante, et le LWW local bloquerait ensuite la
correction. Une seule passe respecte l'ordre temporel global.
**Alternative** : appliquer le LWW par entité sans invariant (deux boucles actives
durables) ou réconcilier à chaque page (résultat dépendant de la pagination).

## D-056 — Seed de séances fictives côté API, supprimables et interdites en production

**Date** : 2026-12-06
**Décision** : `bun run seed:dev [email]` insère des séances fictives réparties sur six
mois pour le premier compte (ou l'email fourni). Le script refuse
`NODE_ENV=production`, supprime d'abord les documents dont `_id` commence par
`seed-dev-`, les marque `[SEED-DEV] … supprimable` dans `notes`, et l'app les reçoit par
le pull habituel.
**Pourquoi** : le calendrier et l'historique ont besoin de données réparties dans le
temps, impossibles à créer en une session ; passer par MongoDB garde le client hors
ligne-first sans écrire dans sa base locale directement.
**Alternative** : un seed SQLite embarqué (impossible à lancer depuis Bun sans accéder
au fichier de l'appareil) ou saisir les séances à la main.

## D-057 — Démarrer une séance n'avance pas le curseur

**Date** : 2026-12-06
**Décision** : `startWorkoutFromTemplate` fige `loopId` et `loopEntryId` mais ne touche
pas au curseur. `advance` n'est appelé que par « Passer cette séance » (étape 11) et,
à l'étape 12, par la fin de séance si `shouldAdvanceOnCompletion` est vrai.
**Pourquoi** : une séance annulée ou non terminée ne doit pas consommer l'entrée de la
boucle. Le curseur représente une séance réellement effectuée, pas un démarrage.
**Alternative** : avancer au démarrage (une annulation ferait sauter une séance).

## D-058 — Snapshot de séance recopié avec de nouveaux identifiants

**Date** : 2026-12-06
**Décision** : le snapshot d'une séance est une copie profonde du modèle via
`cloneTemplateData`, avec de nouveaux ids pour blocs, items et séries. Il contient
`templateId`, `name`, `note` et `blocks`.
**Pourquoi** : une édition ou une suppression ultérieure du modèle ne peut modifier ni
les identifiants ni les valeurs d'une séance déjà commencée ou terminée ; les tests
vérifient l'égalité JSON du snapshot après ces opérations.
**Alternative** : référencer les ids du modèle (une mise à jour réécrirait l'historique).

## D-059 — Cookie de refresh scopé sur `/api/v1/auth`

**Date** : 2026-12-06
**Décision** : le cookie `refresh_token` est émis avec `path=${API_PREFIX}/auth`
(`/api/v1/auth`), calculé depuis la constante de préfixe de l'API.
**Pourquoi** : les routes d'authentification sont montées sous `/api/v1`. Un cookie
scopé sur `/auth` n'était jamais envoyé à `/api/v1/auth/refresh`, d'où le 401
« Refresh token manquant » côté web malgré un login réussi.
**Alternative** : `path=/` (fonctionne mais expose le cookie à toutes les routes) ou
dupliquer le préfixe dans le plugin (dérive silencieuse si le préfixe change).

## D-060 — Un refresh sans issue ferme la session, SQLite attend le verrou

**Date** : 2026-12-06
**Décision** : côté mobile, l'absence de refresh token en SecureStore, une réponse
400/401/403 ou une réponse 200 sans access token terminent la session localement sans
nouvelle tentative. Côté SQLite, `PRAGMA busy_timeout = 5000` précède les migrations et
un échec d'ouverture ferme la connexion native avant de réinitialiser le cache.
**Pourquoi** : une session non récupérable renvoyait autrefois « network » et chaque
requête 401 relançait un refresh vide ; les cycles et écritures concurrents pouvaient
alors se heurter à « database is locked ». Attendre le verrou et ne pas laisser une
connexion orpheline rendent le démarrage robuste après un reload ou une instance
précédente encore ouverte.
**Alternative** : traiter tous les 4xx comme réseau (boucle infinie de refresh) ou
relancer les migrations à chaque échec sans fermer l'ancienne connexion.

## D-061 — Repli de développement pour le refresh web cross-site

**Date** : 2026-12-06
**Décision** : hors production, l'API renvoie aussi `refreshToken` dans le corps des
réponses web, et le client web le garde en `sessionStorage` pour l'envoyer au refresh.
En production, la réponse web ne contient que `accessToken` et seul le cookie
`HttpOnly` transporte le refresh token.
**Pourquoi** : en dev, la page web (`localhost:8081`) et l'API (`192.168.x.x:3000`)
sont cross-site ; un cookie `SameSite=Lax` n'est jamais joint à un `fetch` cross-site,
et `SameSite=None` exige HTTPS. Le repli évite de casser l'authentification web locale
sans dégrader la production.
**Alternative** : servir le web depuis l'hôte de l'API en dev (contrainte manuelle),
ou passer toute l'API locale en HTTPS avec un certificat auto-signé.

## D-062 — Écran global quand la base web est verrouillée

**Date** : 2026-12-06
**Décision** : `useAppBootstrap` expose l'échec d'ouverture de SQLite ; l'application
affiche un écran plein avec un message français et « Réessayer » (rechargement de la
page sur le web, réouverture native ailleurs) au lieu de laisser chaque écran échouer.
**Pourquoi** : l'OPFS n'autorise qu'un seul handle d'accès par origine. Un second
onglet, un Fast Refresh ou un worker resté ouvert provoque
`NoModificationAllowedError`, qui remontait en rejet non géré et laissait l'interface
dans un état incohérent. Un point d'entrée unique rend le diagnostic et la reprise
explicites.
**Alternative** : gérer l'erreur écran par écran (dupliqué, et l'accueil ou
l'entraînement restaient cassés sans message).

## D-063 — Signaler une API de développement obsolète au login web

**Date** : 2026-12-06
**Décision** : après un login ou un register web en développement, si la réponse ne
contient pas `refreshToken`, le client affiche un avertissement explicite invitant à
redémarrer `bun run dev:api`. Le refresh web continue de privilégier le cookie et le
repli `sessionStorage` de D-061.
**Pourquoi** : `bun --watch` peut manquer un fichier remplacé (édition par
renommage), et l'API continue alors de servir l'ancien code : le corps web n'a pas de
refresh token et chaque refresh échoue en « Refresh token manquant », sans indice
côté client. L'avertissement transforme cette panne silencieuse en action concrète.
**Alternative** : documenter la procédure de redémarrage seulement (l'échec reste
silencieux et se reproduit à chaque édition).

## D-064 — Retour vers un parent quand l'écran n'a pas d'historique

**Date** : 2026-12-06
**Décision** : tous les boutons retour et les navigations après action passent par
`goBack(fallback)` (`src/lib/navigation.ts`) : si `router.canGoBack()` est faux, on
remplace l'entrée par l'écran parent naturel (`/training`, `/exercises`, `/`, ou la
fiche d'exercice).
**Pourquoi** : un rafraîchissement web ou un lien direct ouvre `/template/new` sans
entrée précédente ; `router.back()` déclenche alors `GO_BACK` non géré et l'utilisateur
ne peut plus quitter l'écran. Le même défaut touchait les éditeurs de boucle, les
écrans d'exercice et la séance.
**Alternative** : conditionner chaque écran individuellement (duplication et oublis).

## D-065 — Rejouer les médias après un refresh de token

**Date** : 2026-12-06
**Décision** : `authEvents` expose `onTokensChanged` / `notifyTokensChanged`, émis
après un refresh réussi ; `useMediaUri` s'y abonne et relance son téléchargement.
**Pourquoi** : un téléchargement d'image lancé avec un token expiré pouvait échouer
juste après le refresh et laisser une vignette vide jusqu'au remontage du composant.
Le service média retente déjà une fois après refresh ; l'événement couvre les courses
où cette tentative est annulée ou échoue.
**Alternative** : dépendre d'un compteur global d'access token (couplage plus fort).

## D-066 — Feuille de sélection : pied de page fixe et liste virtualisée

**Date** : 2026-12-07
**Décision** : `BottomSheet` accepte `footer` (rendu hors zone de défilement) et
`scrollable={false}` pour laisser l'enfant gérer son propre défilement. Le sélecteur
d'exercices utilise ces deux options : bouton de validation toujours visible et
`FlatList` virtualisée avec chargement des pages suivantes en fin de liste.
**Pourquoi** : le bouton de confirmation était en bas d'un `ScrollView` contenant
100 lignes, donc invisible sans défilement, et les 100 vignettes téléchargeaient
leurs images d'un coup (saturation du rate limit). La virtualisation ne monte que les
lignes visibles et étale les téléchargements.
**Alternative** : réduire la taille de page (les images des lignes visibles restaient
toutes chargées) ou garder le défilement manuel (bouton toujours hors écran).

## D-067 — Médias : limite dédiée et téléchargements bornés

**Date** : 2026-12-07
**Décision** : la route `/media/*` a sa propre limite de 1 200 requêtes/minute au lieu
du budget global de l'API. Le cache média web plafonne à 6 téléchargements simultanés
et mutualise les requêtes en vol pour un même chemin. Le cache natif conservait déjà
sa limite de 4.
**Pourquoi** : une liste d'exercices demande des dizaines d'images immuables ; elles
consommaient le quota global et renvoyaient `RATE_LIMITED`, laissant des vignettes
vides. Les fichiers étant immuables et authentifiés, une limite séparée est légitime.
**Alternative** : désactiver complètement le rate limit sur les médias (aucune
protection) ou augmenter le budget global (les autres routes en profiteraient).

## D-068 — Rouge réservé aux champs invalides

**Date** : 2026-12-07
**Décision** : le token `danger` devient un vrai rouge (`#D92D20` clair,
`#FF6B6B` sombre). `LabeledInput` l'utilise pour la bordure et le message d'erreur ;
les erreurs de validation des éditeurs de séance/boucle, des blocs, des exercices et
de l'authentification aussi.
**Pourquoi** : les champs obligatoires vides (nom de séance, nom de boucle, séries)
étaient signalés en noir, comme un simple texte, et passaient inaperçus. Le reste de
l'interface reste sans couleur d'accent.
**Alternative** : icône ou graisse supplémentaires seulement (moins immédiat).

## D-069 — Filtres d'exercices multi-sélection avec recherche

**Date** : 2026-12-07
**Décision** : chaque facette (`bodyPart`, `muscle`, `equipment`, `type`,
`trackingType`) devient un tableau : les valeurs d'une même facette sont combinées
avec OR, les facettes entre elles avec AND. La feuille de filtres gagne un champ de
recherche qui filtre les valeurs proposées. Les pills actives affichent et retirent
une valeur à la fois.
**Pourquoi** : l'utilisateur veut par exemple « pectoraux ou jambes » sans devoir
relancer plusieurs recherches, et le catalogue contient assez de valeurs pour qu'une
recherche dans les facettes soit nécessaire.
**Alternative** : garder un seul choix par facette (demande explicite contraire).

## D-070 — Une carte n'est plus pressable

**Date** : 2026-12-07
**Décision** : `Card` redevient une surface statique ; les cartes de l'onglet
Entraînement rendent leur zone de texte pressable, à côté du bouton de menu.
**Pourquoi** : sur le web, la carte pressable produisait un `<button>` contenant le
`<button>` du menu, un HTML invalide et une erreur console. Un élément interactif ne
doit jamais en contenir un autre.
**Alternative** : superposer un pressable absolu derrière le contenu (fragile au
touch et à l'accessibilité).

## D-071 — Synchronisation visible entre appareils

**Date** : 2026-12-07
**Décision** : un pull qui applique des changements émet `remoteChangeEvents` et
invalide tous les caches React Query ; le déclencheur manuel (`syncNow`) attend la fin
du cycle en cours puis en lance un nouveau (`force`) ; le délai après une écriture
locale passe de 2 s à 500 ms ; et un pull périodique de 30 s tourne tant que
l'application est ouverte.
**Pourquoi** : un exercice créé sur le web pouvait être poussé après le pull du mobile
et n'être jamais retiré avant la prochaine action locale, alors que les deux écrans
affichaient « synchronisé ». De plus, même une fois la base locale mise à jour,
React Query servait ses anciennes données. Ces quatre changements rendent la
propagation visible sans action de l'utilisateur.
**Alternative** : notifications temps réel (SSE/WebSocket) — plus lourd pour un besoin
qui tolère 30 s de latence.

## D-072 — Comptes de facettes adaptatifs

**Date** : 2026-12-07
**Décision** : `getFilterValues` reçoit les filtres courants et recalcule chaque
facette en appliquant toutes les autres sélections (recherche et favoris compris),
mais pas la facette elle-même. Toutes les valeurs connues restent listées, avec 0
quand elles sont exclues. Le hook utilise `keepPreviousData` pour éviter le
clignotement des pills.
**Pourquoi** : en choisissant « taille », l'utilisateur veut voir les muscles
réellement disponibles et des 0 explicites (abdominaux, abducteurs) plutôt que des
comptes globaux trompeurs. Exclure la facette de son propre comptage permet
d'ajouter ou de retirer une valeur sans voir les autres disparaître.
**Alternative** : compter tout le catalogue (comportement précédent, faux dès qu'un
filtre est actif).

## D-073 — Détail d'exercice en surcouche

**Date** : 2026-12-07
**Décision** : cliquer sur la vignette d'un exercice (onglet Exercices et sélecteur)
ouvre `ExercisePreviewSheet`, une `BottomSheet` posée sur l'écran courant ; le reste
de la liste reste monté. Le texte de la ligne garde son comportement (navigation ou
sélection).
**Pourquoi** : l'utilisateur veut voir le GIF sans perdre sa recherche, ses filtres,
sa position de scroll ni le brouillon de séance en cours. Une navigation aurait
démonté ces états.
**Alternative** : pousser `/exercise/:id` puis restaurer le scroll à la main (fragile,
surtout dans le sélecteur qui garde une sélection en cours).

## D-074 — Tirer pour rafraîchir sur les listes

**Date** : 2026-12-07
**Décision** : un hook partagé `useSyncRefresh` force un cycle de sync puis invalide
toutes les requêtes React Query. Il alimente le `RefreshControl` des listes séances,
boucles et historique.
**Pourquoi** : le pull périodique de 30 s rend la synchronisation visible, mais
l'utilisateur veut pouvoir la déclencher lui-même au moment où il regarde l'écran.
Centraliser évite trois copies du même enchaînement.
**Alternative** : dupliquer le gestionnaire d'état dans chaque écran.

## D-075 — État live pur et identifiants d'étape stables

**Date** : 2026-12-07
**Décision** : le déroulé est une machine à états pure (`buildPlan`, `validateStep`,
`applyRating`, `goTo`, `skipRest`, `finishSession`) stockée dans le JSON `sessions.data`.
Chaque pas reçoit l'identifiant `${set.id}:${round}`, réutilisé comme identifiant de la
série réalisée.
**Pourquoi** : la reconstruction du plan après une édition ne doit jamais perdre les
séries validées ; un identifiant déterministe permet de les retrouver sans table de
correspondance. Tester les transitions sans React ni SQLite garde le comportement
prévisible et couvre les cas superset/circuit.
**Alternative** : identifiants aléatoires + table de mapping persistée (plus de données
et de migrations pour aucun gain).

## D-076 — Repos par timestamp, pas par intervalle décompté

**Date** : 2026-12-07
**Décision** : `restEndsAt` est une date absolue accompagnée de `restDurationSec` et de
l'index de l'étape. Seul `RestTimer` déclenche un rendu toutes les 500 ms ; le reste de
l'écran n'est pas recalculé. Le dernier pas de la séance et les pas intermédiaires d'un
superset/circuit n'ont pas de repos.
**Pourquoi** : un intervalle décompté dérive quand l'app passe en arrière-plan ou que le
téléphone se verrouille ; un timestamp se réconcilie au retour au premier plan. Isoler
le tick évite de re-rendre toute la séance cinq fois par seconde.
**Alternative** : compteur en mémoire synchronisé par `setInterval` (faux après une
suspension, et re-render global).

## D-077 — Une seule notification de repos à la fois

**Date** : 2026-12-07
**Décision** : la validation programme une notification locale à `restEndsAt` sur le
canal Android `rest-timer` (importance haute). Toute nouvelle validation, fin, abandon
ou « Passer » annule la précédente. La permission est demandée au premier lancement
d'une séance, avec une explication française, et le refus est mémorisé dans un réglage
applicatif. Sur le web, le module est un no-op.
**Pourquoi** : plusieurs notifications empilées seraient du bruit ; une seule date
future suffit et reste cohérente avec le chrono visuel. Mémoriser la demande évite de
harceler l'utilisateur à chaque séance.
**Alternative** : programmer à chaque série sans annulation (notifications fantômes
après avoir passé le repos).

## D-078 — Écran allumé manuellement, réglage persistant

**Date** : 2026-12-07
**Décision** : `expo-keep-awake` est activé/désactivé par des appels manuels
(`activateKeepAwakeAsync` / `deactivateKeepAwake`) pilotés par un réglage applicatif,
actif par défaut. Le réglage est modifiable dans la feuille Options pendant la séance.
**Pourquoi** : le hook conditionnel de la librairie ne permet pas de changer d'état en
cours de séance sans démonter l'écran ; les appels manuels suivent le réglage et
libèrent le verrou au départ de l'écran.
**Alternative** : garder l'écran allumé en permanence (consommation inutile).

## D-079 — Records locaux, séparés par variante

**Date** : 2026-12-07
**Décision** : aucun record n'est stocké. `computeRecords` recalcule poids max, reps max,
1RM estimé (Epley, 1–12 reps), reps à un poids donné, volume de séance, durée et
distance à partir des séries de travail terminées, globalement et par variante. Le
volume n'existe que pour `weight_reps`.
**Pourquoi** : une correction ou une suppression de séance doit immédiatement changer
les records ; les stocker créerait des doublons à invalider. Une variante change le
mouvement, donc battre un record en variante ne doit pas battre celui de la variante de
référence. L'Epley n'est pas fiable au-delà de 12 répétitions.
**Alternative** : table de records persistée et reconstruite à chaque écriture (plus
complexe, sujette aux désynchronisations).

## D-080 — Éditions de plan : instantané puis modèle

**Date** : 2026-12-07
**Décision** : toute édition depuis Options modifie toujours l'instantané de la séance ;
l'option « définitif » répercute la même édition sur le modèle dans la même transaction,
puis reconstruit le plan et réconcilie le curseur. Les séries validées restent des
séries réalisées même si leur pas disparaît du plan. La suppression de la dernière
série validée d'un exercice est refusée par le repository (`lastSet`).
**Pourquoi** : la séance doit rester modifiable sans altérer le programme par accident,
et inversement une édition volontairement permanente doit survivre à la séance. Garder
les séries réalisées préserve l'historique et le volume. Refuser la suppression évite
un résultat incohérent (série validée sans position planifiable).
**Alternative** : éditer directement le modèle puis re-snapshotter (perte des séries en
cours et des notes).

## D-081 — Récapitulatif indépendant du modèle

**Date** : 2026-12-07
**Décision** : le récapitulatif lit uniquement la séance terminée (instantané +
séries réalisées). La note est éditable, la suppression est logique, et la correction
d'une série passe par le repository puis recalcule volume, records et comparaison. La
comparaison utilise des icônes et des deltas signés, jamais des couleurs.
**Pourquoi** : un modèle édité ou supprimé ne doit pas changer un récapitulatif passé.
Les couleurs seules seraient inaccessibles (daltonisme) et le thème noir et blanc les
rend ambiguës.
**Alternative** : recalculer depuis le modèle courant (faux dès qu'il change).

## D-082 — LWW spécifique aux séances

**Date** : 2026-12-07
**Décision** : en plus du LWW global, une séance locale terminée n'est jamais remplacée
par un pull `in_progress`, même plus récent. Une séance terminée plus récente remplace
bien une séance en cours. Chaque action live met en file l'agrégat complet.
**Pourquoi** : un appareil resté hors ligne peut pousser une copie en cours après que
l'autre appareil a terminé la séance ; ressusciter la séance en cours perdrait la fin et
l'avancement de boucle. L'agrégat complet rend le pull auto-suffisant.
**Alternative** : accepter le LWW brut (séance terminée écrasée par une copie obsolète).

## D-083 — Bannière de reprise et fin en avance après 12 h

**Date** : 2026-12-07
**Décision** : Accueil et Entraînement affichent une bannière pour la séance en cours
(nom, temps écoulé, séries validées) avec Reprendre/Abandonner, sans réseau. Au-delà de
12 h, elle propose aussi « Terminer en avance ». Les autres séances en cours sont
signalées par « Autre séance en cours · n ».
**Pourquoi** : l'utilisateur doit retrouver une séance interrompue sans chercher, et une
séance très ancienne ne doit pas rester éternellement en cours. Le signalement évite de
masquer une séance venue d'un autre appareil.
**Alternative** : supprimer automatiquement les séances anciennes (perte de données non
demandée).

## D-084 — Réordonnancement par flèches, pas par glisser-déposer

**Date** : 2026-12-07
**Décision** : la feuille Options réordonne les exercices non commencés avec des flèches
haut/bas. Le glisser-déposer est volontairement absent de cette itération.
**Pourquoi** : les flèches offrent une cible de 48 dp, un libellé d'accessibilité et un
comportement identique sur Android, iOS et web, sans dépendre du geste ni de la
virtualisation. Le déplacement reste borné aux blocs dont aucune série n'est validée.
**Alternative** : ajouter `react-native-draggable-flatlist` (dépendance et gestes
supplémentaires pour un gain marginal dans une feuille modale).

## D-085 — Valeurs de série visibles sur Android et fiche exercice en superposition

**Date** : 2026-12-09
**Décision** : le champ numérique d'une série donne un basis explicite à sa carte et
à sa zone de valeur (`flex: 1, minWidth: 0`), affiche la valeur en 40 sp
(`FontSizes.display`), sans padding de police, avec une hauteur de ligne fixe et
`adjustsFontSizeToFit`/`minimumFontScale`. Deux champs sont posés dans une rangée
`flexDirection: "row"` de largeurs égales. Le poids fait partie de `weight_reps` **et**
de `bodyweight_reps` : pour le poids du corps, c'est une charge optionnelle signée,
vide affichée « — ». La fiche exercice s'ouvre dans un `Modal` plein écran au-dessus de
l'arbre live, jamais par navigation de route. Les pastilles de série sont numérotées
globalement par exercice sur tout le plan.
**Pourquoi** : sur Android, Yoga résolvait le basis d'un enfant `flex: 1` dans une
rangée dimensionnée par son contenu à zéro, ce qui réduisait la valeur à une largeur
nulle ; le web, qui dimensionne selon le contenu, masquait le défaut. Le mapping par
`trackingType` omettait le poids pour `bodyweight_reps`. Une route empilée démonterait
l'écran live et pourrait perdre le brouillon de notation ou le minuteur ; le `Modal`
garde l'état monté et fonctionne avec le GIF déjà en cache. La numérotation globale
évite `1 2 3 1 2 3` lorsqu'un exercice apparaît dans plusieurs blocs.
**Alternative** : retirer le poids des exercices au poids du corps (faux : une charge
signée reste utile), pousser une route pour la fiche (perte d'état et re-téléchargement
du GIF).

## D-086 — Corrections d'usage du mode live et mise à jour du modèle en fin de séance

**Date** : 2026-12-11
**Décision** : la valeur d'une série occupe toute la largeur de sa carte (police
adaptative) et les boutons −/+ sont réduits ; le ressenti devient une rangée de 5 emojis
pleine largeur et le RPE un curseur maison 1–10 (`PanResponder`, aucune dépendance
native) accompagné de son explication ; le chrono passe en rouge à ≤ 10 s ; l'aperçu
central bascule entre GIF et description et « Ajouter un segment » est expliqué.
« Passer cet exercice » persiste son identifiant dans `skippedExerciseIds` (séance
seulement, instantané intact), le préremplissage saute la dernière séance où il était
passé et affiche « à définir » sans historique ; « Modifier cet exercice » remplace
l'édition du modèle dans les Options. Les contrôles de mise à jour du modèle sont
retirés des Options : à la fin d'une séance, seules la liste aplatie et l'ordre des
exercices sont comparés (poids, cibles et nombre de séries ignorés) et une feuille
liste ajouts/retraits/réordonnancement avant de mettre à jour ou de terminer sans mise
à jour. Les écrans de connexion et d'inscription remontent au-dessus du clavier.
**Pourquoi** : l'ancien champ tronquait 100 et 10,25 ; les boutons émotion pleine
largeur débordaient ; l'édition du modèle depuis la séance était ambiguë (on ne savait
pas si un changement était permanent) ; et un changement de liste voulu pendant une
séance devait pouvoir être reporté dans le modèle, mais seulement une fois la séance
terminée pour ne pas modifier le modèle au milieu d'un entraînement.
**Alternative** : garder l'interrupteur « édition permanente » par action (compris à
l'envers, supprimé) ; utiliser `@react-native-community/slider` (dépendance native
inutilisable dans Expo Go).

## D-087 — Jetons d'API hachés en SHA-256, pas en bcrypt

**Date** : 2026-12-11
**Décision** : le secret d'un jeton d'API est généré par CSPRNG (32 octets,
base64url) avec le préfixe `vidar_`, puis stocké uniquement sous forme de hash
SHA-256 dans un index unique. Le secret en clair n'est renvoyé qu'à la création.
**Pourquoi** : un jeton de 256 bits n'est pas attaquable par dictionnaire, donc un
hash lent (bcrypt/argon2) n'apporte rien et ajoute une latence à chaque requête ;
SHA-256 permet aussi une recherche directe par index et une comparaison
constante côté transport MCP. Le préfixe `vidar_` permet au plugin d'auth de
distinguer un jeton d'API d'un JWT sans essayer de le décoder.
**Alternative** : bcrypt (coût inutile), stocker le secret en clair (fuite de la
base = usurpation immédiate), JWT longue durée (impossible à révoquer proprement).

## D-088 — Portées fermées, gestion des jetons en JWT uniquement

**Date** : 2026-12-11
**Décision** : trois portées seulement (`workouts:read`, `workouts:create`,
`exercises:read`). Aucune portée d'écriture de boucles ni de suppression. Les
routes `/auth/api-tokens` restent protégées par `app.authenticate` (JWT) : un jeton
d'API ne peut pas en créer un autre. `/admin/*` et `/sync/*` restent JWT. Chaque
jeton a sa propre limite de débit (`config.rateLimit` avec clé `api-token:{id}`) et
voit `lastUsedAt` mis à jour à chaque appel réussi.
**Pourquoi** : un client externe n'a besoin que de lire le catalogue, lire les
séances et en créer ; lui donner la synchronisation complète ou la suppression
élargirait inutilement la surface en cas de fuite. Une limite par jeton évite
qu'un client emballé consomme le budget IP de la machine qui l'héberge.
**Alternative** : un scope global `workouts` (trop large), réutiliser les routes
`/sync/push` (le client devrait rejouer tout le protocole LWW).

## D-089 — Création d'agrégat REST avec idempotence par `clientRequestId`

**Date** : 2026-12-11
**Décision** : `POST /workout-templates` reçoit l'agrégat complet, valide avec le
même schéma Zod que l'éditeur (plus les contrôles catalogue : exercice visible,
variante possédée, champs cible cohérents avec `trackingType`), génère tous les
UUID côté serveur et écrit directement dans `workout_templates` avec
`serverUpdatedAt`. Un index unique partiel `{userId, clientRequestId}` rend le
rejeu idempotent : même clé = même séance renvoyée, sans écriture. Les erreurs sont
des 422 français avec `details[{path, message}]`. Aucune route de mise à jour ou de
suppression n'est ajoutée.
**Pourquoi** : un client externe ne doit pas avoir à implémenter la file
`/sync/push` pour créer une séance, et un agent MCP peut réessayer après une
coupure réseau sans créer de doublon. Écrire `serverUpdatedAt` suffit à faire
apparaître la séance dans le prochain `GET /sync/pull`, donc dans l'application.
Réutiliser la validation de l'éditeur évite deux vérités sur les tailles de blocs
et les cibles positives.
**Alternative** : passer par `/sync/push` (protocole lourd, opérations à rejouer),
dédupliquer sur le nom (faux positifs), autoriser PATCH/DELETE tout de suite
(édition concurrente avec l'app non résolue).

## D-090 — Serveur MCP sans état, HTTP principal et stdio secondaire

**Date** : 2026-12-11
**Décision** : `apps/mcp` est un workspace Bun autonome. Le transport principal est
le streamable HTTP en mode sans état : chaque requête crée un serveur et un
transport, ce qui isole les clients sans store de sessions. Le transport stdio
reste disponible via `--stdio`. Le HTTP exige `Authorization: Bearer
$MCP_AUTH_TOKEN`, comparé en temps constant. Le serveur n'expose que des outils de
lecture et `create_workout_template` ; les 422 du backend sont relayés tel quel.
**Pourquoi** : un déploiement derrière tunnel n'a pas besoin de sticky sessions, et
le mode sans état survit aux redémarrages sans perdre de session. Le jeton MCP
protège l'exposition publique indépendamment du jeton Vidar. Les descriptions des
outils et le schéma Zod du contrat guident le modèle vers un ordre correct
(chercher l'exercice avant de créer) et vers les bons champs cible.
**Alternative** : transport HTTP avec sessions (store en mémoire à gérer), exposer
directement l'API Vidar au client MCP (pas de descriptions ni de validation
d'outils), un seul transport stdio (impossible pour un client distant).
