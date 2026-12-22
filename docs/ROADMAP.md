# Roadmap — Chrono Artisan

> **Ce fichier est un index, pas un dossier.** Il porte l'ordre de construction et le statut ; le détail vit dans `src/features/<feature>/specification.json`, le raisonnement dans `.claude/raffinage/<feature>-it<N>.revue.md`. Ne duplique pas ici ce qui est là-bas : sa croissance est un défaut, et il a un plafond (`docs/WORKFLOW.md`).

## 0 — Ce qui est déjà tranché

| # | Décision | Portée |
|---|---|---|
| 1 | **Local d'abord.** L'appareil est la vérité ; la sauvegarde Cloudflare KV est silencieuse, différée, et ne fait jamais échouer un geste. | tout |
| 2 | **PWA installable**, pas de magasin. | tout |
| 3 | **Restauration par code de synchronisation** unique — donnée sensible, son usage sur un appareil neuf est une action dangereuse (`docs/WORKFLOW.md`). | tout |
| 4 | **Ordre d'autorité des sources** : `CLAUDE.md` § The product. Feature cadrée : ce roadmap + sa `specification.json` prennent le relais. | tout |
| 5 | **Pas de « vendeur ».** Champ et liste paramétrable abandonnés : portés par la seule spec consolidée, ni par les critères ni par le canonique. | tout |
| 6 | **Socle technique arbitré brique par brique** contre la § 12 — Dexie, Radix, Tailwind ; détail `WORKFLOW.md` § Stack. | tout |
| 7 | **Les points ouverts de la § 14 du doc de critères font foi là-bas**, pas ici (§ 2 bis). | 1 |
| 8 | **Un squelette global, et un seul** (§ 1) — l'**itération 1 de `chronometre`**, pas une feature. Il emporte l'outillage, que rien d'autre ne crée. | tout |
| 9 | **CA-NAV-1→8 est un contrat, pas une feature** — aucune coque livrée d'avance. Établi en § 1. | tout |
| 10 | **« Objet » devient « Création »** — décision utilisateur (2026-08-07), propagée au doc de critères. Canonique inchangé, écart assumé. | tout |
| 11 | **`chronometre` = un seul écran (Accueil)** ; « Nouvelle séance » appartient à `production` (4). Raisonnement : `chronometre-cadrage/tour3-arbitrage.md`. | 1, 4 |
| 12 | **`production` (4) cadrée avant `reglages` (3)** — elle ne dépend que de `cloture` (2). | 3, 4 |
| 13 | **CA-CHR-4 ABROGÉ** (2026-08-28, utilisatrice) — pastilles retirées, CA-CAT-4 réduit à son menu. Remplace la restriction d'`catalogue` it5. Point 25. | 1, 4, 5 |
| 14 | **Retour ADD-01 (2026-08-13)** ajoute CA-CHR-9, CA-LST-8 9, amende CA-CHR-1. Détail : leurs `specification.json`. | 1, 4 |
| 15 | **Machine à états amendée** (`production` it5) : `terminé → démarré` (CA-LST-8), porté par la spec, `CLAUDE.md` et `regles.ts` ensemble. | 4 |
| 16 | **`reglages` cadrée à UNE itération** (2026-08-19) — dérogation au « 3 à 6 » de `/cadrer`, décision utilisateur. | 3 |
| 17 | **Ordre 6 → 7 → 8** — posé 6 → 8 → 7 (2026-08-20), **inversé le 2026-08-26**, décision utilisateur : `statistiques` héritera d'une 5ᵉ bande déjà remplie. | 6, 7, 8 |
| 18 | **`autocompletion-reference` livrée 3/3 (2026-08-23)** — `<datalist>` natif **écarté** malgré le canonique (KR-055). | 1, 4, 5, 10 |
| 19 | **CA-CHR-2 puis -5 amendés** (2026-08-23/24, utilisatrice) — zone d'action, clôture par carte, chrono vivant ; CA-CHR-1 inchangé. `chronometre` rouverte 12→15. | 1, 2 |
| 21 | **Retours utilisatrice du 2026-08-28** (hors itération, 0.3.14) — CA-FIN-7 (h:mm absolue), § 9 (**Jost seule**), CA-CHR-4/-CAT-4 ci-dessus. Détail : doc de critères, points 23 à 26. | tout |
| 22 | **`statistiques` cadrée 6/6, recoupée deux fois (2026-08-28, -29)** — **l'enveloppe** (§ 14 pt 14) répercutée dans `CLAUDE.md` : une règle en a remplacé une. Table **validée avec l'artisane**. | 1, 6, 7, 8 |
| 23 | **`autre` cadrée à 2 itérations (2026-09-02)** — dérogation au « 3 à 6 », décision utilisatrice, sur une dépendance de type : `SourcesJour` gagne `autreImposeMs`, donc `lectures.ts` et `periode.ts` cessent de compiler **ensemble**. Ses six `CA-AUT-n` sont écrits au doc de critères (§ 3 bis, 2026-09-02). | 1, 2, 6, 8, 11 |
| 20 | **`vacances` cadrée à 3 itérations (2026-08-25)** — clé `vacances/<id>`, **axe identifiant** (KR-067) ; « doit suivre » lu **inclusivement**, contre `creneaux` (KR-065). | 7 |
| 24 | **`cloture` rouverte 5→6** (2026-11-19, utilisateur) — renommer une séance **non terminée**, CA-FIN-10 (§ 14 pt 32). Terminée : exclue (KR-030). | 2 |

*(Toute décision structurante tranchée en cadrage ou en raffinage s'ajoute ici en une ligne — et son raisonnement reste dans la spec de la feature.)*

## 1 — Le squelette global

**Livré** comme itération 1 de `chronometre` (2026-08-07) : « L'artisane installe l'app, tape un nom de création, démarre le chrono, tue l'app, la rouvre — la séance est là, avec sa durée. » Il emporte la traversée complète, le contrat de navigation et l'outillage. Jugé par **CA-TEC-1→7 et -9** ; CA-TEC-8 se relève à chaque livraison. Détail : `chronometre-it1.plan.md` et `.revue.md`.

## 2 — Features

Une phrase de démo par feature, sans « et » : c'est le test de dimensionnement. Chaque feature est adossée à une section du doc de critères — aucune inventée, aucun `CA-XXX-n` orphelin.

| # | Feature | « À la fin, l'artisane peut… » | Critères | Écrans | Statut | Dépend de |
|---|---|---|---|---|---|---|
| 1 | `chronometre` | … chronométrer une séance de fabrication étalée sur plusieurs jours. | CA-CHR-1→10 + le squelette (§ 1) | Accueil | 16/16 | — |
| 2 | `cloture` | … savoir si la création qu'elle vient de finir la paie au-dessus du SMIC. | CA-FIN-1→10, CA-FRM-1 2 | Terminer la séance | 6/6 | 1 |
| 3 | `reglages` | … régler le SMIC horaire auquel elle se compare. | CA-SET-1 3 | Réglages | 1/1 | 2 |
| 4 | `production` | … corriger une séance déjà saisie depuis la liste Production. | CA-LST-1→9 | Production, Nouvelle séance | 5/5 | 2 |
| 5 | `catalogue` | … démarrer une séance en un geste sur une création déjà fabriquée. | CA-CAT-1→8 | Catalogue, Modèle d'objet | 9/9 | 4 |
| 6 | `creneaux` | … enregistrer sa journée passée sur un marché. | CA-FRM-3 4 6 | Marché / Boutique, Nouveau créneau | 3/3 | 4 |
| 7 | `vacances` | … déclarer une semaine de fermeture d'atelier. | CA-FRM-5 6 | Vacances, Période de vacances | 3/3 | 6 |
| 8 | `statistiques` | … voir où est parti son temps sur la période qu'elle choisit. | CA-STA-1→6 | Statistiques (3 vues) | 6/6 | 6 |
| 9 | `sauvegarde` | … retrouver tout son atelier sur un téléphone neuf. | CA-SET-2, CA-TEC-9 10 | (bloc Sauvegarde des Réglages) | — | 8 |
| 10 | `autocompletion-reference` | … retrouver une création en tapant trois lettres, sur les deux écrans de saisie. | CA-CHR-4, CA-CAT-4 (réécrits) | Accueil, Nouvelle séance | 3/3 | 5 |
| 11 | `autre` | … rattraper en h:mm le temps « Autre » d'une journée oubliée. | CA-AUT-1→6 | Temps Autre par jour (neuf) | 2/2 | 8 |

**Ne sont pas des features** — elles se tiennent à chaque livraison et entrent dans les critères de **chaque** `specification.json` : navigation (§ 2), charte visuelle (§ 9), accessibilité (§ 10), non-régression (§ 11, huit parcours), definition of done (§ 13).

**Colonnes** — `Écrans` : les `data-screen-label` du canonique (2026-08-06), douze, ce qui recoupe CA-NAV-4. `Statut` : itérations **livrées / prévues** (`k/n`), depuis `plan.iterations[].status`, jamais décidées ici ; `—` = rien de livré.

## 2 bis — Demandes utilisatrice à cadrer

Index seul ; le dossier de chacune est en **§ 14 du doc de critères** (décision 7), où elles s'écrivent **avant** d'être cadrées. Une demande close sort de cette table.

| # | Demande | Va vers |
|---|---|---|
| D3 · D6 | « Autre » **et** fabrication chronométrés pendant un jour de marché/boutique. **Tranchés ensemble le 2026-08-27 : l'enveloppe** (point 14, table ; chevauchement = union des plages). **Validés avec l'artisane le 2026-08-28.** | `statistiques` |
| D4 | À la clôture, le prix du **catalogue pré-remplit** le champ quand la création y figure. | `cloture` |
| D5 | **Orientation ET taille d'écran.** Portrait (point 17) — **arbitré le 2026-09-04** : iPhone, mise en page **pivotée**, reste à cadrer. Taille iPhone X figée (point 26) — rien changé, sources dans `docs/tenue-ecran-sources.md`, suspendue à une observation. | à cadrer |

## 3 — Paliers de version

Sens de chaque `MINOR` : « utilisable de bout en bout à une nouvelle profondeur ». Entre deux paliers seul `PATCH` bouge, +1 par itération.

| Palier | L'app devient… | Atteint à |
|---|---|---|
| **0.1.0** | construite et installable en local, hors ligne, et une séance chronométrée survit au redémarrage. | itération 1 de `chronometre` — le squelette |
| **0.2.0** | une boucle métier fermée : chronométrer, clôturer, savoir si c'est rentable. | fin de `reglages` (3) |
| **0.3.0** | sûre : **le temps de travail** se saisit, se retrouve et se corrige — les quatre catégories enfin capturables. | fin de `creneaux` (6) |
| **0.4.0** | lisible sur la durée : le temps se voit sur des semaines, les **cinq** bandes remplies (décision 17). | fin de `statistiques` (8) |
| **0.5.0** | survivante : l'atelier se retrouve sur un téléphone neuf. | fin de `sauvegarde` (9) |

`vacances` (7) et `autre` (11) n'ont **pas** de palier : ni nouvelle profondeur de lecture, ni catégorie de temps qui manquait. Elles avancent en `PATCH`.

## 4 — Comment on exécute

Une feature à la fois, jamais deux en parallèle. `/cadrer <feature>` → `specification.json` + découpage ; puis par itération `n` : `/raffiner <feature> n` → plan signé, tu valides ; `/essaim <feature> n` → exécution, intégration, qa, revue. **Une commande, une session** — `/clear` entre chaque.

**Ne pas cadrer plusieurs features d'avance.** Le modèle de données bougera au contact du code : tout ce qui aura été cadré avant sera à refaire.

**Comité** : `pm-produit`, `tech-lead`, `ux-designer`, `qa`. **Fini** : `templates/plan-iteration.md`.

## 5 — Hors périmètre

Multi-utilisateur · i18n · thème sombre · magasin d'applications · export comptable · **vendeur** (décision 5) · toute fonction hors doc de critères.
