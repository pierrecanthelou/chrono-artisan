# Tour 1 — `ux-designer` · `autre` it2

**RISQUE** — Le seul geste réutilisable ici est celui de « Marché / Boutique », où **la ligne entière est un `<button>`**. `LigneJourAutre` contient un `<input type="time">` interactif : envelopper naïvement dans `LigneBalayable` sans distinguer « ligne au repos » (input actif) de « ligne révélée » (input neutralisé) produit un **double contrôle** — exactement ce que KR-060/062 signale comme non annonçable.

**OBJECTION** — Le § 7 du dossier dit « aucun token neuf » mais ne cite pas `--size-swipe-action` (104 px, déjà posé pour `LigneBalayable` / production-it4) : sans le nommer explicitement, l'essaim risque de recopier `104px` en dur dans le CSS de cet écran. *(Vérifié par l'orchestrateur : `dimensions.css:85`, consommé par `LigneBalayable.module.css:69,83`. Le token existe — objection fondée, versée au dossier.)*

**PROPOSITION** — N'envelopper de `LigneBalayable` que les lignes où `journee.autreImposeMs !== null` (rien à retirer = rien à révéler). Le tap sur l'action révélée n'appelle **jamais** `onAjuster` directement : il ouvre `DialogueConfirmation` (ton `destructif`) ; seule la confirmation appelle `onAjuster(jour, null)`.

**VERDICT** — **recevable sous réserve** : le contrat en annexe doit être suivi au mot près, notamment la restriction « balayage seulement si ajustement présent » et les textes exacts.

## ANNEXE — contrat de design

**Composants** — `LigneBalayable` (`brain/components`, `revele`/`onRevelerChange` contrôlés par `EcranTempsAutre`, **une seule ligne ouverte à la fois**, patron `EcranCreneaux`) enveloppant le contenu actuel de `LigneJourAutre` **seulement si** `journee.autreImposeMs !== null`. `DialogueConfirmation` (`brain/components`) monté au niveau `EcranTempsAutre`, **un seul**, ouvert avec le jour ciblé en état local. Pas de composant maison.

**Tokens** — action révélée : largeur/translation `--size-swipe-action` (104 px, `dimensions.css:85`), fond `--color-surface`, texte/icône `--color-alert-strong` (jamais `--color-alert`). Plancher de ligne `--size-row-min` (56 px, déjà en CSS — le tenir par test, cf. `LigneSeance.test.tsx` l.167-175). Cible tactile de l'action ≥ `--size-touch-min` (44 px) sur les deux axes. Garde-fou champ désactivé : `--color-attenuated-surface` / `--color-text-attenuated` (inchangé, pas d'alerte). Dialogue destructif : `ton='destructif'` → `--color-alert-strong` (KR-016/020).

**Textes exacts**

| Emplacement | Texte |
|---|---|
| Action révélée | `Retirer` |
| Titre du dialogue | `Retirer l'ajustement du ${label}` |
| Corps | `Le temps ajusté disparaît et le temps mesuré par le chronomètre reprend sa place, à la minute. Les intervalles chronométrés ne sont pas effacés.` |
| Bouton confirmer | `Retirer` |
| Bouton annuler | `Annuler` |
| Refus (déjà validé) | `Arrête « Autre » avant d'ajuster ce jour.` |

**États** — défaut (input actif, pas de balayage possible sans ajustement) · révélé (input neutralisé visuellement sous la translation, action `Retirer` visible ≥ 44 px) · pressé (`:active`, token existant, aucune valeur en dur) · dialogue ouvert (focus trap Radix, `Échap`/`Annuler` referment sans écrire) · vide (déjà livré ; aucun vide résiduel dans le dialogue — il ne s'ouvre jamais sur un jour sans ajustement).

**Clavier** — `LigneBalayable` reste accessible sans pointeur : l'action `Retirer` est un bouton natif focusable dans le DOM (pas seulement révélé au pointeur), `Entrée`/`Espace` déclenchent le **dialogue**, jamais le retrait direct. `DialogueConfirmation` : focus initial sur `Annuler`, pas sur `Retirer`.

**Tenue en hauteur** — aucun ajout à la ligne au repos : l'action n'existe qu'en translation hors flux (`overflow:hidden` du conteneur). Rien ne cède — label, pastille `Ajusté` et `ChampDureeHHMM` gardent leur gabarit.

**CA-LST-3/4 sur cette 5ᵉ liste** — s'appliquent à l'identique : le balayage révèle sans déclencher, et ne navigue jamais (cette liste n'a de toute façon aucune navigation de ligne).

**Dette § 4.5** — recommande d'aligner `ChampDureeHHMM` sur `--size-input`/`--radius-field` (gabarit de saisie, pas gabarit de cible tactile atténuée). **Ne tranche pas seule** : ça change aussi le rendu de `cloture`, à confirmer par l'utilisatrice avant l'essaim.
