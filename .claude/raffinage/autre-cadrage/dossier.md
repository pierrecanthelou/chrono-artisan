# Dossier de cadrage — feature `autre`

## L'intention

> « À la fin, l'utilisatrice peut **modifier le temps « Autre » d'une journée** en h:mm, **ou l'ajouter s'il n'existait pas**. »

Demande **D2** du roadmap, dossier au **§ 14 point 13**. L'intention **resserre** ce point : elle nomme la forme du geste (durée **absolue** en `h:mm`, comme CA-FIN-7) et le fait qu'il vaut **création autant que correction**.

## § 14 point 13 — mot pour mot

> **« Autre » ne se saisit qu'en direct, au chronomètre.** Demande utilisatrice du 2026-08-23 : pouvoir **ajouter un créneau « Autre » à une journée a posteriori**, comme on saisit déjà un créneau marché ou boutique après coup. Aujourd'hui le temps « Autre » n'existe que comme intervalle chronométré : une interruption oubliée sur le moment est définitivement perdue, alors que le même oubli sur un marché se rattrape à la saisie. Le temps de fabrication, lui, est déjà ajustable jour par jour (CA-CHR-8) — « Autre » est la seule des quatre catégories sans rattrapage.
>
> **Trancher au cadrage :** qui porte la saisie — l'écran « Marché / Boutique », qui est déjà l'écran des créneaux saisis, ou un chemin depuis l'Accueil ; si « Autre » saisi et « Autre » chronométré sont **une seule** donnée (un intervalle de plus sur la journée) ou deux, sachant qu'une seule source de vérité est la règle du dépôt ; et comment la saisie se comporte quand elle chevauche un intervalle chronométré du même jour.

**MANQUE relevé.** *(a)* **`CA-CHR-8` est une référence fausse** — il porte l'échange de rang des emplacements quand « Autre » tourne. L'ajustement jour par jour de la fabrication est **CA-FIN-7**, atteint **depuis le seul écran de clôture**, avant enregistrement ; corriger le doc est une sortie du cadrage. *(b)* **Aucun `CA-XXX-n` ne décrit cette feature** — pas de section propre, ce point ouvert seul. Ce que le cadrage devra **créer** (nouveau `CA-`, ou amendement) s'écrit **dans le doc de critères**, pas seulement dans la spec.

**§ 1** — « **Autre** | Le temps qui n'est pas de la fabrication : administratif, rangement, déplacement. »

## Les critères qui contraignent

**CA-FIN-7** — le précédent exact de la forme demandée :
> Le temps de chaque journée de la séance est ajustable à la hausse comme à la baisse, avant enregistrement, par un **sélecteur heure:minute** — le même contrôle que les heures d'un créneau. La valeur saisie est la **durée totale du jour** (absolue), jamais un écart à ajouter ou à retrancher.
> **QA** — Poser `02:35` sur un jour à 20 min l'y met à 2 h 35, jamais à 2 h 55. Le total et l'indicateur de taux horaire se recalculent à chaque saisie. Le contrôle borne à la minute (`step=60`) et à `23:59` — un jour civil ne porte pas plus.

**CA-CHR-1**, QA : « Le cumul affiché égale, à la minute, le résultat de la formule d'enveloppe (§ 14 pt 14) : l'union des plages de créneaux du jour si elle domine, sinon la somme fabrication + Autre — jamais l'addition brute de toutes les catégories quand un créneau est présent. »

**CA-CHR-6** — « Production et "Autre" sont **mutuellement exclusifs** : démarrer Autre met la séance en pause, et réciproquement. QA — Jamais deux compteurs actifs simultanément. »

**CA-FRM-1** — « **Motif unique de garde-fou** : bouton atténué, libellé qui nomme le premier manque, champ fautif signalé après tentative, aucune navigation tant que la saisie est invalide. QA — Appliqué à l'identique aux trois formulaires. **Toute divergence est un défaut.** » · **-2** (« Ajouter… » / « Enregistrer… ») · **-6** (retour à la liste, entrée visible).

**CA-NAV-2**, *saturé* : « cinq destinations — Statistiques, Production, Marchés / Boutiques, Vacances, Catalogue — et Réglages détaché en bas. QA — Six entrées, dans cet ordre. » Une septième **viole** ce critère. · **-4** (une seule sortie par écran) · **-5** (titre en clair) · **-7** (écran non-liste en une hauteur, `scrollHeight − clientHeight = 0`).

**Si la saisie est une liste** : **CA-LST-1** (antichronologique) · **-2** (clic **et** clavier) · **-5** (création depuis l'en-tête) · **-6** (vide → message qui explique quoi faire) · **-7** (plancher 56 px **déclaré**). Socle de chaque livraison : **CA-STA-5**, **CA-TEC-4**, **CA-A11Y-2**.

**§ 14 pt 14 — l'enveloppe**, livrée : un créneau est une plage que la fabrication et l'« Autre » **ventilent**, jamais un terme qui s'ajoute. Un « Autre » saisi un jour de marché **ne change pas** le total du jour, il change la **ventilation**. Cas 9 : l'enveloppe s'étire, `max(union, fab + autre)`.

## Ce qui existe et sera réutilisé

- `brain/persistenceKeys.ts` (15 k) — `PREFIXE_AUTRE = 'autre/'`, `cleAutre(jour, id)` → `autre/<jour>/<id>`, **axe jour d'abord**, espace strictement séparé des quatre autres.
- `brain/seance/contrats.ts` (8 k) — `EntreeAutre = { id, debut, fin, idSeanceLiee }` : **horodatages absolus**, pas une durée ; « n'existe qu'une fois l'intervalle refermé ».
- `brain/seance/` — `bascules.ts` (21 k) `fermerAutre(cible, debut, fin)`, **seul écrivain** d'`autre/`, jour = jour du **début** ; `lectures.ts` (19 k) `cumulDuJourImpl` lit `autre/<jour>/` (CA-CHR-1) ; `periode.ts` (10 k) `sourcesPeriodeImpl` lit `PREFIXE_AUTRE` pour le rapport, jour relu par `cleJour(lue.debut)` ; `retrait.ts` (8 k) supprimer une séance remet `idSeanceLiee` à `null`, l'entrée survit.
- `brain/utils/temps.ts` (13 k, **muté**) — `totaliserJourMs` : **fait notable**, `autresClos` n'est consommé que par `dureeEcoulee(debut, fin)`, sommé ; les bornes n'entrent **pas** dans `unionPlagesMs`. Seuls la **durée** et le **jour** comptent.
- `brain/utils/heures.ts` (9 k) — `dureeMsVersHHMM` / `hhmmVersDureeMs` / `estDureeRepresentableEnHHMM` : une durée dans un `<input type="time">`, `00:00`–`23:59`, **lève** hors bornes.
- `features/cloture/…/BlocJournees.tsx` (212 l.) — le contrôle `h:mm` par jour **déjà écrit** (CA-FIN-7), repli hors barème compris. **Feature-local** : s'il sert à `autre`, il doit remonter en `brain/components/`.
- `brain/components/` — `LigneBalayable`, `PastilleCategorie`, `DialogueConfirmation`, `BoutonValidationGuarde`, `ControleSegmente`, `CoquilleEcran`. `routes.ts` / `CompositionEcrans.tsx` — 14 routes, `ENTREES_MENU` **six entrées actives**.

Tokens posés, aucun à créer *a priori* : `--color-data-autre` (#33202a), `--color-secondary` (#EC9F05, CA-CHR-7), `--size-row-min` (56 px), `--size-input` (52 px), `--radius-field`, `--size-swipe-action` (104 px).

## Écrans du canonique (`project/Atelier Artisan.dc.html`, 1240 l.)

Accueil **l.175-226** · Terminer la séance **l.227-294** · Production **l.391-408** · **Marché / Boutique l.409-431** · Nouveau créneau **l.432-459**.

**Aucun écran « Autre » au canonique** — douze `data-screen-label`, aucun pour cette saisie. La feature ouvre donc un **écart assumé**, ou se loge dans un écran existant. Le canonique fait foi sur le **rendu**, jamais sur le répertoire des contrôles ni sur les **nombres**.

## KR applicables

- **KR-001** — exclusivité **structurelle** : clé unique `chrono/intervalle-actif`, qu'une écriture a posteriori ne touche jamais. **KR-003** — écriture atomique, `intervalle-actif` **toujours en dernier**. **KR-021** — un ajustement **REMPLACE** le cumul de son jour ; **absolu**, jamais un delta.
- **KR-069** — `<input type="time">` portant une DURÉE : borne `23:59` **structurelle**. En **rendu sur du persisté**, interroger `estDureeRepresentableEnHHMM` d'abord — zéro `ErrorBoundary` dans `src/`, une levée démonte **tout** l'arbre (BUG-100). Jamais `Math.min`.
- **KR-043 / KR-064** — un calcul métier né dans un hook/composant est hors mutation **et** hors table dorée : le poser en fichier **pur** de `brain/utils/`, ajouté à `mutate` **au même commit**.
- **KR-049** (fermé) — une clé portant une donnée **éditable** se déplace à l'édition : `[remove, set]` atomique si le segment change, `set` seul sinon. Le jour d'une entrée « Autre » est **dérivé** de `debut` ; le rendre saisissable **rouvre** ce risque.
- **KR-070** — l'enveloppe est **non observable** : un total faux reste **plausible**. Critère **sur la formule**, jamais sur l'exactitude terrain.

## Voisinage et décisions actées

`chronometre` 16/16 (Accueil, propriétaire du bouton « Autre ») · `cloture` 5/5 (CA-FIN-7, `BlocJournees`) · `creneaux` 3/3 (« Marchés / Boutiques », candidat porteur) · `statistiques` 6/6 — le rapport lit `autre/` via `sourcesPeriodeImpl` : toute donnée neuve sous ce préfixe y remonte **sans code neuf**, ou n'y remonte pas et c'est un défaut silencieux.

Roadmap **8** (un seul squelette global, livré — celui-ci n'en est pas un) · **9** (CA-NAV-1→8 est un contrat) · **22** (l'enveloppe, validée avec l'artisane) · § 14 pt **23** (le `h:mm` **remplace** les boutons de pas et porte la **durée totale** du jour).
