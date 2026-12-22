# Tour 2 — `ux-designer` · `autre` it2

**RISQUE** — Que je m'accroche à `LigneBalayable` par cohérence avec mon tour 1 plutôt que sur l'argument qui reste debout. Le fait mesuré casse l'argument d'outillage du Tech Lead (le shim `PointerEvent` existe, `LigneBalayable.test.tsx` le prouve à 19 tests) — mais son **second** argument, la concurrence pointeur/focus avec l'`<input type="time">` (KR-039), n'est réfuté par personne, moi comprise.

**RÉPONSE NOMMÉE — Tech Lead (point 1) et PM.** **Je retire `LigneBalayable` de mon annexe.** Le doc § 5 borne le balayage à quatre listes dont l'affordance est un `<button>` plein ; ici la ligne porte un contrôle de saisie natif, et faire cohabiter un balayage horizontal avec la manipulation d'un `<input type="time">` (glissé sur la roue d'heure en mobile) est une **collision d'interaction**, pas un détail technique. **Bouton « Retirer » en ligne**, rendu seulement si `autreImposeMs !== null`. **CA-LST-3/4 hors périmètre pour cette 5ᵉ liste.**

**RÉPONSE NOMMÉE — PM (O1).** Pas de bouton de soumission : d'accord, ce n'est pas la faute. Mais un champ vidé sans retour visible **est** une faute de design. Je tranche : ce n'est **pas** un retrait déguisé (le Tech Lead a raison de le vetoter comme action dangereuse), c'est un **renoncement de saisie** — le champ revient silencieusement à sa dernière valeur valide à la perte de focus, sans dialogue ni bouton. Un champ vide est un état transitoire, jamais un état affiché.

**RÉPONSE NOMMÉE — QA (O7).** J'accepte la preuve de déclaration source comme suffisante *dans ce projet* — jsdom ne rend pas de hauteur (KR-060), c'est la meilleure preuve disponible, **à condition d'être nommée honnêtement dans la DoD**. Pas de veto.

**PROPOSITION** — Textes du dialogue **fusionnés** : titre et bouton du Tech Lead ; corps enrichi de la valeur mesurée (`mesureMs` existe, vérifié), parce que « décrire ce qui va se passer » est la fonction du corps d'un dialogue de confirmation.

**VERDICT** — **recevable sous réserve.** Mes objections de tour 1 : `LigneBalayable` et CA-LST-3/4 → **retirées** (KR-039, non réfuté). Plancher CA-LST-7 au sens « preuve de déclaration » → **maintenue**. **Nouvelle exigence, durcie en veto potentiel** : le champ vidé ne doit **jamais** rester vide à l'écran après blur.

---

## ANNEXE — contrat de design définitif

### Composants
- `LigneJourAutre` (modifiée) — **plus de `LigneBalayable`**.
- `DialogueRetraitAjustement` (neuf) — calque `DialogueConfirmation` + `BoutonActionDangereuse`, verrou KR-009.

### Disposition de la ligne (402 px, plancher `--size-row-min` 56 px)
Gauche → droite, un seul conteneur `.ligne` :

1. **Libellé jour** — `--font-body`, `--weight-regular`, `--text-13`, `--color-ink`, ellipsis. *(Inchangé depuis it1.)*
2. **Pastille `Ajusté`** — visible si `autreImposeMs !== null`.
   > **CORRECTION DE FAIT — orchestrateur.** L'annexe proposait `--color-attenuated-surface` / `--color-text-attenuated`. **C'est un changement non annoncé** : it1 a livré `--color-secondary` / `--color-text-on-secondary` (`LigneJourAutre.module.css`, calqué sur `BlocCumulJour`). **La pastille ne bouge pas** — l'itération n'a aucun mandat pour la restyler, et l'atténué est le barème du garde-fou, pas celui d'un état.
3. **Bouton « Retirer »** — visible **uniquement** si `autreImposeMs !== null` (même condition que la pastille : ils apparaissent et disparaissent ensemble). Icône seule (×), `aria-label="Retirer l'ajustement"`, cible **≥ 44 × 44** (`--size-touch-min`), fond transparent au repos, icône `--color-alert-strong` (jamais `--color-alert` brut, KR-016/020). **Toujours visible dès que la ligne est ajustée — pas de hover-reveal** : produit mobile d'abord, et une icône de cette taille n'a pas d'équivalent tactile fiable au survol.
4. **`ChampDureeHHMM`** — inchangé.

**Ce qui cède en largeur** : le libellé jour est le seul élément élastique (ellipsis). Jamais le champ, jamais le bouton.

### États
| État | Rendu |
|---|---|
| Défaut (non ajusté) | libellé + champ affichant la durée **mesurée**. Ni pastille, ni bouton. |
| Ajusté | libellé + pastille + bouton « Retirer » + champ à la valeur imposée. |
| « Autre » en cours ce jour (`autreEnCours`) | bouton « Retirer » **rendu mais atténué** (`--color-attenuated-surface` / `--color-text-attenuated`), `aria-disabled="true"`, **clic réel sans effet** — même motif CA-FRM-1 que la pose (KR-017 : cliquer pour de vrai, jamais un contrôle sur l'attribut). |
| Champ vidé (saisie transitoire) | à la perte de focus sans valeur valide, le champ **réaffiche silencieusement sa dernière valeur**. Aucun dialogue, aucune écriture, aucun vide affiché. |
| Aucune journée | texte d'it1, inchangé. |

### Dialogue `DialogueRetraitAjustement`
- **Titre** : `Retirer l'ajustement ?`
- **Corps** : `Ce jour retrouvera son temps mesuré (${duree}). Aucun temps chronométré n'est effacé.`
  > `MANQUE — nom du helper de formatage court` **résolu par l'orchestrateur** : `formaterDureeHeuresMinutes` (`brain/utils/temps.ts` l. 530) rend exactement « 20 min » et « 1 h 30 ». `${duree} = formaterDureeHeuresMinutes(journee.mesureMs)`. Aucun format à réinventer.
- **Annuler** : `Annuler` · **Confirmer** : `Retirer` (`BoutonActionDangereuse`, `--color-alert-strong`).
- Ouverture au clic du bouton ; fermeture par `Échap`, `Annuler` ou clic hors dialogue — **aucune écriture** dans les trois cas. Focus trap Radix, **focus initial sur `Annuler`**, jamais sur l'action destructive.
- Verrou KR-009 : deux clics avant résolution → **un seul** appel.

### Clavier
Bouton « Retirer » atteignable au `Tab`, `Entrée`/`Espace` ouvre le **dialogue** (jamais le retrait direct). Dialogue : `Tab` piégé, `Échap` = Annuler. `ChampDureeHHMM` : comportement natif inchangé.

### Tenue en hauteur
Aucun ajout : le bouton occupe une largeur déjà réservée dans la ligne, le dialogue est une couche modale hors flux. Écran inchangé.
