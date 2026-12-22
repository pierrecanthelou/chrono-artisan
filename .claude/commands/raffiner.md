---
description: Réunit le comité (PM, Tech Lead, UX, QA) pour raffiner une itération et produire un plan signé, découpé en lots.
argument-hint: <feature> <numéro d'itération>
---

Raffinage de l'itération **$2** de la feature **$1**.

Charge la skill `raffinage-iteration` et applique-la à la lettre. Tu es l'**orchestrateur** : tu ne prends aucun parti, tu es le seul à écrire.

## Étape 0 — cadrage et taille
Lis `src/features/$1/specification.json` et extrais l'itération n°$2 (`plan.iterations[]`). Si elle n'existe pas, arrête-toi et dis-le.

**Contrôle de taille avant tout le reste.** Écris la phrase de démo : « à la fin de cette itération, l'artisane peut ___ ». Si elle contient un « et », si elle traverse plus d'une feature, ou si tu pressens plus de 4 lots — **ne raffine pas**. Découpe : propose N itérations numérotées, chacune une tranche verticale démontrable, dans l'ordre de construction, et demande à l'humain laquelle raffiner. Une itération mal dimensionnée ne se rattrape pas au raffinage.

Prépare ensuite le **dossier de cadrage** (skill, § Budget de jetons, règle 1) : écris `.claude/raffinage/$1-it$2/dossier.md`, **8 kio au plus**. Tu as déjà la spec et les critères en contexte — tu en **extrais**, tu ne renvoies pas les rôles les lire : `goal` et phrase de démo, les `CA-XXX-n` cités mot pour mot avec leur méthode de QA, les `KR-xxx` applicables, les seules `resolved_decisions` qui s'appliquent, les `open_questions` ouvertes, la liste des fichiers probablement touchés avec leur taille, et pour l'UX les bornes de lignes de l'écran dans le `.dc.html` (`Grep` sur `data-screen-label`) plus les noms de tokens concernés.

C'est ce dossier — son chemin, pas son contenu recopié — que reçoivent les quatre rôles. Un rôle qui manque de quelque chose rend `MANQUE — <quoi>` : tu complètes le dossier, tu ne le laisses pas ouvrir 100 kio pour trois lignes.

Le comité est de **quatre rôles**. Il n'existe pas de cinquième rôle de domaine dans ce projet : si l'itération touche une matière qu'aucun des quatre ne garde, remonte-le à l'humain — n'improvise pas un agent.

## Étape 1 — tour 1, en parallèle
Lance **en une seule fois** les quatre subagents avec le même dossier. Ils ne se voient pas. Chacun rend `RISQUE / OBJECTION / PROPOSITION / VERDICT` (+ annexe pour `tech-lead` et `ux-designer`), **5 kio au plus, annexe comprise**.

Écris les quatre notes dans `.claude/raffinage/$1-it$2/tour1-<rôle>.md` — puis **ne les relis pas** : elles sont déjà dans le retour du subagent, un `Read` les paie deux fois.

Si un rôle rend une note **sans objection**, relance-le une fois en le lui disant.

## Étape 2 — tour 2, conditionnel
Dresse d'abord, rôle par rôle, la liste des objections du tour 1 qui tombent **dans son domaine**.

- Liste vide → **tu ne le relances pas**, et le registre porte `tour 2 non tenu — aucune objection dans son domaine`.
- Un seul rôle concerné → pas de tour 2 du tout, tu arbitres directement le désaccord.
- Deux rôles ou plus → relance-les **en une seule fois**, avec les notes du tour 1 et la liste des objections qui les visent.

Chaque rôle relancé répond nommément à au moins une objection empiétant sur son domaine, puis statue sur chacune des siennes : retirée (motif) / maintenue / durcie en veto.

Écris dans `.claude/raffinage/$1-it$2/tour2-<rôle>.md`.

## Étape 3 — arbitrage
Toi seul tranches. Pour chaque désaccord ouvert : `RETENU` (avec le lot porteur) / `REJETÉ` (motif en une phrase) / `REPORTÉ` (vers où). Aucun désaccord sans statut.

Contrôles avant d'écrire :
- chaque veto est **dans le domaine** de son émetteur, sinon requalifie-le en objection ;
- au plus **une** proposition `INNOVATION` ;
- les lots ont des listes de fichiers **disjointes** — sinon renvoie le découpage au `tech-lead` (une seule fois) ;
- tout lot touchant `brain/` est marqué `contrat` et ordonné en premier ;
- il y a **1 à 4 lots** et **8 critères au plus** ; au-delà, l'itération est trop grosse — remonte une proposition de découpage, ne raffine pas un plan-fleuve ;
- chaque critère d'acceptation est `Étant donné / Quand / Alors` et observable ;
- toute valeur métier engagée est tracée jusqu'à sa section de la spec produit.

Si un veto tient encore : écris un bloc `ESCALADE` en tête du plan (les deux options, leur coût, la recommandation de chaque rôle) et **arrête-toi**.

## Étape 4 — le plan
Écris `.claude/raffinage/$1-it$2.plan.md` en suivant exactement `templates/plan-iteration.md`.

## Étape 5 — porte 1, mécanique

Relis ton propre plan et vérifie mécaniquement. Une seule case rouge = tu réécris le plan, sans déranger personne.

- [ ] la phrase de démo tient en une phrase, **sans « et »**
- [ ] **1 à 4 lots** et **8 critères au plus** ; une seule feature touchée, hors lot `contrat`
- [ ] aucun bloc `ESCALADE`
- [ ] listes de fichiers **disjointes**, chaque fichier marqué (N) ou (R)
- [ ] tout lot touchant `brain/` est marqué `contrat` et ordonné en premier
- [ ] chaque lot déclare la signature exacte qu'il expose ou consomme
- [ ] chaque critère est `Étant donné / Quand / Alors`, avec son niveau de test ; un `CA-XXX-n` existant est cité, pas réécrit
- [ ] chaque KR cité a un test nommé au § 7
- [ ] chaque valeur métier du § 4 bis porte sa section source
- [ ] chaque texte visible par l'utilisateur (libellé, placeholder) est écrit dans le contrat de design
- [ ] chaque valeur visuelle est un token `--*` existant, aucune valeur en dur
- [ ] section « hors périmètre » non vide
- [ ] chaque désaccord a un statut
- [ ] le plan tient sous **25 kio** (`wc -c`) — il sera relu par 3 à 6 agents ; au-dessus, coupe la prose, pas les signatures
- [ ] le `dossier.md` existe et tient sous 8 kio ; chaque `MANQUE` remonté par un rôle y a été versé
- [ ] chaque rôle non relancé au tour 2 porte son motif dans le registre

## Étape 6 — porte 2, humaine : tu t'arrêtes

Porte 1 verte, **arrête-toi et attends une validation explicite.** N'enchaîne pas sur `/essaim`. N'écris rien dans `src/features/$1/specification.json`.

Affiche uniquement la **fiche de validation** — elle doit se lire en deux minutes :

1. la phrase de démo ;
2. la tranche : ce qu'elle traverse, de l'écran jusqu'à la persistance ;
3. le tableau des lots (id, titre, nombre de fichiers, `contrat` ou non) ;
4. le hors-périmètre ;
5. les désaccords `REPORTÉ` et la proposition `INNOVATION` s'il y en a une ;
6. le compte d'agents : rôles au tour 1, rôles au tour 2, motif des non-relances ;
7. la ligne : « Plan écrit dans `.claude/raffinage/$1-it$2.plan.md`. Valide, ou dis ce qui doit changer. »

Un bloc `ESCALADE` court-circuite tout : remonte-le tel quel, avec les deux options et leur coût.

## Étape 7 — après validation, tu passes la main sans enchaîner
Marque le plan `validé`, reporte dans `src/features/$1/specification.json` (`goal` raffiné dans `plan.iterations[$2]`, arbitrages structurants dans `implementation.resolved_decisions`, reports dans `implementation.open_questions`) — en compactant dans le même geste si le fichier franchit son plafond.

Puis **arrête-toi** et affiche exactement :

> `/clear` puis `/essaim $1 $2`

Tu ne lances pas `/essaim` toi-même. Le plan sur disque est le passage de relais : l'essaim n'a besoin d'aucune de tes délibérations, et les lui faire relire à chaque appel d'outil est le poste de dépense n° 1 mesuré du dispositif (skill, § Budget de jetons, règle 5).
