---
description: Fait produire par le comité le specification.json d'une NOUVELLE feature — plan, contrats, critères, découpage en itérations verticales.
argument-hint: <nom-de-feature> "<intention en une phrase>"
---

Cadrage de la feature **$1**. Elle n'existe pas encore : tu produis son `src/features/$1/specification.json`, pas un plan d'itération.

Charge la skill `raffinage-iteration`. Le rituel est le même — trois tours, veto cadré, registre — mais la sortie change : ici le comité découpe **en itérations**, il n'en raffine aucune.

## Étape 0 — cadrage
Lis `CLAUDE.md`, `docs/ROADMAP.md` (l'ordre des features, leur statut, le squelette global en § 1), puis la section de `docs/Atelier - critères d'acceptance.md` qui porte cette feature et ses critères `CA-XXX-n` — **c'est la source qui fait foi** ; la spec consolidée ne se consulte qu'en complément, là où le doc de critères est muet. Enfin **une seule** `specification.json` voisine (pour le format et le ton — elles sont à 60 kio, il n'en faut pas trois) et l'écran du design canonique concerné, repéré au `Grep` sur `data-screen-label` puis lu par `offset`/`limit`.

Puis écris `.claude/raffinage/$1-cadrage/dossier.md`, **8 kio au plus**, sur le modèle de la règle 1 du § Budget de jetons de la skill : l'intention `$2`, ce qui existe déjà et sera réutilisé, ce qui sera remplacé, les features voisines impactées, les `CA-XXX-n` de la feature **cités mot pour mot**, les `KR-xxx` existants qui la touchent, les écrans concernés avec leurs bornes de lignes. C'est ce dossier que reçoivent les rôles — ils ne relisent pas le doc de critères derrière toi ; un `MANQUE — <quoi>` remonté se verse au dossier.

Comité de quatre rôles. **Tour 2 conditionnel** comme en raffinage : un rôle qu'aucune objection ne touche n'est pas relancé, et le registre porte son motif.

## Étapes 1 à 3 — les trois tours
Identiques à `/raffiner`. Ce que chaque rôle instruit ici :
- **PM** — l'intention tient-elle en une phrase ; le **découpage en itérations verticales** (c'est sa sortie principale) ; ce qui est hors périmètre de la feature entière ; où elle se place dans l'ordre de construction.
- **Tech Lead** — les contrats `brain/` créés ou consommés ; ce qui casse dans les features existantes ; l'ordre imposé par les dépendances.
- **UX** — les écrans touchés, les primitives réutilisées, celles qui manquent ; la tenue de chaque écran en une hauteur.
- **QA** — les critères d'acceptation de la feature (en citant les `CA-XXX-n` existants), les risques connus (nouveaux `KR-xxx`, numérotés à la suite de l'existant), les cas limites, les valeurs métier à tracer jusqu'à la spec.

## Étape 4 — le découpage, la partie qui compte
Chaque itération est une **tranche verticale démontrable en une phrase sans « et »**. La n°1 est le squelette : la plus fine tranche qui traverse tout, câblée à travers `brain/`.

Pour la **première feature du roadmap**, cette n°1 est le **squelette global** — son fil, les couches qu'il relie, les huit critères qui le jugent et ce qu'il exclut sont déjà arrêtés en `docs/ROADMAP.md` § 1. Le comité l'instruit et le conteste s'il a tort ; il ne le redécoupe pas de zéro. C'est la seule itération du projet qui emporte aussi l'outillage de construction.

Contrôles :
- **3 à 6 itérations.** Moins, la feature est mal vue ; plus, ce sont deux features — propose la coupe.
- chaque itération a un `goal` d'une à deux phrases, autoportant, lisible sans le reste ;
- l'ordre suit les dépendances réelles, pas la logique de présentation ;
- aucune itération ne mélange « faire marcher » et « durcir ».

## Étape 5 — écriture
Écris `src/features/$1/specification.json` au format du § JSON Schemas de `docs/WORKFLOW.md` : `feature`, `created_at`, `status: "planned"`, puis `plan` { `goal`, `design_contract`, `acceptance_criteria`, `brain_contracts`, `walking_skeleton`, `n`, `iterations[]`, `known_risks` } et `implementation` { `iterations_log: []`, `resolved_decisions`, `open_questions` }.

Les arbitrages `REJETÉ` du registre vont dans `resolved_decisions` — c'est ce qui évite de rejouer le débat à chaque itération. Les `REPORTÉ` vont dans `open_questions`.

Répercute ensuite la feature dans le tableau de `docs/ROADMAP.md` : nom, phrase de démo, nombre d'itérations, dépendances. La colonne `Statut` reste `—` : elle se remplit à la livraison, pas au cadrage.

## Étape 6 — porte, puis toi
Arrête-toi et affiche : l'intention en une phrase, la liste des itérations (numéro + phrase de démo), les contrats `brain/` nouveaux, ce qui casse dans l'existant, les `KR` créés, le compte d'agents lancés. Attends validation avant d'écrire quoi que ce soit dans le dépôt.

Une fois validé, tu **n'enchaînes pas** — tu affiches :

> `/clear` puis `/raffiner $1 1`

La `specification.json` que tu viens d'écrire est le passage de relais ; le comité de l'itération 1 n'a rien à faire de tes délibérations de cadrage.
