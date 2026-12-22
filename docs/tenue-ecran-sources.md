# Pourquoi un écran déborde parfois — les sources

> **Relevé du 2026-08-28, sur demande.** « Parfois l'écran ne tient plus en hauteur, c'est aléatoire. » Ce document ne change rien : il liste **ce qui, dans le code, peut faire grandir un écran ou rétrécir la place disponible**, pour que la décision se prenne sur des causes et pas sur une impression. **Aucune modification n'a été faite** — c'était la consigne.
>
> Rappel de méthode : jsdom n'a pas de moteur de mise en page (KR-060). Aucun test du dépôt ne voit un débordement. Ce qui suit est une lecture de code, pas une mesure sur appareil.

---

## 1 · Le mécanisme, en une phrase

`CoquilleEcran.module.css` pose sur chaque écran :

```css
.ecran { height: 100%; overflow: hidden; }
```

**`overflow: hidden`, pas `scroll`.** Ce qui dépasse n'est donc pas atteignable en faisant défiler : c'est **coupé, et invisible**. C'est le comportement voulu par CA-NAV-7 (« chaque écran tient sur une hauteur »), et c'est aussi ce qui rend le symptôme brutal quand la hauteur ne suffit plus — un bouton n'est pas « plus bas », il **n'est plus là**.

**Cinq écrans sur treize font défiler leur contenu** (`overflow-y: auto` sur leur corps) et sont donc hors de danger :

| Écran | Corps défilant |
|---|---|
| Terminer la séance | `EcranCloture.module.css:30` |
| Production | `EcranProduction.module.css:21` |
| Marchés / Boutiques | `EcranCreneaux.module.css:17` |
| Vacances | `EcranVacances.module.css:25` |
| Catalogue | `EcranCatalogue.module.css:18` |

**Les huit autres coupent** : Accueil, Nouvelle séance, Nouveau créneau, Modifier le créneau, Nouvelle période, Modifier la période, Modèle d'objet, Réglages. C'est là, et seulement là, que le symptôme peut apparaître.

---

## 2 · Ce qui rétrécit la place — indépendant de l'écran

Ces trois causes agissent sur **tous** les écrans à la fois, et expliquent le « c'est aléatoire » mieux que tout le reste : le même écran tient un jour et pas l'autre, sans que le contenu ait bougé.

### 2.1 La hauteur réelle du téléphone n'est pas 874 px

`--size-frame-height: 874px` est une **référence de design**, pas une contrainte : le token n'a **aucun consommateur CSS** dans tout le dépôt (vérifié le 2026-08-28). La chaîne réelle est `html → body → #racine → .enveloppeEcran → .coucheEcran → .ecran`, toute en `height: 100%` — donc **la hauteur du viewport, quelle qu'elle soit**.

| Appareil | Hauteur logique | Écart avec la référence 874 |
|---|---:|---:|
| iPhone 14 Pro / 15 | 852 px | −22 px |
| iPhone 13 / 14 | 844 px | −30 px |
| **iPhone X / XS / 11 Pro** | **812 px** | **−62 px** |
| iPhone SE (2ᵉ–3ᵉ gén.) | 667 px | **−207 px** |

Tous les calculs de tenue d'écran des plans de raffinage ont été faits **contre 874**. Sur un iPhone X, chaque écran a donc 62 px de moins que ce qui a été calculé ; sur un SE, 207 px de moins.

### 2.2 Installée en PWA ou ouverte dans Safari : ce n'est pas la même hauteur

Le manifeste déclare `"display": "standalone"`. Une fois l'app **installée**, la barre d'adresse et la barre d'outils de Safari disparaissent — **~110 px de gagnés**. Ouverte dans un onglet Safari, elles sont là.

**C'est la source la plus probable d'un symptôme « aléatoire »** : le même écran tient depuis l'icône de l'écran d'accueil et déborde depuis un lien ouvert dans Safari. Et la barre d'outils de Safari se rétracte au défilement — sur un écran qui ne défile pas, elle ne se rétracte jamais.

### 2.3 Les zones sûres de l'iPhone ne sont pas gérées

`src/index.html` déclare `viewport-fit=cover`, ce qui étend la page **sous** l'encoche et sous la barre d'accueil. La contrepartie normale est d'utiliser `env(safe-area-inset-*)` dans les marges — **et aucune occurrence de `env(` n'existe dans tout `src/`** (vérifié le 2026-08-28).

Conséquence chiffrée :

- **En haut** : `--inset-screen-top: 44px` vaut par coïncidence la hauteur d'une barre d'état classique. Ça passe — mais sur un iPhone à Dynamic Island (14 Pro et suivants) l'inset réel est de **59 px**, soit 15 px avalés.
- **En bas** : la barre d'accueil réclame **34 px**. Rien ne les réserve. Le dernier élément d'un écran peut donc être **partiellement sous la barre d'accueil** — et un bouton à moitié sous la barre d'accueil est un bouton qui n'accepte pas le tap, parce que le geste système passe devant.

C'est le seul point de cette liste qui n'est **pas** un problème de hauteur totale mais de **hauteur utile**, et c'est aussi le seul qui se corrige sans toucher au contenu.

---

## 3 · Ce qui fait grandir le contenu, écran par écran

Seuls les huit écrans qui coupent sont listés.

### Accueil

| Source | Amplitude | Fichier |
|---|---|---|
| **La zone d'action porte 1, 2 ou 3 séances** (it12) — chaque carte prend `flex: 1`, la zone a un plancher de `--size-hero-min` (196 px) | la zone ne grandit pas, mais chaque carte **rétrécit** — à trois occupants, une carte fait ~65 px et son contenu peut se couper | `EcranAccueil.module.css:121` |
| **Un nom de création long se replie sur plusieurs lignes** — `overflow-wrap: anywhere` sur le grand nom de carte | +1 à 2 lignes par carte | `ActiveSessionCard.module.css:384` |
| **Le bandeau « Échec de l'enregistrement. Réessaie. »** apparaît sur un refus d'écriture | ajout ponctuel | `useBasculesSeance.ts` |
| ~~Le bloc « Les créations les plus courantes »~~ | **retiré le 2026-08-28** : c'était une rangée en `flex-wrap` qui passait à **deux lignes** selon la longueur des noms — donc une hauteur qui changeait avec les données, sans que rien ne le dise | — |

> Le menu d'autocomplétion **ne fait pas grandir l'écran** : il est portalé sur `body` avec `--z-popover`, il se superpose.

### Nouvelle séance

| Source | Amplitude |
|---|---|
| ~~La rangée de pastilles et sa réserve de hauteur~~ | **retirée le 2026-08-28** : elle réservait `--size-touch-min` + `--gap-8` = **52 px en permanence**, occupée ou vide. L'écran les récupère. |
| Le clavier logiciel occulte le bas de l'écran à la saisie | ~300 px au pire (mesure RD31) — c'est ce qui avait fait plafonner le menu à 4 propositions |

### Modèle d'objet

**L'écran le plus exposé, et c'est écrit dans son propre CSS** (`EcranModele.module.css:99` : « `.ecran { overflow: hidden }` coupe le bas de `.contenu`, qui ne défile pas »).

| Source | Amplitude |
|---|---|
| **Trois phrases explicatives conditionnelles** — sous le champ nom, sous les boutons d'action, selon que la création a déjà été fabriquée | la plus longue fait 3 lignes à elle seule |
| **Deux messages de garde-fou** (nom vide, prix ≤ 0, homonyme) | +1 ligne |
| **Le bouton d'action change** (Supprimer / Archiver) selon l'historique | hauteur identique |

### Nouveau créneau · Modifier le créneau

| Source | Amplitude |
|---|---|
| Message de garde-fou (« La fin doit suivre le début ») | +1 ligne |
| Le bloc « Durée comptée » n'apparaît qu'une fois les deux heures saisies | +~55 px |
| En **édition** seulement : le bouton « Supprimer ce créneau » au pied | +~58 px |

### Nouvelle période · Modifier la période

| Source | Amplitude |
|---|---|
| Message de garde-fou (trois messages possibles) | +1 ligne |
| En **édition** seulement : « Supprimer cette période » au pied | +~58 px (calcul du plan `vacances-it1` : 547 px en création, **605 px en édition**) |

> Ce plan avait conclu à 269 px de marge **contre 874**. Contre 812 (iPhone X), la marge tombe à 207 px ; contre 667 (SE), à 62 px.

### Réglages

Un seul champ, un texte explicatif de 2 lignes. Aucune source de croissance. Cet écran ne peut pas déborder.

---

## 4 · Ce que ça donne, classé par probabilité

1. **L'app ouverte dans Safari plutôt qu'installée** (§ 2.2) — ~110 px, et c'est le seul facteur qui varie d'une ouverture à l'autre sans que rien change à l'écran. **La première chose à vérifier** quand ça arrive : y a-t-il une barre d'adresse en haut ?
2. **Un appareil plus petit que la référence** (§ 2.1) — constant pour un téléphone donné, donc pas « aléatoire », mais il rogne la marge de tous les autres facteurs.
3. **La barre d'accueil qui mange 34 px en bas** (§ 2.3) — constant, invisible, et il frappe précisément l'élément le plus bas, qui est presque toujours un bouton.
4. **Modèle d'objet avec ses phrases conditionnelles** (§ 3) — dépend de la création ouverte, donc **réellement variable**.
5. **Un formulaire en édition plutôt qu'en création** (§ 3) — +58 px, dépend de comment on est arrivé sur l'écran.

**Les deux sources retirées aujourd'hui** (les deux rangées de pastilles) valaient 52 px garantis sur Nouvelle séance et une hauteur variable sur l'Accueil. Ce n'était pas la cause principale, mais c'en était une — et c'est la seule qui dépendait de la **longueur des noms de créations**.

---

## 5 · Ce qu'il faudrait pour trancher

Ce document liste des causes ; il n'en mesure aucune. Pour décider entre « figer un cadre » et « corriger les zones sûres », il faut trois informations que seul un usage réel donne :

1. **Quel appareil**, et **installé ou dans Safari** ?
2. **Quel écran** déborde — un des huit qui coupent, ou un des cinq qui défilent (auquel cas ce n'est pas un débordement mais autre chose) ?
3. **Qu'est-ce qui manque** en bas — un bouton entier, ou une moitié de bouton ?

La troisième question départage à elle seule : **une moitié de bouton, c'est la barre d'accueil** (§ 2.3, correction sans risque) ; **un bouton entier, c'est la hauteur** (§ 2.1 / 2.2, correction qui touche tous les écrans).
