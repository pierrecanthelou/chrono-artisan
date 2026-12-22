# Revue d'itération — `autre` · itération 2

> Plan : `.claude/raffinage/autre-it2.plan.md` (`VALIDÉ`, porte 2 le 2026-09-04) · Exécution : **séquentielle**, 2 lots · Livrée le `2026-09-04`

## En une ligne

**L'artisane retire l'ajustement d'une journée et retrouve son temps mesuré** — le retrait existait sous le capot depuis it1, testé et prouvé n'effacer aucune minute chronométrée ; il n'avait pas de bouton. Il en a un.

`autre` passe à **2/2** et se ferme.

## Porte de qualité

`format 0 · tsc 0 (2 tsconfig) · eslint 0 · jest 117/117 suites, 1867/1867 tests`

Base it1 : 117 suites / 1857 tests → **+10 tests, aucune suite neuve, aucun test existant modifié ni supprimé**. Portes rejouées **une seconde fois par la QA en mode B**, contexte neuf, sans croire aucun compte rendu.

**Score de mutation : non requis — vérifié sur la liste `mutate`, pas déduit.** Diff vide sur `stryker.config.json`, aucun fichier touché n'y figure. Le seul candidat plausible, `lectures.ts`, n'y est pas et ne doit pas y entrer : lecture de persistance, pas arithmétique pure.

## Critères d'acceptation

| # | Statut | Preuve |
|---|---|---|
| 1 · retirer + confirmer restitue le mesuré | **VÉRIFIÉ** | `EcranTempsAutre.test.tsx :: retirer puis confirmer restitue le temps mesure sur la ligne` — `ajusterAutreDuJour('2026-08-03', null)`, pastille disparue |
| 2 · annuler n'écrit rien | **VÉRIFIÉ** | même fichier `:: annuler le dialogue n ecrit rien…` — les **trois** chemins (voile, `Échap`, bouton), service jamais appelé |
| 3 · « Autre » en cours → refus | **VÉRIFIÉ APRÈS CORRECTION** | Le bouton est désormais interrogé **par son nom de refus** (`getByRole`), et l'ancien nom vérifié absent ; `userEvent.click` **réel**, `onRetirer` non appelée. La preuve d'origine était **vacante** — voir BUG-136/137 |
| 4 · double clic → un seul appel | **VÉRIFIÉ** | `EcranTempsAutre.test.tsx :: deux clics avant resolution…` — verrou `useRef` posé avant l'`await`, relâché en `finally` (KR-009) |
| 5 · plancher `--size-row-min` | **VÉRIFIÉ + sabordé** | QA a retiré la déclaration : 1 test rouge sur 8, remis en état |
| 6 · 30 h persistées, repli sans écrêtage | **VÉRIFIÉ + sabordé** | QA a réintroduit `Math.min(…, 86_340_000)` : rouge, `Expected 108000000, Received 86340000` (KR-069) |
| 7 · champ vidé, restauration au blur | **VÉRIFIÉ** | `ChampDureeHHMM.test.tsx :: un champ vide reaffiche sa derniere valeur…` — écrit sur le nœud DOM, jamais un état React, `onValider` non appelée |
| 8 · façade sous 800 l., 0 importateur touché | **VÉRIFIÉ** | `SeanceService.ts` **800 → 325 l.** ; type et fabrique **byte-identiques** à `HEAD` hors commentaires (comparaison programmatique QA) ; aucun des **83** importateurs dans le diff |

**Sabordages : 2 rejoués par un tiers** (5 et 6, par la QA), **3 déclarés par l'ouvrier qui a écrit le test**. La distinction est faite exprès : un sabordage vérifié par son propre auteur vaut moins qu'un sabordage rejoué.

## Ce que personne n'a vérifié — à ne jamais compter vert parce que jest l'est

- **CA-LST-7 comme mesure de rendu.** « Le test lit le texte du module CSS, pas une hauteur de boîte — jsdom n'en calcule aucune (KR-060). Il échoue si la déclaration est retirée ou change de token ; il ne peut pas détecter une règle plus spécifique qui l'annulerait ailleurs dans la cascade. »
- **Le contraste réel de `--color-alert-strong`** : jsdom ne calcule aucune teinte. Le test prouve l'absence du token interdit et la présence du bon nom, jamais le ratio 4,5:1.
- **La tenue de l'écran en une hauteur** après ajout du bouton — appareil seulement, par l'utilisatrice.
- **La mécanique du contrôle natif `<input type="time">`** : jsdom ne le fournit pas, et le re-rendu contrôlé de React remet déjà la valeur dès `change`. Le test **pose le décalage à la main** et prouve la remise en phase au blur, pas la mécanique qui la rend nécessaire.

## Diff par lot

**Lot 1 `contrat-facade`** (`dev-contrat`, seul et en premier) — `src/brain/seance/serviceContrat.ts` (neuf, 550 l.) · `src/brain/SeanceService.ts` (800 → 325) · `src/brain/components/ChampDureeHHMM.tsx` · `src/brain/tests/ChampDureeHHMM.test.tsx` · `src/brain/tests/SeanceService.ajustement-autre.test.ts` · `src/features/cloture/tests/BlocJournees.test.tsx` **(diff nul, propriété déclarée — confirmé, pas seulement affirmé)**.

**Lot 2 `retrait-ajustement`** (`dev-lot`, après porte verte) — `LigneJourAutre.tsx` · `LigneJourAutre.module.css` · `EcranTempsAutre.tsx` · `EcranTempsAutre.module.css` **(diff nul — aucun style neuf n'y était nécessaire, le bouton vit dans le module de la ligne)** · `LigneJourAutre.test.tsx` · `EcranTempsAutre.test.tsx`.

**Conforme aux deux listes du plan, aucun fichier hors périmètre** — contrôlé deux fois, par l'orchestrateur puis par la QA.

## Valeurs métier livrées

**Aucune valeur nouvelle.** Aucun registre touché, aucune entrée de table dorée, `stryker.config.json` intact. Les valeurs engagées étaient déjà épinglées :

| Valeur | Section source | Épinglée |
|---|---|---|
| Le retrait rend la valeur **mesurée**, à la minute | doc de critères **§ 3 bis, CA-AUT-3** | `SeanceService.ajustement-autre.test.ts` — **livré à it1** |
| Un ajustement n'efface **aucun** intervalle | doc **§ 3 bis, CA-AUT-3** | idem, **livré à it1** |
| Le refus « Autre en cours » vaut **aussi au retrait** | doc **§ 3 bis, CA-AUT-6** | idem, **livré à it1** ; le niveau composant manquait, il est là |
| Plancher de ligne **56 px déclaré** | doc **§ 5, CA-LST-7** | `LigneJourAutre.test.tsx` (écrit ici) |
| Durée `> 23:59` **acceptée en lecture**, repliée au rendu | `lectures.ts`, doctrine **KR-069** | `ChampDureeHHMM.test.tsx` + test contrat (écrits ici) |

## Ce qui a été refusé — ce qu'un diff ne dit pas

| # | Refusé | Motif |
|---|---|---|
| 1 | **Le balayage** pour supprimer, comme les autres listes | Porté par le PM, tranché **contre** sur une démonstration vérifiée : `LigneBalayable.handleFocus` (l. 183-197) révèle sur **tout focus clavier**, donc tabuler dans le champ h:mm ferait glisser la ligne pendant la saisie ; la parade rend le champ **inatteignable au clavier**. **Confirmé par l'utilisatrice le 2026-09-04** — dissidence close. |
| 2 | CA-LST-3/4 appliqués à cette 5ᵉ liste | Le doc § 5 en nomme quatre, et en **exempte** déjà le catalogue. |
| 3 | Borner `dureeAjustementLisible` à `23:59` | Effacerait du temps que l'artisane a posé et rendrait le repli KR-069 inatteignable — code et test morts. |
| 4 | Retrait par **vidage du champ** | Primitive partagée avec `cloture`, et une suppression sans confirmation viole § *Dangerous Actions*. |
| 6 | Composant `DialogueRetraitAjustement` | Un wrapper à un seul appelant est une dette. Deux fichiers de moins. |
| 8 | Pastille `Ajusté` passée au barème atténué | Restylage **non annoncé** ; l'atténué est le barème du garde-fou, jamais celui d'un état. |
| 14 | Deux faits du Tech Lead | **Faux, mesurés** : le shim `PointerEvent` existe dans `jest.setup.ts`, et `JourneeAutre` expose bien `mesureMs`. |

## Ce qui a été reporté

**Nº 9 — la dette de gabarit de `ChampDureeHHMM`** (44/14 contre 52/16) → `open_questions` de la spec. Arbitrage utilisatrice, hors PATCH. **Réouverture : à la prochaine itération qui touche `ChampDureeHHMM` ou `cloture`.**

## Écarts assumés

1. **`BoutonActionDangereuse` n'est pas utilisé**, bien que listé au « Consomme » du lot 2. Le composant **monte son propre `DialogueConfirmation` par instance** — avec une ligne par jour ajusté, ça aurait donné N dialogues montés en même temps, contre le point non négociable « `EcranTempsAutre` porte **un seul** `DialogueConfirmation` ». **Le plan se contredit entre son § 4/§ 5 et son point non négociable** ; l'ouvrier a suivi la règle la plus spécifique. QA : bon arbitrage. `LigneJourAutre` rend un `<button>` qui notifie l'intention, l'écran possède le dialogue et l'appel au service.
2. **Deux docblocs restaurés sur « trois comprimés » annoncés.** `git show dca1c7a` n'en prouve que deux (en-tête de fichier, `cumulDuJour`) ; les deux autres candidats ont été **écrits neufs** à it1, sans version antérieure plus longue. Les gonfler aurait été écrire de la prose sous couvert de restauration. Vérifié par la QA, texte pour texte.
3. **Une assertion envisagée a été retirée parce qu'elle était fausse** : « une saisie valide encore en vol n'est pas rembobinée au blur ». Le rendu contrôlé de React rembobine déjà le nœud dès `change` quand `valeurMs` ne bouge pas — le comportement n'appartient pas au composant. À ne pas re-proposer.

**Aucun blocage non résolu.**

## Revue de PR — un tour, quatre constats, tous corrigés

**Deux** tours de `REQUEST_CHANGES`. Ce que la QA en mode B n'avait pas pu voir : elle vérifie qu'un test **passe**, pas qu'il **puisse échouer**, ni qu'un critère dise vrai de l'arbre d'accessibilité. Le second tour a porté sur un correctif du premier — et sur une **justification fausse que j'avais écrite** (voir BUG-139).

| | Constat | Correctif |
|---|---|---|
| **BUG-136** `major` | Le bouton désactivé gardait « Retirer l'ajustement » pour nom accessible : au clavier, `Entrée` ne faisait rien et **rien ne disait pourquoi**. CA-FRM-1 exige que le contrôle refusé nomme le manque. **Récidive de BUG-129**, sur cette feature même. | Le nom accessible **devient** le manque quand « Autre » tourne — même mécanique que `BoutonValidationGuarde`, même constante, aucun second littéral. |
| **BUG-137** `major` | **La preuve du critère 3 était vacante** : `getByText` du message passait grâce au `<span>` de `ChampDureeHHMM` et serait resté vert sans le bouton. Le CHANGELOG affirmait déjà « le bouton s'atténue **et nomme ce qui manque** ». | Requête de **rôle portant le nom**, plus l'assertion que l'ancien nom a disparu. |
| **BUG-138** `minor` | Deux `queryByRole('textbox')` **incapables de rougir** — dans les fichiers du lot 2, sur le fait que ce même lot versait à KR-060. | `document.querySelector('input[type="time"]')` ajouté aux deux sites, avec le commentaire qui dit laquelle des deux assertions prouve. |
| **BUG-139** `minor` | Après un retrait réussi, **le focus retombait sur `<body>`** : le rafraîchissement démonte la croix avant que le dialogue ne rende le focus à son déclencheur. | **NON CORRIGÉ — parade tentée, mesurée, retirée.** Voir ci-dessous. |

### BUG-139 — le seul constat non refermé, et pourquoi

Pris au départ malgré l'autorisation de le décliner : c'est une action destructive, et `vacances` a tranché la restitution de focus pour ce geste exact. La parade a été écrite (un `useEffect` réagissant à la liste + `focaliserSortieAccessible`, la primitive que trois écrans partagent), **puis retirée après mesure**.

**Ce que la sonde a montré, deux fois** : au moment où l'effet passif tourne, le focus est encore sur le bouton « Retirer » **du dialogue** — le retrait de ce nœud du DOM survit à l'effet — et la fermeture du dialogue fusionne avec le rafraîchissement sous l'auto-batching de React 18, **y compris en lançant le rafraîchissement sans l'attendre**. La garde `activeElement === body` n'est donc jamais vraie au seul instant où l'effet s'exécute.

**Une parade qui ne part jamais est pire que pas de parade** : elle fait croire à une garantie. Retirée, et le défaut est écrit tel quel.

**Ce que la deuxième revue a corrigé au passage, et qui comptait plus que la parade** : la première rédaction de BUG-139 déclarait le test « vérifiable seulement sur appareil, jsdom ne joue pas le cycle Radix ». **C'était faux** — `EcranVacances.test.tsx` joue ce scénario au vert. Le test a donc été écrit ; c'est lui qui a permis de mesurer l'échec de la parade, et il reste réutilisable tel quel le jour du correctif. Une justification fausse dans un journal de défauts est le mode de panne que ce journal existe pour empêcher.

**Deux directions restent ouvertes, aucune dans le périmètre d'it2** : *(a)* `DialogueConfirmation` (`brain/`) apprend à nommer un repli de focus quand son déclencheur est détruit par l'action confirmée — changement de contrat, le lot contrat est clos ; *(b)* l'écran ferme le dialogue **avant** de rafraîchir, ordre de `vacances` it3, ce qui sort la fermeture du `finally` et touche la garde KR-009. **Le choix appartient au comité.**

Une observation du relecteur qui n'est pas un constat, portée ici pour le comité : `serviceContrat.ts` fait 550 lignes dont ~95 % de docblocs pour 23 méthodes. Il atteindra le bloqueur de 800 à deux ou trois méthodes près, et **il n'y a pas de coupe suivante sur cet axe** — un type est une déclaration, il ne se scinde pas. Le seuil borne une complexité ; ici il mesure de la prose.

## `RETOUR-COMITÉ`

**Quatre choses que ce découpage a apprises, toutes de la même famille : un chiffre du dossier de cadrage qu'aucun instrument ne relit.**

1. **Le dossier a fait croire à quatre listes balayantes.** Le doc § 5 l.105 en écrit **trois**, plus une exception nommée pour le catalogue. L'arbitrage nº 1 — le seul point remonté à l'utilisatrice — a failli se jouer sur ce chiffre, et l'encadré du plan le portait encore au moment de la porte 2. Corrigé dans le plan. **Un chiffre cité dans un dossier de cadrage doit porter sa ligne de source**, comme les valeurs métier le font déjà.
2. **« 61 importateurs » était faux : ils sont 83.** La commande du plan (`grep -rl "brain/SeanceService"`) comptait le fichier lui-même et ratait les 24 imports internes à `brain/`. Le docbloc porte désormais le nombre **et la commande qui le remesure** — un nombre sans sa commande rouille en silence.
3. **Le plan s'est contredit** entre son tableau « Consomme » et son point non négociable (écart 1 ci-dessus). Les deux sections sont écrites par des rôles différents et **rien ne les recoupe** ; ici c'est l'ouvrier qui a arbitré, ce qui n'est pas son poste.
4. **`queryByRole('textbox')` ne prouve rien sur un `<input type="time">`** — il n'a jamais ce rôle. Un test d'absence écrit ainsi est vert quel que soit le code. **Versé à KR-060**, l'entrée qui liste les cécités de jsdom.

**Compte d'agents : 12 sur un plafond de 12** — 4 au tour 1, 4 au tour 2, `dev-contrat`, `dev-lot`, `qa` mode B. **`integrateur` non lancé, délibérément** : en séquentiel sans worktree il n'avait rien à fusionner, et le contrôle de propriété + la porte globale sont deux commandes déterministes que l'orchestrateur a passées lui-même. — 4 au tour 1, 4 au tour 2, `dev-contrat`, `dev-lot`, `qa` mode B, revue de PR `tech-lead`. L'itération finit **au plafond exact**, là où le plan en annonçait **au moins 13**. L'agent économisé est exactement celui qui n'apportait aucun jugement — et le tour de PR, lui, a rendu quatre constats dont deux `major` : c'est le poste qu'il ne fallait pas couper.
