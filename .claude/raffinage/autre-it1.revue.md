# Revue d'itération — `autre` · itération `1`

> Plan : `.claude/raffinage/autre-it1.plan.md` (validé 2026-09-02, 25 590 o — 10 o sous le plafond)
> Exécution **séquentielle**, 3 lots — L1 `contrat` seul et en premier, puis L2, puis L3. Ni worktree ni fusion.
> Agents : `dev-contrat` → `dev-lot` → `dev-lot` → `integrateur` → `qa` (mode B) → `tech-lead` (PR) → `dev-lot` (correctifs)
> 2026-09-02 · **1/2 itérations** · tranche **non commitée** — la porte humaine n'a pas eu lieu.

## En une ligne

L'artisane pose en h:mm le temps « Autre » d'une journée — sur un jour qui en portait déjà comme sur un jour qui n'en portait aucun, c'est le même geste. Ce temps ne s'obtenait qu'au chronomètre : une journée de compta sans chrono lancé restait à zéro, sans recours.

## Critères

| Critère | Verdict | Preuve (rejouée par la QA, pas recopiée) |
|---|---|---|
| **CA-AUT-1** — substitution absolue | **VÉRIFIÉ** | `SeanceService.ajustement-autre.test.ts:119-152` — `02:35` sur un jour mesuré à 20 min donne 2 h 35, **jamais 2 h 55** ; idem sur un jour sans aucun « Autre ». Bornes `step=60` / `max="23:59"`. |
| **CA-AUT-2** — enveloppe, **2 cas** | **VÉRIFIÉ (les deux)** | `rapport.test.ts › boutique 9h-19h avec ajustement 3h…` (total 10 h, 3 h autre, 7 h boutique) et `SeanceService.periode.test.ts › un jour uniquement ajuste apparait dans la periode…` (KR-074). Les deux assertent des **valeurs exactes**, pas une forme. |
| **CA-AUT-3** — retrait | **VÉRIFIÉ** | `…› pose puis retrait…` — espace `autre/` comparé avant/après par **égalité stricte**, clé pour clé. Chemin livré sans interface, donc testé unitairement : pas de trou de porte. |
| **CA-AUT-4** — gel borné, **2 cas** | **VÉRIFIÉ (les deux)** | `temps.test.ts › sans seance en cours…` **et** `› avec seance en cours…` — le second prouve que le gel ne déborde pas sur la fabrication (2 h 35 + 5 min = 2 h 40). Objection n° 2 du registre, devenue critère. |
| **CA-AUT-5** — l'état est nommé | **VÉRIFIÉ** | `LigneJourAutre.test.tsx` **et** `BlocCumulJour.test.tsx` — les deux surfaces couvertes séparément, libellé issu de `LIBELLE_ETAT_AJUSTE`, jamais recopié. |
| **CA-AUT-6** — refus sans écriture | **VÉRIFIÉ** | Contrat : les **trois** espions muets **plus** instantané complet de la persistance inchangé et zéro évènement — l'assertion du § 7 portait sur `set` seul, qui aurait été **vacuant**, les écritures passant par `ecrireAtomiquement`. Écran : `EcranTempsAutre.test.tsx › affiche le libelle de refus…`. |

Les tests nommés du § 7 existent **tous**, verbatim. La QA relève que la réserve de L1 (« des `describe` renommés ») **ne se corrobore pas au diff** : aucun supprimé ni renommé, uniquement des ajouts.

**Non régressés** — CA-CHR-1/6, CA-LST-1/2/6/7, CA-NAV-2/4/5/8, CA-TEC-4, CA-A11Y-2 : suite verte, aucun test existant supprimé.

## Diff par lot

40 fichiers suivis modifiés (+1 817 / −295), 15 fichiers neufs hors `.claude`.

- **L1 `contrat-calcul`** — ses 17 fichiers, **plus** `brain/seance/ajustementAutre.ts` (neuf) et 8 fixtures. Écarts déclarés, confirmés mécaniques.
- **L2 `champ-duree`** — **7/7 exactement**. `BlocJournees.test.tsx` à **0 ligne de diff** : `cloture` prouvée intacte, pas seulement affirmée.
- **L3 `ecran-temps-autre`** — ses 14 fichiers, **plus** `src/App.tsx`, `LigneJourAutre.test.tsx` et 4 fixtures `chronometre`.

**Écarts de propriété non déclarés : aucun.** `ControleSegmente.tsx` et `periodes.ts` sont `M` sous git mais **identiques octet pour octet** à `HEAD` (MD5 vérifiés) — artefact de fins de ligne.

**Collision réelle** : `chronometre/tests/EcranAccueil.test.tsx` appartient à **L3** et a été touché par **L1** (fixtures forcées). Édits additifs, sans conflit — mais en essaim parallèle, cette collision aurait bloqué.

## Valeurs métier livrées

| Valeur | Section source citée | Épinglée |
|---|---|---|
| `LIBELLE_ETAT_AJUSTE = 'Ajusté'` | doc de critères **§ 3 bis, CA-AUT-5, l.80** (le critère porte le mot en minuscule ; la capitale de pastille vient du § 3 du plan, validé par l'utilisatrice le 2026-09-02) | table dorée `regles.golden.test.ts`, 3 `it` |
| Substitution **absolue**, jamais un delta | spec consolidée **§ 1.5** + doc **§ 3 bis CA-AUT-1** | `SeanceService.ajustement-autre.test.ts` + `temps.test.ts` |
| Enveloppe `max(union, fab + autre)` | doc **§ 14 point 14** + CA-AUT-2 | `rapport.test.ts` + score de mutation |
| Borne `23:59`, pas `60 s` | doc **§ 3 bis CA-AUT-1** | `ChampDureeHHMM.test.tsx` (jamais `Math.min`, KR-069) |
| Jour connu du seul ajustement | doc **§ 3 bis CA-AUT-2, 2ᵉ cas** | `SeanceService.periode.test.ts` (KR-074) |

**Sonde de table dorée exécutée** : md5 relevé, `'Ajusté'` → `'Modifié'` rend **2 `it` rouges nommant le champ**, restauration par copie, md5 identique. La table **dérive** la graphie (`graphieDePastille('ajusté')`) au lieu de recopier le littéral du code, et a été écrite **rouge avant** la constante (`TS2305`).

## Ce qui a été refusé

- **Une liste bornée aux 30 derniers jours** (n° 6, UX) — **REJETÉ** : valeur tracée à aucune source qui fasse foi, le canonique ne porte aucun « Voir plus ». Liste **sans borne**, défilante. Ferme la question ouverte du cadrage.
- **`--font-family-principale` et `--color-flame`** (n° 8, UX) — **REJETÉ** : mesuré, **ni l'un ni l'autre n'existe** dans `src/styles/tokens/`. Le refus CA-AUT-6 suit le **barème atténué** de CA-FRM-1, jamais l'alerte — garde-fou, pas destruction.
- **Un `CA-AUT-7` neuf pour KR-074** (n° 1, QA) et **une ligne sur CA-AUT-3** (PM) — **les deux REJETÉS** au profit d'une ligne de QA sur **CA-AUT-2** : c'est lui le critère du rapport, et CA-AUT-3 gouverne une autre surface. Doc corrigé à la source.
- **Le « et » de la phrase de démo** (n° 5) — retiré par son émetteur.

## Ce qui a été reporté

- **Validation utilisatrice des textes** (n° 9) — proposés au § 3, **jamais improvisés en essaim**. Livrés tels quels, à confirmer à l'usage.
- **Comptes d'écrans CA-NAV-4/5 et § 11** (n° 12) — échéance « à la livraison », donc **maintenant** : **13 écrans** (périmètre, CA-NAV-4, § 11 parcours 7), **12 secondaires** (CA-NAV-5). Question de la spec passée à `RÉSOLU`.
- **Le cadrage non validé de `sauvegarde`** reste `REPORTÉ` — ce cadrage-ci a fait bouger le modèle (`SourcesJour` gagne un champ, un espace de clés naît), ce que son avertissement anticipait. Ses fichiers restent **hors du commit**.

## Écarts assumés

1. **Exécution séquentielle** là où le § 5 notait `L1 ∥ L2 → fusion → L3` : l'étape 2 de la skill compte les lots **restants après le contrat** (2 → séquentiel), l'étape 1 interdit tout démarrage avant sa porte verte. Découpage, propriété et critères inchangés. Bénéfice constaté : la collision `EcranAccueil.test.tsx` n'a rien coûté.
2. **`ChampDureeHHMM` livré à 44 px / 14 px** et non 52 px / 16 px annoncés au § 3. **Le plan se contredit** : le même lot imposait « rendu inchangé » pour `cloture`, dont le champ est à 44/14 — les quatre tokens existent, les deux consignes sont réellement incompatibles. L2 a préservé `cloture` (point non négociable explicite ; la ligne de tokens ne l'était pas). **CA-A11Y-2 reste satisfait** — 44 px est exactement le plancher — et aucun autre critère ne cite de pixels. **Dette visuelle, arbitrage utilisatrice attendu.** Le tech-lead écarte toute prop de variante : un seul gabarit pour les deux écrans, jamais deux.
3. **15 fichiers hors des listes du § 5**, tous déclarés et vérifiés mécaniques : `ajustementAutre.ts` (le plan ne donnait **aucun domicile** au corps des méthodes), `src/App.tsx` (prop requise), `LigneJourAutre.test.tsx` (**nommé au § 7**, oublié du § 5), 12 fixtures forcées par `autreImposeMs` **requis**.
4. **`SeanceService.ts` est à 800 lignes exactement** — conforme (le bloqueur est *au-dessus* de 800), mais à zéro ligne près, et trois docblocs ont été comprimés pour y tenir. Le tech-lead l'acte : **la découpe est le lot 1 `contrat` de l'it2**, avant tout changement de comportement, et les docblocs s'y restaurent. Comprimer de la documentation pour tenir sous un compteur est le signal, pas le remède.
5. **`CompositionEcrans.tsx` passe de 406 à 429 lignes** — déjà au-dessus du signal de 400 avant cette itération ; +23 lignes de câblage additives et symétriques. La première branche qui portera de la **logique** déclenche l'extraction.

**Blocages non résolus : aucun.** Aucun `BLOCAGE` remonté par un ouvrier.

## Non vérifiables — recopiés tels quels du § 7

- La **tenue de l'Accueil en une hauteur** après passage du bloc cumul en `<button>` : jsdom n'a pas de moteur de mise en page (KR-056). Vérifiable seulement **sur appareil, par l'utilisatrice**. L'Accueil était à marge **nulle** (741 px pour 741) — le point à regarder en premier. `padding: 0` + `border: 0` explicites sont la parade posée.
- L'**étranglement réel du minuteur** par un navigateur mobile verrouillé (CA-CHR-10).

QA et tech-lead confirment les deux hors de portée d'un test ici : ni vérifiés, ni manquants.

## Porte qualité

**Verte**, rejouée intégralement et indépendamment par l'intégrateur **et** par la QA, sans écart entre les trois mesures : `format:check` 0 · `typecheck` 0 (2 tsconfig) · `lint` 0 · `jest` **117 suites / 1 850 tests** (base 112 / 1 774).

**Après correctifs de PR** : **117 / 1 857** (+7). Mutation **non rejouée, à raison** — ni `jourMois.ts`, ni `lectures.ts`, ni `ajustementAutre.ts`, ni aucun composant ne figurent dans les 18 entrées de `mutate`, et `temps.ts` / `rapport.ts` n'ont pas été touchés. Vérifié sur la liste, pas déduit.

**Score de mutation** — 100,00 %, **543 mutants notés**, `break` **90 tenu**, **0 survivant · 0 `no cov` · 0 `RuntimeError`**. `rapport.ts` **81** mutants (80 → +1), `temps.ts` **52** (44 → +8), tous deux à 100 %. **Aucun fichier ne recule** — les 16 autres comparés un par un, écart nul. `rapport.ts` était **déjà** dans `mutate` depuis `statistiques-it2`, KR-043/064 satisfaite d'avance. Les 270 « errors » de console sont **tous des `CompileError`** TS, lus dans `mutation.json`, pas sur le texte console.

**Budget de contexte** — `bug_history.json` a franchi son plafond (**16 180 o** pour 15 360) en absorbant BUG-129→135, et **a été scindé dans ce lot-ci** : les trois bugs `statistiques` du 2026-09-01 partent en `bug_history.0.19.json`, le courant redescend à **10 487 o**. 19ᵉ archivage, convention du dépôt.

Aucun autre au-dessus, mais trois marges quasi nulles : `code-knowledge.json` **10 240 / 10 240 (0 o)**, couple toujours chargé 51 125 / 51 200 (75 o), spec `production` 61 419 / 61 440 (21 o). ROADMAP 10 180 / 10 240 ; spec `autre` 32 026 / 61 440.

## Revue de PR `tech-lead` — **`APPROVE`** en deux passes

**Première passe : refusée — 2 majeurs, 0 critique**, tous deux invisibles à la porte de commit comme à la QA. Détail de chacun dans `bug_history.json`, BUG-129 → BUG-135 (2 `major`, 5 `minor`).

1. **Le bloc cumul avalait son contenu.** `role=button` est *children presentational* : l'`aria-label` **remplace** le nom calculé, donc date, durée et pastille `Ajusté` sortaient de l'arbre d'accessibilité (WCAG SC 2.5.3). `App.test.tsx:2333` était un **faux vert** — RTL lit le DOM, pas l'arbre a11y. Corrigé par `aria-describedby` : le libellé validé au § 3 reste le nom, la donnée redevient description. Le patron de `LigneCreneau` (nom calculé du contenu) a été explicitement écarté — le contenu ne dit pas où le bouton mène, et le cumul **change tout seul toutes les 5 min**, donc ce nom-là serait instable et inutilisable en commande vocale.
2. **Quatrième rédaction d'une règle de calendrier.** Le refus d'importer `cloture` était juste, la conclusion non : `brain/utils/jourMois.ts` portait **déjà** la garde partagée. Sortie en `formaterJourAbrege` ; `decomposerJourCivil` rend en plus `jourSemaine`, depuis le `Date` qu'elle construisait déjà. **`BlocJournees.test.tsx` toujours à 0 ligne de diff.**

Trois mineurs acceptés : prédicat « un « Autre » tourne ce jour » écrit deux fois (site unique, 3 appelants), `<p>` dans un `<button>`, et un `desactive` booléen rendant possible une boîte atténuée **vide** dont l'`aria-label` masquait le message de refus — l'état est désormais **irreprésentable**, pas seulement évité.

**Deuxième passe : `APPROVE`**, six correctifs vérifiés fichier par fichier. Une dernière mineure appliquée sans troisième passe : deux `id` littéraux **à portée document** alors que `CompositionEcrans` garde toutes les couches montées (KR-052) → `useId()` par instance (BUG-135).

## `RETOUR-COMITÉ`

**Le découpage a tenu sur la production, et cédé sur la traînée de compilation.** Les trois listes de fichiers de production étaient justes ; le plan a sous-estimé, trois fois, ce qu'un **champ requis ajouté à un type largement bouchonné** entraîne : 12 fixtures, un `App.tsx`, une collision entre deux lots. Le désaccord n° 11 avait vu le mécanisme et sous-compté d'un facteur trois. **Parade pour l'it2** : un lot `contrat` qui ajoute un champ **requis** fait `grep -rl` du type sur `src/**` **au raffinage**, et le résultat entre dans la liste du lot — pas à l'exécution.

**Le plan s'est contredit sur le design, sans que le comité le voie** : § 3 « champ à 52/16 » contre § 5 « extraction à rendu inchangé » d'un champ à 44/14, les deux signés par l'UX. Une extraction à rendu inchangé et une consigne de tokens sur le même composant sont incompatibles **par construction** — contradiction détectable en relecture, pas arbitrage à faire en cours de route.

**Un test nommé au § 7 n'avait pas de fichier au § 5** (`LigneJourAutre.test.tsx`) : les deux sections se relisent l'une contre l'autre.

**Une porte a rattrapé ce que trois instruments verts avaient laissé passer.** L'intégrateur et la QA ont rejoué la porte de zéro et conclu au vert — à raison : leurs instruments ne voient pas l'arbre d'accessibilité. Le majeur nº 1 n'était atteignable que par une **lecture d'architecte**, et il portait un test qui affirmait le contraire. La revue `tech-lead` n'est pas une redondance de la QA ; corollaire désagréable, un `within(bouton).getByText(...)` vert ne prouve **rien** de l'accessibilité d'un contrôle.

**Compte d'agents — 14, plafond 12, dépassement assumé.** Raffinage **7 rôles** (4 au tour 1, 3 au tour 2, + 1 renvoi au même agent). Essaim **5** (`dev-contrat`, 2 × `dev-lot`, intégrateur, QA) → 12, le compte du plan. S'y ajoutent **2 agents que le plan n'a pas comptés** : la revue `tech-lead` de la porte de commit (2 passes, **un seul agent**, la seconde l'ayant repris avec son contexte) et le `dev-lot` de correction qu'elle a rendu nécessaire. Cette porte est **binding** dans `docs/WORKFLOW.md` : **le plafond doit passer à 14 pour une itération à revue de PR, ou le plan doit compter la porte** — sinon toute itération conforme dépasse mécaniquement.
