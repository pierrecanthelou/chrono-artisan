---
name: raffinage-iteration
description: Rituel de raffinage d'une itération chrono-artisan par le comité PM / Tech Lead / UX / QA — tours de parole, droit de veto par domaine, registre des désaccords, contrat de sortie (plan découpé en lots), allocation d'effort et budget de jetons (dossier de cadrage, tour 2 conditionnel, plafonds de taille). À charger par tout agent participant à /raffiner ou /essaim.
---

# Rituel de raffinage d'itération — chrono-artisan

## Ce qu'on raffine

Une **itération** au sens du projet : une entrée de `src/features/<feature>/specification.json` → `plan.iterations[]`. Elle arrive avec un `goal` d'une ou deux phrases. Elle doit ressortir **exécutable par des agents qui ne se parlent pas**.

## Sources de vérité — et qui les ouvre

L'ordre d'autorité ne change pas : `CLAUDE.md`, puis la spec produit `project/uploads/specifications-consolidees-app-artisan (1).md` sur toute règle métier, puis les `CA-XXX-n` de `docs/Atelier - critères d'acceptance.md`, puis `src/features/<feature>/specification.json`, puis le design `project/Atelier Artisan.dc.html`.

**Mais un rôle du comité n'ouvre pas ces fichiers.** Il lit le **dossier de cadrage** que l'orchestrateur en a extrait (§ Budget de jetons, règle 1), `CLAUDE.md`, cette skill, et **au plus 6 fichiers de code** que l'itération touche réellement. Le comité travaille sur des extraits, pas sur le dépôt entier — et surtout pas quatre fois sur les mêmes 100 kio.

Le comité est **en lecture seule**. Un seul acteur écrit : l'orchestrateur de `/raffiner`.

## Composition

Le socle est de **quatre rôles** : `pm-produit`, `tech-lead`, `ux-designer`, `qa`.

Le rituel prévoit qu'un **cinquième rôle de domaine** puisse être convoqué quand une itération touche une matière qu'aucun des quatre ne garde. **Il n'en existe aucun aujourd'hui** — ne l'invente pas au cadrage : si une itération fait sentir ce manque, c'est une décision à remonter à l'humain, pas un agent à improviser dans le plan.

## Le cadre — ce qui rend une proposition recevable

Une proposition n'est retenue que si les **quatre** conditions tiennent :

1. elle **répond à la demande** de l'itération telle qu'écrite ;
2. elle **respecte l'existant** — `CLAUDE.md`, la spec produit, les contrats brain, le design, les décisions déjà actées dans `resolved_decisions` ;
3. elle **respecte l'ensemble** — elle ne dégrade aucune autre feature ni l'ordre de construction ;
4. **les quatre rôles la signent**.

L'innovation est autorisée à l'intérieur de ce cadre, avec un budget : **au plus une proposition hors-cadre par itération**, marquée `INNOVATION`, accompagnée de (a) la règle existante qu'elle infléchit, (b) ce qu'elle coûte, (c) ce qu'on perd si on ne la fait pas. Au-delà de une : ça devient une itération à part, pas un raffinage.

## Les trois tours

**Tour 1 — note d'ouverture (chaque rôle, en parallèle, sans voir les autres).** 250 mots maximum. Format imposé :

```
RISQUE      — le risque majeur de cette itération vu de mon poste
OBJECTION   — au moins une, sur la définition telle qu'elle est écrite
PROPOSITION — au moins une, concrète, chiffrable
VERDICT     — recevable | recevable sous réserve | veto
```

Chaque rôle **doit** produire au moins une objection. Une note sans objection est renvoyée : elle signifie que le rôle n'a pas lu.

**Tour 2 — contre-lecture.** Chaque rôle lit les trois autres notes et répond nommément à **au moins une objection qui empiète sur son domaine**. Il peut retirer une de ses propres objections (en disant pourquoi), la maintenir, ou la durcir en veto.

**Tour 3 — arbitrage (orchestrateur).** Chaque désaccord ouvert est tranché et **inscrit** :

| statut | signification |
|---|---|
| `RETENU` | intégré au plan, avec le lot qui le porte |
| `REJETÉ` | motif obligatoire, en une phrase |
| `REPORTÉ` | vers `iterations[n+1]` ou `open_questions` de la spec |

**Aucun désaccord ne disparaît sans statut.** C'est la seule protection contre le faux consensus.

## Droit de veto — cadré par domaine

Le veto n'est pas un vote général ; chacun ne peut bloquer que sur **son** terrain.

- **PM** — hors périmètre, ne répond pas à la demande, casse l'ordre du walking skeleton, valeur nulle pour l'artisane.
- **Tech Lead** — viole l'isolation des features, contourne un contrat `brain/`, duplique la source de vérité, crée une dépendance croisée, expose/manipule à distance un détail d'implémentation d'un composant, hook ou fonction voisin (§ Encapsulation ci-dessous).
- **UX** — s'écarte du design (valeur en dur au lieu d'un token, composant maison au lieu d'une primitive partagée), oublie la règle des états vides, casse une cible ≥ 44 px ou fait déborder un écran qui doit tenir en une hauteur.
- **QA** — critère non observable, absence de test de non-régression sur un KR cité, définition de fini floue, valeur métier non tracée jusqu'à la spec produit.

Un veto **hors domaine** est irrecevable : l'orchestrateur le requalifie en objection.

## Encapsulation — jamais un détail d'implémentation à distance

**Un composant, un hook ou une fonction ne manipule jamais un détail d'implémentation (DOM, structure interne, algorithme, texte dérivé) d'un autre composant, hook ou fonction — il s'appuie sur une abstraction que l'autre expose délibérément.** Loi de Déméter appliquée au code du dépôt. Règle importée de genliv (projet frère, même méthodologie) : `dossier-fiches` it8 y a trouvé, en revue humaine post-approbation tech-lead, un panneau qui cherchait le bouton de retrait d'une fiche voisine par `querySelector('button[aria-label^="Retirer le personnage"]')` — un texte de label et un ordre DOM que seul le composant possédant le bouton décide, lus à distance par un composant qui n'avait aucune raison de les connaître. Rien ne rougissait si le label changeait ; seul un test de focus dédié l'aurait vu.

**Le symptôme à reconnaître** : un composant/hook A lit ou reconstruit une donnée, un texte, une structure DOM ou un calcul qui appartient RÉELLEMENT à B — souvent via `querySelector`/`getElementBy*`, un texte recopié en dur, une supposition sur l'ordre ou la forme d'une structure interne, ou un accès à un champ que B pourrait renommer sans casser sa propre suite de tests. Le risque n'est jamais immédiat : le code compile, les tests de B restent verts, et c'est A qui casse en silence — la question à se poser en revue : « si B renommait son label ou réorganisait son DOM demain, quel autre fichier casserait sans qu'aucun test ne le voie venir ? ».

**Le correctif : B EXPOSE la capacité, A l'APPELLE, jamais l'inverse.**
- Une **donnée dérivée** (un libellé, une désignation) → une fonction EXPORTÉE par le module qui la définit, jamais recalculée par l'appelant.
- Un **geste impératif** sur le DOM d'un composant qu'on ne possède pas (focus, scroll, sélection) → `forwardRef` + `useImperativeHandle`, une interface `<Composant>Handle` dont les méthodes sont NOMMÉES par leur INTENTION (`focusRetirer()`, jamais `getButton()`/`getRef()`).
- Un **service ou un contrat cross-feature** → `brain/` (déjà couvert par le veto Tech Lead « contourne un contrat `brain/` », ci-dessus — cette section couvre le cas plus fin d'un composant DANS la même feature).

**Ce qui n'est PAS une violation** : lire une constante, un type ou une fonction PUBLIQUEMENT EXPORTÉE d'un module (c'est l'abstraction elle-même, pas un détail) ; un composant qui lit son PROPRE DOM (aucune indirection n'est due sur ce qu'on possède déjà — un `forwardRef` y serait une abstraction à un seul appelant, donc une dette).

**Au raffinage** : le Tech Lead vérifie ce veto dès qu'un contrat de design ou un lot mentionne une recherche DOM inter-composants, un texte recopié entre deux fichiers, ou un accès à un champ interne d'un état géré ailleurs. **À l'essaim** : `dev-lot`/`dev-contrat` le portent en autocontrôle avant de committer une recherche DOM ou un texte dupliqué visant un composant qu'ils ne possèdent pas.

## Blocage

Deux tours maximum. Si un veto tient encore après le tour 2, on **n'itère pas une troisième fois** : l'orchestrateur écrit un bloc `ESCALADE` en tête du plan avec les deux options, leur coût, et la recommandation de chaque rôle — puis s'arrête. C'est un humain qui tranche.

## Le contrat de sortie

Le plan suit `templates/plan-iteration.md` à la lettre. Deux exigences non négociables :

- **Critères d'acceptation observables** — formulés `Étant donné / Quand / Alors`, vérifiables par un test ou une capture, jamais par une opinion. Quand un critère `CA-XXX-n` existe déjà dans le document d'acceptance, **on le cite plutôt que de le réécrire**.
- **Lots à propriété disjointe** — chaque lot déclare la liste exacte des fichiers qu'il crée ou modifie. **Deux lots ne peuvent pas nommer le même fichier.** Un lot qui touche `brain/` est marqué `contrat` et s'exécute **seul, en premier** ; les lots features ne partent qu'une fois le contrat figé.

## Allocation d'effort

> **L'effort suit la portée de l'erreur, pas la durée du travail.**

Une erreur qui reste dans un fichier se corrige en dix minutes. Une erreur dans une signature `brain/` se propage dans quatre lots, puis dans la fusion, puis dans les tests — et personne ne peut plus se parler pour la rattraper.

| Poste | Effort | Pourquoi |
|---|---|---|
| `tech-lead` | **élevé** | il produit le découpage en lots : un mauvais découpage rend tout l'essaim faux, et ça ne se voit qu'à la fusion |
| `dev-contrat` | **élevé** | il écrit ce que 2 à 4 agents consommeront sans pouvoir le questionner |
| `pm-produit`, `ux-designer`, `qa` | standard | leurs erreurs sont rattrapées par la contre-lecture du tour 2 |
| `dev-lot` | standard | il exécute un plan qui contient déjà signatures, tokens, textes et tests |
| `integrateur` | standard | il constate et renvoie ; il ne répare pas |
| `qa` mode B | standard | il compare un diff à une liste, avec un contexte neuf |

Deux corollaires sur l'essaim : **2 à 4 ouvriers**, et **deux vagues valent mieux que six ouvriers** — au-delà, le coût de fusion et de blocages croisés dépasse le gain de parallélisme sur un codebase de cette taille. L'effort qu'on n'a pas mis dans le découpage se paie en double à l'intégration.

## Budget de jetons — le contexte suit le nombre de lecteurs

> **L'effort suit la portée de l'erreur (§ ci-dessus). Le contexte, lui, suit le nombre de lecteurs.** Deux budgets distincts : les confondre fait dégrader le mauvais poste.

Relevé de pose, **2026-08-20**, sur une session de 3 h 18 à 51,43 $ :

| Fait mesuré | Valeur |
| --- | --- |
| Dépense en sessions à subagents | **95 %** |
| Dépense au-dessus de 150k de contexte | **81 %** |
| Postes les plus chers | `essaim` 27 %, `tech-lead` 7 %, `dev-lot` 7 %, `raffinage-iteration` 5 %, `qa` 3 % |
| Ce qu'un rôle **peut** ouvrir avant de parler | 291 kio (`CLAUDE.md` + `WORKFLOW.md` + skill + `specification.json` + doc de critères + `.dc.html`) — **× 8 rôles** |
| Notes de rôle écrites à ce jour | 294, **1 405 007 o cumulés** — médiane 3 831 o, max 16 552 o, pour un quota annoncé de 250 mots ≈ 1,7 kio |
| Plans | médiane 24 936 o, max 57 222 o — **relus 3 à 6 fois chacun** |

La lecture domine parce qu'elle est **relue à chaque appel d'outil** de l'agent qui l'a chargée. Un fichier de 60 kio ouvert par quatre rôles à deux tours ne coûte pas 60 kio : il coûte 60 kio × 8 × le nombre d'outils que chacun appelle ensuite. L'argent part là, pas dans les 250 mots rendus.

**Ce qui n'est pas le levier.** Descendre `tech-lead` ou `dev-contrat` sur un modèle moins cher. Ces deux postes coûtent parce que **leur erreur se propage** (§ Allocation d'effort) ; l'économie se paierait en fusion ratée, c'est-à-dire au prix fort. Le tableau de modèles de ce dépôt est arbitré : `opus` pour `tech-lead` et `dev-contrat`, `sonnet` partout ailleurs. On ne le « ré-optimise » pas — **on coupe la lecture, pas le jugement.**

### Règle 1 — un dossier de cadrage, extrait une fois

L'orchestrateur a déjà la `specification.json` et les critères en contexte quand il ouvre le rituel. Il en extrait `.claude/raffinage/<feature>-it<N>/dossier.md` (≤ 8 kio) et l'envoie **identique** à tous les rôles :

- le `goal` de l'itération et la phrase de démo « L'artisane peut ___ » ;
- les `CA-XXX-n` qui la recouvrent, **cités mot pour mot** — id, énoncé, méthode de QA ;
- les `KR-xxx` applicables, cités ;
- les `resolved_decisions` qui s'appliquent — celles-là seulement, pas le journal ;
- les `open_questions` encore ouvertes sur cette feature ;
- la liste des fichiers probablement touchés, **avec leur taille** ;
- pour l'UX : les bornes de lignes de l'écran dans le `.dc.html` (repérées au `Grep` sur `data-screen-label`) et les noms de tokens concernés.

Un rôle qui trouve le dossier incomplet écrit `MANQUE — <ce qui manque>` et statue sans. **Il ne part pas le chercher** : c'est un défaut de dossier, et le corriger une fois coûte moins cher que quatre rôles qui labourent 100 kio pour retrouver les trois mêmes lignes. Un `MANQUE` récurrent se corrige dans ce paragraphe, pas dans l'habitude de chaque rôle.

Corollaire de lecture, valable pour tous : sur les gros fichiers (`.dc.html` 123 kio, doc de critères 44 kio, `specification.json` 60 kio, **à son plafond**), on `Grep` puis on lit par `offset`/`limit`. **Jamais un `Read` entier.**

### Règle 2 — le tour 2 est conditionnel

Le tour 2 sert la contre-lecture : un rôle y répond **nommément à une objection qui empiète sur son domaine**. Un rôle qu'aucune objection ne touche n'a rien à contredire — le relancer paie un contexte plein pour une formalité.

Avant de lancer le tour 2, l'orchestrateur dresse rôle par rôle la liste des objections du tour 1 qui tombent dans son domaine. Liste vide → **pas de tour 2 pour ce rôle**, et le registre porte `tour 2 non tenu — aucune objection dans son domaine`. Jamais moins de **deux** rôles au tour 2 : avec un seul rôle concerné, le désaccord s'arbitre directement.

### Règle 3 — plafonds de taille, pondérés par le nombre de lecteurs

Même doctrine que le budget de contexte de `docs/WORKFLOW.md` — mesure d'abord, plafond ensuite, `plafond = ceil(mesure ÷ 5 kio) × 5 kio` — mais dérivée sur la **médiane**, pas sur le maximum : ces fichiers sont réécrits à neuf à chaque itération, il n'y a aucun historique à ratifier. **Le maximum mesuré est le défaut qu'on corrige, pas la référence.**

| Fichier | Lecteurs | Médiane 2026-08-20 | Plafond |
| --- | --- | ---: | ---: |
| `<feature>-it<N>/dossier.md` | 4 à 8 rôles | — (nouveau) | **8 kio**, re-dérivé sur les trois premiers |
| `<feature>-it<N>/tour<t>-<rôle>.md` | orchestrateur + rôles du tour 2 | 3 831 o | **5 kio**, annexe comprise |
| `<feature>-it<N>.plan.md` | 3 à 6 agents | 24 936 o | **25 kio** |
| `<feature>-it<N>.revue.md` | l'humain + le comité suivant | 12 215 o | **15 kio** |
| **cette skill** | 4 à 8 agents, à chaque itération | 25 392 o | **25 kio** |

La dernière ligne s'applique à elle-même : cette section a fait grossir la skill de 8 kio, et elle en a rendu 1,5 en compactant le § Instruments de test — ce que `docs/WORKFLOW.md` porte déjà n'a pas à être redit à huit agents qui l'ont en contexte. **Une règle qui entre ici en remplace une**, comme dans le couple toujours chargé.

Le plafond ne monte jamais. Un plan à 57 kio n'est pas un plan détaillé : c'est 57 kio relus six fois.

L'annexe du `tech-lead` entre dans son plafond de note : elle est un **tableau**, jamais de la prose, et elle **est** le § lots du plan — l'orchestrateur la recopie telle quelle au lieu de la reformuler. Une règle déjà écrite dans cette skill ne se re-justifie pas dans une note.

Ces quatre lignes n'ont pas à rejoindre le tableau de `docs/WORKFLOW.md` : le couple toujours chargé est à ~10 o de son plafond, et une règle appartient à l'outil qui l'applique.

### Règle 4 — l'orchestrateur ne relit pas ce qu'il vient d'écrire

Les notes reviennent dans le retour du subagent : elles sont déjà en contexte. Les poser sur disque sert la traçabilité et le tour 2, pas l'arbitrage. Un `Read` sur une note qu'on vient d'écrire la paie deux fois.

### Règle 5 — une commande, une session

`/cadrer` → arrêt → **`/clear`** → `/raffiner` → arrêt à la porte 2 → **`/clear`** → `/essaim`.

Chaque commande finit par écrire son livrable sur disque — c'est précisément ce qui rend la reprise possible **sans** le contexte de la précédente. Enchaîner dans la même session fait relire à l'essaim les huit notes de tour, les délibérations et toutes les lectures du comité, à chaque appel d'outil, pour rien. 81 % de la dépense mesurée est au-dessus de 150k de contexte, et elle vient de là.

L'orchestrateur ne lance donc **jamais** la commande suivante lui-même : il affiche la ligne « `/clear` puis `/<commande> …` » et s'arrête. La porte humaine est déjà un arrêt ; c'est le moment le moins cher du cycle pour repartir à neuf.

### Règle 6 — la porte qualité ne se recopie pas

Une porte verte est **une ligne de chiffres** : `porte verte — tsc 0, eslint 0, jest 42/42`. Une porte rouge ne remonte **que le bloc qui échoue**. Une sortie jest complète collée dans un compte rendu est relue par l'orchestrateur, puis par l'intégrateur, puis par la QA.

En cours de lot, la porte locale est **cadrée sur la feature** : `npx jest src/features/<feature> --silent`. La suite complète appartient à l'intégrateur et à la QA en mode B — c'est leur poste, et le crochet de pré-commit la rejoue de toute façon.

Ce qui **ne** s'allège pas : la QA en mode B rejoue les portes elle-même et ne croit aucun compte rendu. C'est une dépense assumée — elle est la seule protection contre le faux vert.

### Règle 7 — compter les agents, et que le compte ne remonte pas

Une itération complète — raffinage, essaim, intégration, vérification, revue de tranche — tenait en **14 à 15 agents** au relevé du 2026-08-20 : 8 rôles de comité, 1 contrat, 1 à 4 ouvriers, 1 intégrateur, 1 QA, 1 à 2 revues de tranche. Tour 2 conditionnel et essaim séquentiel par défaut la ramènent à **12**.

**Plafond : 12 agents par itération**, cliquet vers le bas comme les plafonds de contexte. La revue d'itération porte le compte réel dans son `RETOUR-COMITÉ` : rôles au tour 1, rôles au tour 2, lots, ouvriers, passes d'intégration. Un dépassement n'interdit pas de livrer — il s'écrit et il s'explique.

## Taille d'itération : la tranche verticale

C'est la règle la plus importante de cette skill. Une itération qui gonfle coûte plus cher que tous les défauts que le comité sait corriger.

**Une itération est une tranche verticale** : elle traverse l'écran, le service `brain/` et la persistance pour livrer **un comportement démontrable en une phrase** — « à la fin, l'artisane peut ___ », sans « et » dans la phrase. Jamais une couche horizontale (« tous les services », « tout l'écran de rapport ») : une couche seule ne se démontre pas et ne se vérifie pas.

**Squelette d'abord.** La première itération d'une feature est la tranche la **plus fine** qui traverse tout de bout en bout, câblée à travers `brain/` : pas de validation fine, pas d'animation, pas de sauvegarde en ligne, pas de cas limites. Le durcissement, la persistance robuste et le polish sont les itérations suivantes, dans cet ordre.

**Signaux de coupe.** Un seul suffit — l'itération doit être découpée avant d'être raffinée :

- on ne peut pas la démontrer en une phrase sans « et » ;
- elle produit **plus de 4 lots** ;
- elle porte **plus de 8 critères** d'acceptation ;
- elle touche **plus d'une feature** (le lot `contrat` mis à part) ;
- elle mélange « faire marcher » et « rendre robuste ou beau ».

**Que faire alors.** Le PM propose **N itérations numérotées**, chacune démontrable en une phrase, dans l'ordre où elles se construisent — et le comité ne raffine que **la première**. Les autres partent dans `plan.iterations[]` avec leur `goal` d'une ligne, à raffiner à leur tour. Découper n'est pas reporter : c'est la seule façon de garder chaque plan relisible en deux minutes.

## Deux portes : la machine, puis l'humain

**Porte 1 — mécanique.** L'orchestrateur applique à son propre plan la liste de contrôles de `/raffiner`, étape 5 : tranche verticale, ≤ 4 lots, listes de fichiers disjointes, critères observables, KR testés, textes et tokens écrits, hors-périmètre non vide. Rouge = le plan est réécrit, on ne dérange personne.

**Porte 2 — humaine.** Porte 1 verte, le plan s'arrête et **attend une validation explicite**. C'est le seul endroit où le jugement humain vaut plus que le comité : personne d'autre ne sait si le plan répond à l'*intention*, ni si la tranche est la bonne. La porte mécanique existe pour que cette lecture coûte deux minutes, pas vingt — d'où la **fiche de validation** en tête du plan : la phrase de démo, la tranche, les lots, le hors-périmètre, les reports. Le reste du plan est pour les agents.

**`ESCALADE`** court-circuite les deux : désaccord irréductible, le plan remonte tel quel avec les deux options et leur coût.

En fin d'exécution, la revue reste un **dossier**, pas un compte rendu de commit — ce que l'artisane peut faire maintenant, chaque critère avec sa preuve, **ce qui a été refusé et pourquoi**, ce qui a été reporté, et ce que personne n'a pu vérifier. Les motifs de rejet sont la seule chose qu'un diff ne dit pas.

## Instruments de test — le bon outil pour le bon risque

Quel instrument pour quel risque — **le régime de chacun est dans `docs/WORKFLOW.md`** (§ Score de mutation, § Testing Patterns), que tout agent a déjà en contexte. Ici, seulement de quoi choisir :

| Zone | Instrument | Statut |
| --- | --- | --- |
| Logique, contrats, composants | jest + Testing Library | en place, porte à chaque commit |
| Invariants greppables (`localStorage` hors persistance, import inter-features, hex en dur, horloge ambiante) | règles de lint | en place, 0 violation |
| `useEffect` d'état dérivé | *aucun* — heuristique de revue | **arbitré : pas de règle** — l'AST voit une forme, pas une sémantique |
| Calcul métier (`src/brain/` : rentabilité, agrégation de temps, bornes de période) | **score de mutation**, jamais la couverture de lignes | en place, périmètre `src/brain/utils/temps.ts`, `break` à 90 |
| Registres de données (SMIC, palette, états de séance) | **table dorée** `src/brain/regles.golden.test.ts` | en place, dans la porte de commit — **sens d'écriture : spec produit → table dorée → code** ; conception et sonde : skill **`table-doree`** |
| Durées, chronomètre, « un seul timer à la fois » | jest + horloge injectée | en place — jamais d'assertion sur l'horloge réelle |
| Parcours multi-écrans, geste tactile, PWA installée | specs navigateur | **différé** — n'écris aucun critère qui en suppose un |

Le score de mutation est le seul instrument qui voit un test vert sur une arithmétique fausse. Toute la promesse du produit tient à un nombre — « est-ce rentable, oui ou non » — donc un mutant survivant dans ce calcul est le défaut le plus cher du projet.

Règle pour le QA : un critère n'est observable que par un **instrument qui existe déjà**. Sinon, la revue écrit qu'il n'a été vérifié par personne — elle ne le compte jamais comme vérifié parce que jest est vert.

## Boucle de mémoire

L'orchestrateur reporte, dès que la porte de plan est verte, dans `src/features/<feature>/specification.json` :
- le `goal` raffiné dans `plan.iterations[n]` ;
- les arbitrages `RETENU`/`REJETÉ` structurants dans `implementation.resolved_decisions` ;
- les `REPORTÉ` dans `implementation.open_questions`.

Le comité de l'itération suivante lit ce fichier : il ne rejoue pas les débats déjà tranchés.

**Ce report est un ajout à chaque itération — donc le fichier ne fait que grossir, et c'est ce qui rend cette boucle lisible par le comité suivant qui la rend coûteuse.** Le `specification.json` d'une feature a un plafond (`docs/WORKFLOW.md`, § Budget de contexte). Quand le report le franchit, l'orchestrateur **compacte dans le même geste**, il ne reporte pas :

- une `resolved_decisions` dont le code est livré **et** dont la revue d'itération porte le raisonnement se réduit à sa phrase d'arbitrage + le renvoi `<feature>-it<N>.revue.md` — la revue est le dossier, la spec n'en est que l'index ;
- une entrée `iterations_log` d'itération close garde ses `architecture_choices` et ses `deviations_from_plan`, pas le récit ;
- une `open_questions` tranchée **part** : elle est devenue une décision ou un KR, la garder ouverte est un mensonge d'état.

Ce qui ne se compacte jamais : un arbitrage encore structurant pour une itération non livrée, et un `REPORTÉ` dont personne n'a encore repris la charge.
