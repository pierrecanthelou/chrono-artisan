# Tour 2 — UX — cadrage `autre`

## RÉPONSE AUX OBJECTIONS

1. **Tech Lead — champ seul contre ligne entière.** Je **retire** ma proposition de promotion de `BlocJournees` : le champ seul (`ChampDureeHHMM`) suffit en `brain/components/`, la **ligne** (libellé du jour, gouttière, badge) n'a pas besoin de monter — `cloture` et `autre` composent chacun leur propre ligne autour du même champ promu, la fidélité tenant dans mon contrat d'annexe, pas dans un composant partagé. Coût : zéro import inter-features, un contrat visuel dupliqué mais court (une ligne CSS).
2. **Tech Lead — C3, cumul figé.** Quand `autreImposeMs !== null`, l'Accueil affiche un badge « **Ajusté** » (fond `--color-secondary`, texte ink) accolé à `{{ todayTotal }}`, **remplaçant le point d'activité** — un cumul figé se lit alors comme un état choisi, pas comme une panne. Cible ≥ 44 px ; il double comme entrée contextuelle (point 3).
3. **PM — l'Accueil sans marge.** Confirmé sur le rendu (l.175-226) : la colonne active est pleine à 741 px, aucune marge pour un bouton empilé de plus. Le chemin contextuel ne peut **pas** être un nouveau bouton pleine largeur — il s'accroche à un élément existant, **sans coût de hauteur** : le **header `{{ todayTotal }}`** (déjà présent, l.177) devient tappable et route vers l'écran de la liste des jours. **Rien n'est retiré.**
4. **Le jour.** Un **écran neuf**, route dédiée, **non listé au menu** (CA-NAV-2 intact) : liste antichronologique des `JournéeTravail` (CA-LST-1/2/5/6/7), chaque ligne = libellé du jour + `ChampDureeHHMM`. Détail en annexe.

## MES OBJECTIONS

- **Extraction de `BlocJournees`** : **RETIRÉE** — le champ seul suffit, motif ci-dessus.
- **Écran porteur / accès depuis l'Accueil** : **RETIRÉE** — résolue par le header tappable.
- **Signal du cumul figé** : **MAINTENUE** — le badge est une **exigence de contrat**, pas une option laissée à l'essaim.
- **Tenue en une hauteur de l'écran neuf** : **DURCIE EN VETO** si un état (vide, focus clavier) le fait déborder — chiffré en annexe.

## ANNEXE — contrat de design révisé

### Écran 1 — Accueil (modifié, minimal)

- Le header ligne 1 (`Mardi 4 août` / `{{ todayTotal }}`) devient un `<button>` tappable → route de l'écran des jours. Cible ≥ 44 × 44 (`min-height: 44px` sur le conteneur du bloc texte).
- Si `autreImposeMs !== null` pour le jour courant : **badge pilule** à droite du total — `background: var(--color-secondary)`, `color: var(--color-ink)`, texte « Ajusté », Jost 500 11 px, `padding: 4px 10px`, `border-radius: 999px`. **Remplace** le point d'activité (`homeDotAnim`) tant que l'ajustement tient — jamais les deux ensemble (règle sémantique, § 10).
- Aucun autre changement : les trois boutons empilés (séance, Terminer, Autre) restent identiques.

### Écran 2 — « Temps Autre par jour » (nouveau, hors CA-NAV-2)

- `CoquilleEcran` standard, titre « Temps Autre par jour » (CA-NAV-5), **une seule sortie** retour (CA-NAV-4).
- Liste **antichronologique** (CA-LST-1), 30 derniers jours portant une entrée (`JournéeTravail` ou intervalle « Autre »), `--size-row-min` 56 px (CA-LST-7).
- Ligne : `Jeudi 30 juillet` (Jost 500 15 px, ink) à gauche · `ChampDureeHHMM` à droite (52 px, `--size-input`) · badge « Ajusté » si `autreImposeMs !== null`, sinon rien. Ligne entière actionnable ≥ 44 px, **clic et clavier** (CA-LST-2).
- **État vide** (aucun jour avec « Autre ») : une **ligne d'amorce non désactivée** — le jour courant, champ vide avec placeholder `00:00`, libellé « Ajouter un temps Autre à aujourd'hui » (CA-LST-6, jamais un vide muet).
- **Édition = action dangereuse** (elle remplace une valeur mesurée) → `DialogueConfirmation` existant : titre « Remplacer le temps Autre du [jour] », corps « [valeur mesurée] devient [valeur saisie] — les créneaux chronométrés ne sont pas supprimés », bouton de confirmation en `--color-secondary` (**remplacement**, pas destruction — donc pas le flame), « Annuler » nommé.
- **Retrait** (poser `null`) : ligne « Retirer l'ajustement » sous le champ quand un ajustement est actif, en `--color-flame`, même dialogue, bouton de confirmation flame.
- **Clavier** : `ChampDureeHHMM` natif `<input type="time">`, `step=60`, borne `23:59` (KR-069) ; Entrée valide, Échap annule la saisie en cours.
- **Libellé de jour long** : troncature `text-overflow: ellipsis`, jamais de retour à la ligne (romprait les 56 px).
- **Tenue en hauteur** : liste défilante dans son propre conteneur (`overflow-y: auto`) ; en-tête + zone de liste = `CoquilleEcran` standard, déjà vérifié une-hauteur sur les écrans-liste (Marché / Boutique, Vacances). Ce n'est pas un écran plein comme l'Accueil : le défilement de liste est le motif attendu ici — **CA-NAV-7 vise l'écran, CA-NAV-8 la liste**.

## VERDICT

**Recevable sous réserve** : le badge « Ajusté » et le header tappable de l'Accueil sont **obligatoires au lot d'it1**, pas repoussés en itération de durcissement — c'est la seule chose qui rende C3 lisible pour l'artisane dès la première démo.
