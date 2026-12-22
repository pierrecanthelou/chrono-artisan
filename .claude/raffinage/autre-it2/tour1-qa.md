# Tour 1 — `qa` · `autre` it2

**RISQUE** — Le point de rupture le plus probable est **CA-LST-7** : le seul patron disponible (`production/tests/LigneSeance.test.tsx` l.167-175) prouve qu'une **chaîne est présente dans le `.module.css`**, pas qu'une hauteur de rendu tient. C'est un test « anti-suppression accidentelle du littéral », pas un test de mise en page — jsdom ne peut structurellement pas faire mieux (KR-060). Si la revue le présente comme couvrant l'intégralité du critère (« la hauteur ne dépend jamais du seul contenu »), c'est un **faux vert de portée**.

**OBJECTION 1 — KR-069 : le dossier a posé un faux problème.** Le § 6 présente l'absence de borne `23:59` dans `dureeAjustementLisible` comme un manque à corriger. Le code documente au contraire que c'est **voulu** (`lectures.ts` l.374-378) : l'écriture refuse déjà `> 23:59`, la lecture doit rester fidèle à une valeur restaurée d'une version antérieure — l'écarter ferait *disparaître* du temps que l'artisane a posé — et c'est le régime 2 du rendu (`estDureeRepresentableEnHHMM` → repli texte + « non ajustable ») qui absorbe le cas, jamais un `Math.min`. Le vrai trou n'est pas une garde manquante, c'est l'**absence de test** sur ce chemin déjà conçu. Écrire un test qui attend un écrêtage irait contre la conception documentée. **À corriger dans le dossier, pas dans le code.**

*(Vérifié par l'orchestrateur : docbloc `lectures.ts` l.374-378, mot pour mot. Objection fondée — dossier corrigé, et la question posée au tech-lead au tour 1 était mal cadrée.)*

**OBJECTION 2 — CA-AUT-6 au retrait n'a qu'une preuve d'intention.** Sans test nommé **à deux niveaux**, ce volet reste un critère cité, pas vérifié. Veto potentiel s'il n'entre pas au lot.

**PROPOSITION — tests nommés, par fichier**

*(Chemins rectifiés par l'orchestrateur : il n'existe pas de `src/brain/seance/tests/` ; les tests de `brain/` vivent dans `src/brain/tests/`.)*

1. **CA-LST-7** — garder le patron, mais le **nommer honnêtement dans la définition de fini** : « preuve de déclaration source, pas de rendu ». `src/features/autre/tests/LigneJourAutre.test.tsx` → `it('plancher 56px declare explicitement sur la racine (CA-LST-7)')` : lecture de `LigneJourAutre.module.css`, `toMatch(/min-height:\s*var\(--size-row-min\)\s*;/)` sur le bloc `.ligne`. Niveau **unitaire (fichier source)**, pas composant.

2. **KR-069, deux niveaux**
   - contrat — `src/brain/tests/SeanceService.ajustement-autre.test.ts` → `it('dureeAjustementLisible rend 30h intacte sans borner (KR-069)')` : `30 × 3 600 000` rendu tel quel ; régression `NaN` / négatif / non-fini → `null`.
   - composant — `src/brain/tests/ChampDureeHHMM.test.tsx` → `it('valeur hors bareme 30h se replie en texte non ajustable jamais un input (KR-069)')` : `queryByRole('textbox')` absent, durée formatée affichée (**pas** `23:59`) + `non ajustable`.

3. **CA-AUT-3 retrait** — `src/brain/tests/SeanceService.ajustement-autre.test.ts`, mock `PersistenceService` complet (`get`/`set`/`remove`/`keys`, tous `async`). `it('retrait restitue la valeur mesuree et laisse autre/jour/* inchange cle pour cle (CA-AUT-3)')` : pose → **instantané** de `keys('autre/')` + valeurs → retrait → réassert la valeur mesurée initiale **et** chaque clé `autre/<jour>/*` strictement identique à l'instantané (comparaison clé par clé, pas le seul total affiché).

4. **CA-AUT-6 au retrait, deux niveaux**
   - service — même fichier, `it('retrait refuse quand Autre tourne sur ce jour aucune ecriture (CA-AUT-6)')` : `persistence.set` espionné, **non appelé**, `{ ok: false, motif }` rendu.
   - écran — `src/features/autre/tests/LigneJourAutre.test.tsx` → `it('action de retrait absente quand Autre tourne sur ce jour clic reel sans effet KR-017')` : `userEvent.click` **réel** (pas `fireEvent`), assert service non appelé — jamais un simple contrôle sur `aria-disabled`.

5. **Double soumission KR-009** — fichier du dialogue à créer → `it('deux clics avant resolution ne declenchent qu un appel KR-009')` : `onConfirmer` = promesse différée, deux clics avant résolution, un seul appel.

6. **Cas limites à nommer dans la DoD** — **annulation du dialogue** (fermer sans confirmer → aucune écriture, ligne inchangée : test absent, **à ajouter**) · doublon : sans objet (une clé par jour) · deux chronomètres démarrés : hors périmètre it2 · journée sans entrée : déjà `ligneVide`, à confirmer non régressée plutôt qu'à retester.

7. **Score de mutation** — **aucun** fichier de calcul neuf dans le lot tel que décrit : `dureeAjustementLisible` est un garde-fou de lecture, pas une formule ; `ajusterAutreDuJourImpl` existe déjà et est hors périmètre muté. **Vigilance** : si la découpe de `SeanceService.ts` extrait une fonction de cumul ou d'agrégation vers un fichier neuf, ce fichier **entre dans `mutate`** et doit être mesuré avant clôture (KR-043/064) — la revue recopie score **et** nombre de mutants par fichier, aucun fichier ne recule (± 1 mutant). Si la découpe ne déplace que la machine à états ou le refus CA-AUT-6, elle reste hors périmètre.

**VERDICT** — **recevable sous réserve**, à trois conditions : (a) CA-LST-7 documenté dans la DoD comme preuve de **déclaration source**, pas de rendu ; (b) le cadrage KR-069 corrigé — la borne est tenue **en aval**, elle n'est pas absente ; (c) les tests CA-AUT-3, CA-AUT-6-au-retrait et KR-009 nommés dans le plan avant essaim.
