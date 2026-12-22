# Dossier de cadrage — `autre` · itération 2

*Ce dossier + `CLAUDE.md` + la skill + **6 fichiers de code au plus**. Un trou → `MANQUE — <quoi>`, vous statuez sans.*

## 1 — But et démo

`goal` : « L'artisane retire un ajustement et retrouve le temps mesuré. Un lot feature : l'action de retrait sur la ligne, son dialogue de confirmation, les états vides, le garde-fou CA-FRM-1 complet sur la saisie, la garde de rendu KR-069 sur une valeur persistée hors barème, le plancher de ligne CA-LST-7. » **Les volets de durcissement sont à re-mesurer contre le § 6 : plusieurs sont déjà livrés.**

**Phrase de démo** : « À la fin, **L'artisane retire l'ajustement d'une journée pour retrouver son temps mesuré.** »

Dernière itération (`n = 2`). It1 a livré l'écran, la liste sans borne, la **pose** en h:mm, la pastille `Ajusté`, le refus CA-AUT-6 à la pose.

## 2 — Critères, mot pour mot

| id | énoncé | méthode de QA |
|---|---|---|
| **CA-AUT-3** | Un ajustement **n'efface aucun** intervalle chronométré ; le retrait rend la valeur mesurée, à la minute. | Poser puis retirer : total identique à l'initial, `autre/<jour>/*` inchangé clé pour clé. |
| **CA-AUT-6** | Poser un ajustement sur un jour dont l'« Autre » **tourne** est refusé, au motif nommé, selon le motif unique de garde-fou CA-FRM-1. | « Autre » démarré, tenter l'ajustement de son jour : refusé, le libellé nomme le manque, aucune écriture. |
| **CA-FRM-1** | **Motif unique de garde-fou** : bouton atténué, libellé qui nomme le premier manque, champ fautif signalé après tentative, aucune navigation tant que la saisie est invalide. | Appliqué à l'identique aux trois formulaires. Toute divergence est un défaut. |
| **CA-LST-7** | Une ligne de liste déclare un **plancher de hauteur explicite** de 56 px. Sa hauteur ne doit jamais dépendre de son seul contenu… | Vérifier que le plancher est déclaré, pas obtenu par accident : **le retirer doit faire échouer le test**. |

- **CA-LST-3** — « Le balayage vers la gauche révèle l'action de suppression, sans la déclencher. » *QA : révéler puis relâcher ne supprime rien ; l'action reste sous confirmation.*
- **CA-LST-4** — « Un balayage **ne navigue jamais** : le geste qui révèle ne doit pas aussi ouvrir la ligne. » *QA : balayer → relâcher → écran inchangé ; un clic simple ouvre.*

Non régressés : CA-AUT-1, CA-AUT-5, CA-LST-1/2, CA-LST-6, CA-NAV-8, CA-A11Y-2, CA-TEC-4.

*Doc § 5 : « Les quatre listes — production, créneaux, périodes, catalogue — … **à la seule exception du balayage** ». « Temps « Autre » » est une **cinquième** liste : dire si CA-LST-3/4 s'y appliquent **est une décision de cette itération**.*

## 3 — Risques connus applicables
- **KR-009** — double soumission : verrou `useRef` avant l'`await`, relâché en `finally`.
- **KR-016/020** — `DialogueConfirmation` : `--color-alert` brut sous 4,5:1 → `--color-alert-strong`.
- **KR-017** — `aria-disabled` reste cliquable en RTL : clic réel, absence d'appel.
- **KR-019/015** — CÂBLÉ : un contrat qui franchit **800 lignes** part en fichier neuf.
- **KR-039** — `LigneBalayable` se révèle sur un `focus()` externe : neutraliser `idLigneRevelee` au tick du focus.
- **KR-060 · KR-062** — jsdom ne voit **ni hauteur**, ni teinte, et n'a pas `PointerEvent` ; un SECOND contrôle sur une surface **déjà `<button>`** n'est ni valide ni annonçable.
- **KR-069** — un `<input type="time">` porte une DURÉE : borne `23:59` **structurelle** ; un repli sur `00:00` afficherait du corrompu. **Jamais de `Math.min`** qui répare en silence.
- **KR-001/003 · KR-021 · KR-076** — `chrono/intervalle-actif` jamais touchée ici ; un ajustement **remplace** le cumul du jour (absolu) et **ignore** l'« Autre » en cours.

## 4 — Décisions actées applicables

1. Le retrait a **déjà son contrat livré et testé unitairement** : `ajusterAutreDuJour(jour, null)` → `{ remove }` atomique. **Aucune signature `brain/` n'est requise par le comportement de cette itération.**
2. Refus CA-AUT-6 **exposé en donnée** (`{ ok: false; motif }`), jamais une levée — aucun `ErrorBoundary` dans `src/` (BUG-100). Une durée hors barème **lève** : erreur d'appelant, pas un état atteignable.
3. `LIBELLE_ETAT_AJUSTE = 'Ajusté'` : export **unique** de `brain/regles.ts`. **Aucun évènement `AppEvents`**. Tri et `retenuMs` **résolus par le service**.
4. Textes validés par l'utilisatrice le 2026-09-02 : titre « Temps « Autre » » · refus « Arrête « Autre » avant d'ajuster ce jour. » · état vide « Pas encore de journée enregistrée — elle apparaît dès ta première séance. ». **Tout texte neuf est à proposer, jamais improvisé en essaim.**
5. Dette ouverte (écart d'it1, **arbitrage utilisatrice attendu**) : `ChampDureeHHMM` livré à `--size-touch-min`/`--radius-inner` au lieu de `--size-input`/`--radius-field` — le plan se contredisait. Un seul gabarit pour les deux écrans.

## 5 — Engagement de la revue d'it1 (à confirmer ou renvoyer)
> « `SeanceService.ts` est à **800 lignes exactement** — conforme, mais à zéro ligne près, et trois docblocs ont été comprimés pour y tenir. **La découpe est le lot 1 `contrat` de l'it2, avant tout changement de comportement**, et les docblocs s'y restaurent. »

## 6 — État réel du code (2026-09-02)
| Fichier | État vis-à-vis du `goal` |
|---|---|
| `features/autre/components/LigneJourAutre.tsx` (58 l.) | **Aucune action de retrait.** Libellé + pastille + `ChampDureeHHMM`. |
| `…/LigneJourAutre.module.css` | `min-height: var(--size-row-min)` **déclaré** — **aucun test ne le tient**. |
| `…/EcranTempsAutre.tsx` + `.module.css` (112 l.) · `useJourneesAutre.ts` · 3 `tests/` · `index.ts` | `handleAjuster` seul, aucun dialogue ; `.ligneVide` livrée ; lecture au montage + `rafraichir()`. **Aucun test de retrait, de plancher, ni de valeur hors barème persistée.** |
| `brain/SeanceService.ts` | **800 lignes — au bloqueur de fusion exactement.** |
| `brain/components/ChampDureeHHMM.tsx` | 3 régimes : `desactive` → atténué ; hors barème → texte + « non ajustable » ; sinon `<input type="time">`. **Un champ vidé ne remonte rien — garde silencieuse.** |
| `brain/seance/ajustementAutre.ts` | `ajusterAutreDuJourImpl` (pose **et** retrait) + `listerJourneesAutreImpl`. |
| `brain/seance/lectures.ts` l.380-389 | `dureeAjustementLisible` écarte non-nombre / non-fini / **négatif** — **PAS** au-delà de `23:59` : une valeur persistée à 30 h remonte jusqu'au rendu, où `ChampDureeHHMM` la replie en texte (KR-069). |
| `brain/components/` | Dispo : `DialogueConfirmation` · `LigneBalayable` (**entièrement contrôlé**, `revele` à l'appelant) · `BoutonActionDangereuse`. |

**Précédents** : `creneaux/…/DialogueSuppressionCreneau.tsx` (verrou KR-009) · `creneaux/…/EcranCreneaux.tsx` (`LigneBalayable`, une ligne ouverte à la fois) · `production/tests/LigneSeance.test.tsx` l.167-175 — **patron CA-LST-7** : lire le `.module.css` et `toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)`.

## 7 — Pour l'UX
- **Canonique** — aucun `data-screen-label` « Autre ». Motif emprunté à **« Marché / Boutique », `Atelier Artisan.dc.html` l.409-431** : la ligne **est un `<button>`** dans un conteneur `position:relative;overflow:hidden`, avec un **bouton de suppression révélé** en absolu, `width:104px`, `#FF4E00` sur `#FBFAF5`. **Différence à ne pas manquer** : `LigneJourAutre` n'est pas un `<button>` — elle contient un `<input type="time">`.
- **Tokens** — aucun neuf. Destructif : **`--color-alert-strong`**, seul à tenir 4,5:1 · atténué CA-FRM-1 : `--color-attenuated-surface`/`--color-text-attenuated` · gabarits : `--size-row-min`, `--size-touch-min`, `--radius-field`, `--radius-inner`, `--radius-pill`, **`--size-swipe-action`** (104, `dimensions.css:85`) **`--font-family-principale` et `--color-flame` n'existent pas.**

## 8 — Question ouverte
`REPORTÉ — propriétaire : non assigné` — cadrage non validé de `sauvegarde`, non suivi par git ; réouverture avant d'entamer une feature.
