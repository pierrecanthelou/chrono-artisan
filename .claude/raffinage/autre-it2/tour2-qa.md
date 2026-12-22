# Tour 2 — `qa` · `autre` it2

## RÉPONSE NOMMÉE — Tech Lead, argument (b) : écarté par les tests

Lu `src/brain/tests/LigneBalayable.test.tsx` (19 tests) et le shim de `jest.setup.ts` (l. 46-61, `PointerEventFactice extends MouseEvent`, posé précisément parce que `jsdom@20.0.3` n'a pas `PointerEvent`).

**Fait** : dans les 19 tests, le `pointerDown/Move/Up` est tiré sur `contenu()`, qui est un `<button>` — mais **rien dans le mécanisme ne dépend de la nature de la cible**. Le même patron visant un `<input type="time">` produirait des événements strictement identiques du point de vue de jsdom. **Un test peut donc prouver CA-LST-3 (`onRevelerChange(true)`, `onDeclencherAction` non appelé) et CA-LST-4, avec un `<input type="time">` comme enfant** ; un test symétrique (`fireEvent.change` sur l'input, `onRevelerChange` non appelé) prouverait l'utilisabilité au repos.

**Mais** le shim est documenté comme prouvant *les seuils de delta, le non-déclenchement, la non-navigation* — **jamais** la capture de pointeur, l'inertie tactile, ni le widget natif qu'un `<input type="time">` réel ouvre au premier `pointerdown` sur mobile. **Ce risque-là est réel et il est symétrique** : il porte sur ce qui se passe *avant* que l'événement synthétique n'entre dans jsdom.

**Conclusion** — l'argument (b) est **définitivement écarté** : CA-LST-3/4 sont écrivables sur cette ligne. L'argument (a) (KR-039) reste **debout mais non tranchable par un test**, dans les deux designs. **Le choix n'est donc pas une question de testabilité : je ne le tranche pas.** Je note seulement que le bouton en ligne a un avantage **de couverture** — moins de surface non observable en jsdom, donc moins de risque résiduel non testé.

## Mes objections du tour 1 — statuées

- **KR-069 / borne `23:59` en lecture** — **retirée**. Borner casserait CA-AUT-3 et rendrait le régime 2 de `ChampDureeHHMM` mort. Le cadrage était fautif, il est corrigé.
- **Chemins de test** — **retirée** : tout vit sous `src/brain/tests/`.
- **CA-LST-7** — **maintenue** (voir plus bas).

## CA-AUT-6 au retrait — le contrat est DÉJÀ couvert

Vérifié : la garde `autreTourneCeJour` (`ajustementAutre.ts` l. 133-136) est **inconditionnelle** — elle s'exécute que `dureeMs` soit `null` ou non, et rend `{ ok: false, motif: 'autre-en-cours' }` avant toute écriture.

**Mieux — le test de contrat existe déjà, livré à it1 sans être annoncé au `goal`** : `src/brain/tests/SeanceService.ajustement-autre.test.ts` l. 282, `it('refuse aussi le RETRAIT tant que l Autre du jour tourne')`. Et CA-AUT-3 au retrait aussi : l. 212, `it('pose puis retrait restitue le total mesure a la minute, autre/<jour>/* inchange cle pour cle')`.

*(Vérifié par l'orchestrateur — les deux `describe` et les deux `it` existent aux lignes citées. **Aucun test de contrat à écrire au lot 2.** Le périmètre rétrécit d'autant.)*

**Ce qui manque est le niveau composant** : rien ne prouve que l'action de retrait est atténuée et non cliquable réellement quand `journee.autreEnCours`.

## CA-LST-7 — maintenue, avec la formulation exacte à mettre en DoD

L'instrument est légitime (aucun autre n'existe), donc **pas de veto sur son usage** — mais la phrase suivante entre dans la définition de fini, mot pour mot :

> « CA-LST-7 est vérifié par lecture du texte du module CSS, pas par une mesure de rendu — jsdom ne calcule aucune hauteur de boîte (KR-060). Le test échoue si la déclaration est retirée ou change de token ; il ne peut pas détecter une règle CSS plus spécifique qui l'annulerait ailleurs dans la cascade. »

## Découpe de `SeanceService.ts` — confirmée hors périmètre de mutation

Seul `export type SeanceService` (l. 89-591) et ses docblocs partent ; les corps vivent déjà dans `brain/seance/*`. **Aucun corps déplacé, aucun calcul touché — aucun fichier n'entre à `mutate`** pour ce lot : c'est un déplacement de type, zéro `ArithmeticOperator` ou `ConditionalExpression` déplacé.

## Textes de dialogue — hors mon domaine

Ni l'une ni l'autre rédaction ne dégrade l'observabilité : chaînes statiques, testables par égalité stricte. Je ne tranche pas.

## Liste définitive des tests nommés

**Déjà livrés — ne pas réécrire** : `src/brain/tests/SeanceService.ajustement-autre.test.ts` l. 212 (CA-AUT-3 au retrait, clé pour clé) et l. 282 (CA-AUT-6 au retrait).

**À écrire au lot 2**

| Fichier | `it(...)` | Couvre |
|---|---|---|
| `features/autre/tests/LigneJourAutre.test.tsx` | `le retrait est atteignable mais desactive quand Autre tourne ce jour, clic reel sans effet (KR-017)` | CA-AUT-6 (composant), KR-017 |
| `features/autre/tests/LigneJourAutre.test.tsx` | `le clic sur retirer quand Autre tourne n appelle jamais onRetirer` | CA-FRM-1 |
| `features/autre/tests/LigneJourAutre.test.tsx` | `declare un plancher de hauteur explicite --size-row-min, le retirer fait echouer le test` | CA-LST-7 |
| `features/autre/tests/DialogueRetraitAjustement.test.tsx` **(N)** | `ouvre sur clic retirer, ferme sans ecrire sur Annuler ou Echap` | annulation |
| `features/autre/tests/DialogueRetraitAjustement.test.tsx` **(N)** | `appelle onRetirer seulement apres confirmation, verrou useRef avant l await (KR-009)` | KR-009 |
| `features/autre/tests/EcranTempsAutre.test.tsx` | `une valeur persistee hors bareme 23:59 se replie en texte non ajustable au rendu (KR-069)` | KR-069 |

## Non vérifiable en l'état — à recopier dans la revue

- **Le comportement réel d'un `<input type="time">` natif sous un geste de balayage horizontal, sur appareil** (widget natif de l'OS contre seuil de balayage, KR-039) : jsdom ne simule aucun chrome de navigateur, et le shim ne couvre que les deltas `clientX`. **Vaut pour les deux designs**, pas seulement celui au balayage.
- **CA-LST-7 comme mesure de rendu** : seule la déclaration littérale est vérifiée, jamais la boîte (KR-060).
- **Le contraste réel de `--color-alert-strong`** : jsdom ne calcule aucune teinte ; le test ne peut vérifier que l'absence du token interdit et la présence du bon nom, jamais le ratio 4,5:1.

**VERDICT** — **recevable sous réserve** : la phrase de DoD sur CA-LST-7 et les six tests ci-dessus dans le plan.
