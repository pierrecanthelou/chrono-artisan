# Plan d'itération — `<feature>` · itération `<n>`

> Statut : `porte 1 verte, en attente de validation` | `validé` | `escalade`
> Produit par : pm-produit · tech-lead · ux-designer · qa — le `<date>`
> Exécution : `séquentielle` (1–2 lots) | `essaim` (3–4 lots)
> Taille : `<wc -c>` — **plafond 25 kio**, ce plan est relu en entier par 3 à 6 agents

*Ce plan s'écrit pour des agents qui ont déjà `CLAUDE.md`, `docs/WORKFLOW.md` et la skill `raffinage-iteration` en contexte : **une règle déjà écrite ailleurs ne se re-justifie pas ici**, on la cite. Ce qui doit y être en toutes lettres, parce qu'il n'existe nulle part ailleurs : les signatures, les textes exacts, les noms de tokens, les valeurs métier et leur section source, les listes de fichiers.*

## Fiche de validation *(à lire en deux minutes — le reste du plan est pour les agents)*

| | |
|---|---|
| **Démo** | « À la fin, l'artisane peut ___ » *(une phrase, sans « et »)* |
| **Tranche** | ce qu'elle traverse : écran → service `brain/` → persistance |
| **Lots** | n lots · dont `contrat` : oui/non |
| **Hors périmètre** | … |
| **Reporté** | … |

---

## 0 — Escalade *(uniquement si un veto tient après le tour 2 ; sinon supprimer)*

| | Option A | Option B |
|---|---|---|
| Description | | |
| Coût | | |
| PM / Tech Lead / UX / QA | | |

**Recommandation du comité :** —

---

## 1 — But raffiné

Une phrase : « À la fin de cette itération, l'artisane peut ___. »

## 2 — Hors périmètre

- …
- …

*(Écrit par le PM. Ce qui n'est pas ici sera codé par quelqu'un.)*

## 3 — Contrat de design

Composants utilisés · tokens nommés · textes exacts (libellés, placeholders) · états (défaut / pressé / sélectionné / vide / erreur) · comportement clavier · tenue de l'écran en une hauteur.

*(Écrit par l'UX. Un agent doit pouvoir coder sans inventer un mot ni une valeur.)*

## 4 — Contrats `brain/` touchés

| Contrat | Type | Sens | Signature figée |
|---|---|---|---|
| | service / événement / registre | consomme / émet | |

## 4 bis — Valeurs métier engagées *(si l'itération touche un calcul ou un registre ; sinon supprimer)*

| Valeur | Section source de la spec produit | Critère `CA-XXX-n` | Épinglée où |
|---|---|---|---|
| | | | table dorée / test unitaire |

*(La valeur se lit dans la spec produit, jamais dans le code ni dans un prototype.)*

## 5 — Lots

> Deux lots ne peuvent pas nommer le même fichier. Un lot `contrat` s'exécute seul, en premier.

### Lot 1 — `<id>` `contrat`
- **Ouvrier** : `dev-contrat` (effort élevé, seul, en premier)
- **But** : …
- **Fichiers** : `src/…` (N) · `src/…` (R)
- **Expose / consomme** : signature exacte
- **Critères couverts** : #1, #3

### Lot 2 — `<id>`
- **Ouvrier** : `dev-lot`
- …

*(1 à 4 lots. Au-delà, l'itération est trop grosse : elle se coupe en deux, elle ne se regroupe pas.)*

## 6 — Critères d'acceptation

*(8 au maximum. Au-delà, l'itération n'est pas une tranche. Cite un `CA-XXX-n` existant plutôt que de le réécrire.)*

1. **Étant donné** … **quand** … **alors** … — *niveau : unitaire | contrat | composant | bout-en-bout* — *lot 2*
2. …

## 7 — Tests nommés

| Test | Assertion | Niveau | KR / CA couvert | Lot |
|---|---|---|---|---|
| | | jest / contrat / mutation `brain/` / table dorée | KR-0xx · CA-XXX-n | |

Cas limites à couvrir : vide · très long · doublon · hors ligne · référence orpheline · annulation · double soumission · **deux chronomètres démarrés** · **journée sans entrée** · **quantité nulle** (division par zéro dans le rapport unitaire).

**Non vérifiable en l'état** — critères qu'aucun instrument existant ne couvre (à recopier dans la revue) : …

## 8 — Registre des désaccords

| # | Rôle | Désaccord | Statut | Motif / destination |
|---|---|---|---|---|
| 1 | | | `RETENU` / `REJETÉ` / `REPORTÉ` | |

*(Aucun désaccord ne disparaît sans statut.)*

## 9 — Innovation *(au plus une, sinon supprimer)*

`INNOVATION` — proposition · règle existante infléchie · coût · ce qu'on perd sans elle.

## 10 — Définition de fini

- [ ] Porte qualité verte : `npm run format` → `npm run typecheck` → `npm run lint` → `npm test`
- [ ] `npm run test:mutation` au-dessus de `thresholds.break` *(si l'itération a touché un fichier de calcul de `src/brain/`)* — hors porte de commit, en fin d'itération ; les scores par fichier recopiés dans la revue, aucun en recul (à ±1 mutant près)
- [ ] Toute valeur métier ajoutée est **relue dans la spec produit** et épinglée dans la table dorée, section source citée
- [ ] Tests du § 7 écrits et passants
- [ ] Critères du § 6 cochés un par un
- [ ] Aucune régression sur les tests existants de la feature
- [ ] Aucun fichier touché hors de la liste de son lot
- [ ] Dossier de revue écrit : `.claude/raffinage/<feature>-it<n>.revue.md`

## 11 — Signatures

| Rôle | Verdict | Réserve levée | Tour 2 |
|---|---|---|---|
| PM | | | tenu / `non tenu — aucune objection dans son domaine` |
| Tech Lead | | | |
| UX | | | |
| QA | | | |

**Compte d'agents** : `<n>` au tour 1 · `<n>` au tour 2 — à reprendre dans le `RETOUR-COMITÉ` de la revue (plafond 12 pour l'itération entière).
