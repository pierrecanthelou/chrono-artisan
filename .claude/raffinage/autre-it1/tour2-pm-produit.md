# Tour 2 — `pm-produit` — `autre` it1

**Réponse nommée — tech-lead, objection 1 (KR-074 / CA-AUT-7).** Ce n'est **pas un gonflement** : la correction (4ᵉ énumération de `sourcesPeriodeImpl`) est **déjà dans L1**, donc déjà dans le périmètre budgété d'it1, avec ou sans nouveau critère écrit. La question n'est que **documentaire**.

Je tranche pour **une ligne de QA sur CA-AUT-3**, pas un CA-AUT-7 : le comportement manquant (« un jour ne portant qu'un ajustement figure dans le rapport ») est un **cas limite de construction du jeu de jours**, pas une classe d'observable nouvelle — la promesse « le rapport porte l'ajustement » est déjà portée par la QA de CA-AUT-2. Créer un 7ᵉ critère pour un cas de construction ferait **diverger deux formulations d'une même exigence**. **Reste dans it1**, sans lot ni fichier supplémentaire — le test nommé par la QA suffit comme preuve, adossé à CA-AUT-3.

> **Arbitrage de l'orchestrateur (tour 3) : REJETÉ, au profit du CA-AUT-7 de la QA.** Le motif du PM s'appuie sur « la QA de CA-AUT-2 porte déjà la promesse » — or c'est précisément ce que l'objection du tech-lead réfute : la QA de CA-AUT-2 **présuppose un créneau**, donc un jour déjà construit par `keys()`, et ne dit rien du jour nu. Et CA-AUT-3 gouverne une **autre surface** (le non-effacement d'intervalles à l'écriture) : lui adosser une ligne de QA sur l'agrégation de période ferait tester deux chemins de code sans rapport par un seul critère — quand il casse, sa méthode de QA ne localise plus rien.

**Statue sur mon objection (le « et » de la phrase de démo) — RETIRÉE.** Ce ne sont pas deux comportements joints par commodité : c'est **une action et sa conséquence observable immédiate** dans la même tranche verticale (saisie → `brain/` → persistance → affichage). On ne peut pas démontrer la pose sans montrer le cumul qui bouge — ou se fige, CA-AUT-4. Couper ici donnerait une it1 sans preuve visible et une it1 bis qui ne ferait qu'afficher un état déjà écrit : un lot artificiel.

## Vérification 1 — condition de recevabilité (fichiers verrouillés) : **SATISFAITE**

Le compte « 2 dans `chronometre`, 1 retrait dans `cloture` » était une **unité de changement**, pas un compte de fichiers littéral.

- `chronometre` : `BlocCumulJour.tsx` + `EcranAccueil.tsx` = les 2 composants ; le `.module.css` et le `.test.tsx` sont l'accompagnement **obligé** — on ne passe pas un `<div>` en `<button>` sans toucher son style et son test.
- `cloture` : le « 1 retrait » visait le **geste** (perdre l'`<input>`), qui se matérialise nécessairement en 3 fichiers. `brain/components/index.ts` n'est **pas** un fichier `cloture` : il appartient à L2.

**Aucun fichier à sortir.**

## Vérification 2 — lot L3 unique (`autre` + `chronometre`) : **le découpage tient**

1. `cloture` sort proprement en L2 (extraction pure, `contrat`) — ce n'est jamais une 3ᵉ feature métier, juste un composant qui migre vers `brain/`.
2. `autre` + `chronometre` n'est pas un assemblage de deux features indépendantes glissées dans un lot : c'est **la même tranche verticale**. La décision 4 du cadrage l'a actée précisément pour éviter une 7ᵉ entrée de menu — `chronometre` n'est pas touché par confort d'architecture, il est le **point d'affichage constitutif de CA-AUT-4 et CA-AUT-5**. Séparer produirait une it1 qui pose la donnée sans jamais la montrer.

Le signal de coupe de la skill (> 1 feature hors contrat) est **un signal, pas un veto automatique** — ici il est déjà expliqué par une décision actée, il ne se rejoue pas.
