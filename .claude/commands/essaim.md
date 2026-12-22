---
description: Exécute un plan d'itération approuvé avec un essaim d'agents de développement, un par lot, puis intègre et fait vérifier.
argument-hint: <feature> <numéro d'itération>
---

Exécution du plan `.claude/raffinage/$1-it$2.plan.md`.

## Étape 0 — refus si le plan n'est pas exécutable
Lis le plan. Arrête-toi si :
- il n'est pas marqué **validé** (la porte 2, humaine, n'a pas été franchie) ;
- il contient un bloc `ESCALADE` non résolu ;
- deux lots nomment le même fichier ;
- il dépasse 4 lots ou 8 critères ;
- un lot n'a pas de critères observables ou pas de signature déclarée ;
- il dépasse **25 kio** (`wc -c`) : il va être relu par 3 à 6 agents, un plan-fleuve coûte six fois son poids.

Ne « répare » pas le plan toi-même : renvoie-le à `/raffiner`.

Tu dois arriver ici avec un contexte **neuf** — le plan est le passage de relais, pas la conversation qui l'a produit. Si tu portes encore les délibérations du comité, c'est qu'on a enchaîné sans `/clear` : dis-le, c'est le premier poste de dépense du dispositif (skill, § Budget de jetons, règle 5).

## Étape 1 — le contrat d'abord
S'il existe un lot marqué `contrat` (il touche `brain/`), lance-le **seul** avec `dev-contrat` — pas `dev-lot` — sur la branche d'itération. C'est le poste à effort élevé du pipeline : ce qu'il écrit sera consommé par des agents qui ne pourront plus le questionner.

Attends sa porte qualité verte. Rien d'autre ne démarre avant. Transmets ensuite son compte rendu (signature réellement livrée, sections sources des valeurs métier) à chaque ouvrier de l'étape 2.

## Étape 2 — séquentiel par défaut, essaim si le plan le justifie

Compte les lots restants après le contrat.

- **1 ou 2 lots → un seul `dev-lot`, en séquence.** C'est le cas courant, et c'est très bien : pas de worktree, pas de fusion, pas de blocage croisé. Le parallélisme ne se paie que s'il y a de quoi paralléliser.
- **3 lots ou plus → essaim.** Un worktree git par lot, puis **en une seule fois** un subagent `dev-lot` par lot. Chacun reçoit : le chemin du plan, son identifiant de lot, son worktree, le compte rendu du lot contrat.

**Quatre ouvriers au maximum.** Au-delà, deux vagues : le coût de fusion et de blocages croisés dépasse le gain. L'effort se met dans le découpage et le contrat, pas dans le nombre d'ouvriers — et chaque ouvrier de plus est un contexte complet de plus, pas seulement une tâche de plus.

Chaque ouvrier reçoit **le chemin du plan**, jamais le plan recopié dans son invite : le recopier le fait payer deux fois, une fois chez toi et une fois chez lui.

Tu **ne relaies aucun message entre les agents**. S'ils ont besoin de se parler, le découpage est faux — consigne-le pour le comité.

**Deux agents ne travaillent jamais en parallèle sur le même arbre non commité** dès que l'un d'eux écrit. En mode séquentiel (sans worktree), cette protection n'existe pas : c'est le prix à connaître quand on le choisit.

## Étape 3 — blocages
Un `BLOCAGE` remonté par un `dev-lot` ne se contourne pas en élargissant son périmètre. Tu le mets de côté, tu laisses les autres finir, puis tu le traites au niveau du plan : soit un autre lot le prend, soit ça repart au comité.

## Étape 4 — intégration
Lance `integrateur` : contrôle de propriété des fichiers, fusion dans l'ordre, porte qualité globale.

## Étape 5 — vérification
Lance `qa` en **mode B**, avec un contexte neuf : plan + diff, critère par critère, invariants transverses, respect des périmètres de lots, et le score de mutation sur les fichiers de calcul de `src/brain/` si l'itération y a touché. **Après l'intégrateur, jamais en même temps que lui** sur le même arbre.

Demande-lui explicitement de **ne croire aucun compte rendu** et de rejouer les portes lui-même. C'est la seule dépense du cycle qu'on n'allège pas : elle est la protection contre le faux vert.

## Étape 6 — dossier de revue
Écris `.claude/raffinage/$1-it$2.revue.md` — **15 kio au plus** — et affiche-le :

- **En une ligne** : ce que l'artisane peut faire maintenant qu'elle ne pouvait pas.
- **Critères** : chacun, `VÉRIFIÉ` avec sa preuve ou `NON VÉRIFIÉ` avec ce qui manque.
- **Diff par lot** : fichiers touchés, à comparer à la liste du plan.
- **Valeurs métier livrées** : chacune avec sa section source dans la spec produit.
- **Ce qui a été refusé** : les `REJETÉ` du registre, avec leur motif — c'est ce qu'un relecteur ne peut pas deviner du diff.
- **Ce qui a été reporté** : les `REPORTÉ`, et où ils sont partis.
- **Écarts assumés** et blocages non résolus.
- **Porte qualité** : jest, mutation — vert/rouge, chiffres, scores par fichier. Une ligne quand c'est vert ; seul le bloc fautif quand c'est rouge.
- **`RETOUR-COMITÉ`** : ce que ce découpage a appris pour l'itération suivante, **et le compte d'agents de l'itération entière** — rôles au tour 1, rôles au tour 2, lots, ouvriers, passes d'intégration, revues de tranche. Plafond 12 (skill, § Budget de jetons, règle 7) : un dépassement n'interdit pas de livrer, il s'écrit et il s'explique.

Reporte enfin le résultat dans `src/features/$1/specification.json` → `implementation.iterations_log`, et le statut dans le roadmap.

**Trace de la garde humaine.** Si cette itération achève la feature, son entrée `docs/journaux/features_history.json` porte `validation_humaine: { date, objet }` — écrite **après** que l'humain a validé la tranche (WORKFLOW, étape 7) et **avant** le commit, jamais avant. C'est la seule trace écrite de la porte 2 ; `src/tests/journaux.garde.test.ts` l'exige sur toute feature achevée depuis le 2026-10-17. Une date et un objet (« plan it1–it3 + revue it3 ») : un acte, pas un nom.
