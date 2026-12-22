import type { HeureHHMM } from './utils/heures'

/**
 * Registre des règles de la machine à états d'une séance, et des créneaux de vente.
 *
 * Ce fichier ne contient que des DONNÉES et les types qu'elles portent : aucune
 * fonction, aucun calcul. Sa contrepartie de vérification est la table dorée
 * `src/brain/regles.golden.test.ts`, qui épingle chaque valeur contre la section
 * de la spec produit d'où elle est relue — et qui tourne dans la porte de commit.
 *
 * Sources (citées ligne à ligne dans la table dorée) :
 *  · STATUTS        → spec consolidée § 3 « Modèle de données », l.135
 *  · TRANSITIONS    → spec consolidée § 1.3 « Machine à états du temps », l.46-54
 *                     (7e ligne l.54, amendement ADD-01 noté l.56)
 *  · LIBELLES_ETAT  → src/features/chronometre/specification.json,
 *                     `plan.design_contract.textes_exacts.libelles_etat_carte` (l.50)
 *  · LIBELLES_STATUT_LIGNE
 *                   → src/features/production/specification.json,
 *                     `plan.design_contract.textes_exacts.libelles_statut_ligne` (l.51)
 *  · RENOMMABLE_PAR_STATUT
 *                   → docs/Atelier - critères d'acceptance.md, CA-FIN-10, l.100
 *                     (croisé avec le § 14 point 32, l.557)
 *  · SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE
 *                   → spec consolidée § 1.5 « Calculs et rapports », l.76
 *  · TYPES_CRENEAU  → spec consolidée § 3 « Modèle de données », l.155
 *  · LIBELLES_TYPE_CRENEAU, TYPE_CRENEAU_DEFAUT
 *                   → docs/Atelier - critères d'acceptance.md, CA-FRM-4, l.135
 *  · HEURE_DEBUT_DEFAUT, HEURE_FIN_DEFAUT
 *                   → spec consolidée § 1.4 « Temps non-productifs », l.65
 *  · CATEGORIES_RAPPORT, LIBELLES_CATEGORIE
 *                   → docs/Atelier - critères d'acceptance.md, CA-STA-3, l.153
 *                     (les mêmes cinq au § 9 « Palette de données », l.191-199)
 *  · CATEGORIE_PAR_TYPE_CRENEAU
 *                   → spec consolidée § 3, l.155 (les deux types) croisée avec
 *                     le doc de critères CA-STA-3, l.153 (les deux catégories)
 *  · LIBELLE_ETAT_AJUSTE
 *                   → docs/Atelier - critères d'acceptance.md, § 3 bis, CA-AUT-5,
 *                     l.80 (le mot d'état) ; graphie affichée arbitrée au § 3 du
 *                     plan .claude/raffinage/autre-it1.plan.md
 *
 * Une valeur ne se modifie jamais ici en premier : spec produit → table dorée
 * (qui rougit) → code. Une valeur absente de la spec se corrige dans la spec.
 *
 * Le seul `import` du fichier est un **type**, `HeureHHMM` : il dit l'unité de la
 * plage horaire par défaut, et `brain/utils/heures.ts` ne dépend de rien (aucune
 * ligne `import`, KR-050), donc aucun cycle n'est possible.
 */

/**
 * Les cinq statuts d'une séance, dans l'ordre de sa vie.
 *
 * Identifiants persistés : formes ASCII des libellés de la spec (« démarré » →
 * `demarre`). Décision de cadrage, tracée dans
 * `src/features/chronometre/specification.json` (brain_contracts, SeanceService).
 * La table dorée vérifie ce passage libellé → identifiant, il n'est pas supposé.
 */
export const STATUTS = ['nouveau', 'demarre', 'pause', 'termine', 'archive'] as const

export type StatutSeance = (typeof STATUTS)[number]

/**
 * Les actions des « boutons de temps ». Union de types : aucune valeur exécutable
 * ne s'y attache, et chacune est épinglée par `TRANSITIONS` dans la table dorée.
 */
export type ActionSeance = 'demarrer' | 'pause' | 'terminer' | 'reprendre' | 'archiver'

export type TransitionSeance = {
	readonly depuis: StatutSeance
	readonly action: ActionSeance
	readonly vers: StatutSeance
}

/**
 * Les sept transitions de la § 1.3, dans l'ordre du tableau.
 *
 * Aucune autre transition n'existe : ce qui n'est pas ici est interdit. Le couple
 * (depuis, action) est unique — la table dorée le vérifie, faute de quoi une
 * bascule serait ambiguë.
 *
 * L'itération 1 n'en consomme aucune : `creerEtDemarrer` crée une séance déjà
 * `demarre`. La fonction de franchissement arrive à l'itération 3, avec
 * pause / reprise (CA-CHR-5).
 *
 * La septième (`termine + reprendre → demarre`) entre à l'itération 5 de
 * `production` : elle vient de l'**amendement ADD-01 de la § 1.3** (l.54, note
 * datée sous le tableau), écrit dans la spec produit AVANT cette ligne-ci et avant
 * la table dorée — CA-LST-8 n'en est que la référence croisée. Elle réutilise
 * l'action `reprendre` plutôt que d'inventer un verbe : le couple reste unique par
 * son `depuis`, et `franchir` n'apprend aucun branchement.
 */
export const TRANSITIONS: readonly TransitionSeance[] = [
	{ depuis: 'nouveau', action: 'demarrer', vers: 'demarre' },
	{ depuis: 'demarre', action: 'pause', vers: 'pause' },
	{ depuis: 'demarre', action: 'terminer', vers: 'termine' },
	{ depuis: 'pause', action: 'reprendre', vers: 'demarre' },
	{ depuis: 'pause', action: 'terminer', vers: 'termine' },
	{ depuis: 'termine', action: 'archiver', vers: 'archive' },
	{ depuis: 'termine', action: 'reprendre', vers: 'demarre' },
]

/**
 * État affiché par la carte de séance de l'Accueil — trois valeurs, pas cinq.
 *
 * Ce n'est **pas** `StatutSeance` : la carte ne montre que ce qui se passe *en ce
 * moment*, et `attenteAutre` n'est pas un statut de séance du tout (la séance
 * reste `pause` pendant qu'un chrono « Autre » tourne). Deux registres distincts
 * parce que deux sources distinctes — la spec consolidée pour l'un, le contrat de
 * design pour l'autre.
 */
export type EtatCarteSeance = 'enCours' | 'enPause' | 'attenteAutre'

/**
 * Les trois libellés d'état de la carte de séance.
 *
 * Source : `src/features/chronometre/specification.json`,
 * `plan.design_contract.textes_exacts.libelles_etat_carte` (l.50) — arbitré au
 * cadrage, confirmé au raffinage de l'itération 3. Le design canonique
 * (`project/Atelier Artisan.dc.html` l.1013-1014) n'en est qu'une **provenance de
 * rendu** : un prototype ne fait jamais foi sur un texte pas plus que sur un
 * nombre. Chaque valeur est épinglée dans `regles.golden.test.ts`.
 *
 * Les trois d'un coup, bien que `attenteAutre` ne soit rendu qu'à l'itération 5 :
 * un registre est une donnée, il se pose entier ou il n'est pas un registre.
 */
export const LIBELLES_ETAT: Readonly<Record<EtatCarteSeance, string>> = {
	enCours: 'En cours',
	enPause: 'En pause',
	attenteAutre: 'En attente · autre en cours',
}

/**
 * Sous-texte d'une ligne de la liste Production, par statut persisté (CA-LST-1).
 *
 * Registre **séparé** de `LIBELLES_ETAT`, et le veto architectural qui l'a séparé
 * tient en une phrase : les deux n'ont pas le même axe. `LIBELLES_ETAT` décrit ce
 * qui se passe *en ce moment* sur la carte de l'Accueil (`EtatCarteSeance`, dont
 * `attenteAutre` n'est même pas un statut persisté) ; celui-ci décrit le
 * `StatutSeance` **écrit sur l'appareil** d'une ligne de liste. `demarre` et
 * `pause` y portent volontairement le même texte que là-bas : deux sources, jamais
 * un couplage — la carte d'Accueil et la ligne de liste n'ont aucune raison de
 * changer ensemble, et les fusionner romprait la table dorée de l'autre.
 *
 * `archive` est exclu **par le type**, pas par une cinquième entrée morte : une
 * séance archivée n'est jamais listée (`listerSeances` l'écarte), donc son
 * sous-texte n'existe pas. `Exclude<StatutSeance, 'archive'>` fait de cette règle
 * une erreur de compilation plutôt qu'une chaîne jamais rendue.
 *
 * Source : `src/features/production/specification.json`,
 * `plan.design_contract.textes_exacts.libelles_statut_ligne` (l.51), lui-même
 * reporté du plan de raffinage `.claude/raffinage/production-it1.plan.md` § 3.D —
 * même précédent que `LIBELLES_ETAT`, sourcé à son propre plan. Le design
 * canonique ne les montre pas : son écran Production ne dessine qu'un seul jeu de
 * lignes factices. L'ordre des quatre entrées est celui de la source.
 */
export const LIBELLES_STATUT_LIGNE: Readonly<Record<Exclude<StatutSeance, 'archive'>, string>> = {
	demarre: 'En cours',
	pause: 'En pause',
	termine: 'Dernier jour travaillé',
	nouveau: 'Pas encore démarrée',
}

/**
 * Le droit au **renommage** d'une séance, par statut persisté — itération 6 de
 * `cloture`.
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, CA-FIN-10 (§ 4, l.100) —
 * « Une séance **non terminée** (nouvelle, démarrée ou en pause) se **renomme** […]
 * Une séance terminée ou archivée ne se renomme pas. » —, croisé avec le § 14
 * point 32 (l.557), qui nomme les mêmes trois statuts. La spec consolidée est
 * muette. Chaque valeur est épinglée dans `regles.golden.test.ts`.
 *
 * **Pourquoi la limite** (KR-030) : la séance et le modèle du catalogue se
 * rejoignent par le **nom**. Une séance jamais close n'a encore rien créé — le
 * modèle naît à la clôture, depuis le nom ; renommer une séance close déplacerait
 * ses chiffres d'une création à l'autre (moyennes par référence) et laisserait au
 * catalogue un modèle mal nommé. Une séance terminée puis **reprise** (CA-LST-8)
 * est de nouveau `demarre`, donc renommable, à la lettre du critère.
 *
 * Un `Record` complet plutôt qu'une liste des statuts admis : le compilateur exige
 * une valeur pour chacun des cinq, si bien qu'un sixième statut ne peut pas entrer
 * sans que son droit au renommage soit décidé — et la table dorée épingle aussi
 * les deux **refus**. C'est ce registre, et lui seul, que lisent la garde du
 * service (`seance/renommage.ts`) et l'affordance de l'écran : jamais une garde
 * recopiée, jamais un mode d'écran (`archive` s'ouvre en mode clôture, KR-024).
 */
export const RENOMMABLE_PAR_STATUT: Readonly<Record<StatutSeance, boolean>> = {
	nouveau: true,
	demarre: true,
	pause: true,
	termine: false,
	archive: false,
}

/**
 * SMIC horaire de référence par **défaut**, en euros par heure.
 *
 * Source : spec consolidée § 1.5 « Calculs et rapports », l.76 — « Valeur par
 * défaut du SMIC horaire de référence : 9,4 €/h (modifiable, § 3 "Paramètres
 * utilisatrice") ». Confirmée par le doc de critères § 1, ligne « SMIC de
 * référence ». Épinglée valeur par valeur dans `regles.golden.test.ts`, qui la
 * relit dans la source et non ici.
 *
 * **Défaut, pas constante** : CA-SET-1 la rend modifiable et la répercute
 * immédiatement sur l'indicateur de clôture — d'où le nom, qui dit « défaut »
 * plutôt que de laisser croire à une règle immuable.
 *
 * Depuis l'itération 1 de `reglages`, elle est la valeur de **repli** et non plus la
 * valeur lue : `ReglagesService.smicReference()` la passe en paramètre de défaut à
 * `smicUtilisable` (`brain/utils/smic.ts`), qui la rend quand l'appareil ne porte
 * aucune préférence — ou qu'il en porte une illisible (`null`, `'abc'`, `0`, `-3`,
 * `NaN` — KR-045). C'est le **seul** endroit du produit d'où ce nombre est lu : ni
 * l'écran de clôture, ni `useSmicReference`, ni la garde pure ne le recopient.
 *
 * Rendre la valeur modifiable ne contredit pas une ligne de la table dorée : la spec
 * consolidée § 1.5 l.76 écrit elle-même « modifiable ». La **valeur courante de
 * L’artisane** n'entre pas ici — une donnée utilisateur n'est pas un registre.
 *
 * L'unité est dans le nom : euros **par heure**. Un taux à la minute serait
 * soixante fois faux, et un nombre nu ne le dirait pas.
 */
export const SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE = 9.4

/*
 * ---------------------------------------------------------------------------
 * Créneaux de vente (marché / boutique) — registre posé ENTIER à l'itération 1
 * de `creneaux` (« un registre se pose entier ou il n'est pas un registre »,
 * précédent `LIBELLES_ETAT`), et épinglé valeur par valeur dans
 * `regles.golden.test.ts` DANS LE MÊME LOT, sonde exécutée.
 *
 * Les cinq entrées ci-dessous ne produisent que des mutants de littéraux : ils
 * mesurent une densité de données, pas la qualité des tests. Elles sont donc
 * sorties du dénominateur du score de mutation par mutateur — jamais par fichier
 * entier — et le `restore` est posé immédiatement après la dernière, pour que les
 * `ConditionalExpression` et les `ArithmeticOperator` du fichier continuent d'être
 * générés. La contrepartie est la table dorée, qui tourne, elle, dans la porte de
 * commit.
 * ---------------------------------------------------------------------------
 */

// Stryker disable StringLiteral,ArrayDeclaration: registre de donnees pures (types de creneau, libelles, plage horaire par defaut) — epingle valeur par valeur dans src/brain/regles.golden.test.ts

/**
 * Les deux types d'un créneau de vente, dans l'ordre de la spec.
 *
 * Source : spec consolidée § 3 « Modèle de données », l.155, bloc
 * `CréneauVente (marché / boutique)` — « ├── type : marché | boutique ».
 *
 * Identifiants persistés : formes ASCII des libellés de la spec (« marché » →
 * `marche`), même convention que `STATUTS`. La table dorée vérifie ce passage
 * libellé → identifiant, il n'est pas supposé.
 *
 * Les deux d'un coup, et c'est ce qui a fait tomber le découpage en cinq
 * itérations proposé au cadrage : un `it1` à type figé sur « Marché » aurait
 * livré ce registre à moitié.
 */
export const TYPES_CRENEAU = ['marche', 'boutique'] as const

export type TypeCreneau = (typeof TYPES_CRENEAU)[number]

/**
 * Graphie **affichée** d'un type de créneau — sur le contrôle segmenté du
 * formulaire comme sur la pastille de la ligne de liste (CA-FRM-4 : « la ligne
 * porte la bonne étiquette »).
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, CA-FRM-4, l.135 — « le type
 * est **Marché ou Boutique** ». Source **distincte** de `TYPES_CRENEAU` et assumée
 * comme telle : la spec consolidée écrit ces mots en minuscules parce qu'elle
 * décrit un modèle de données, pas un écran ; le doc de critères est le seul des
 * deux à porter la graphie affichée, et il gagne sur toute contradiction
 * (CLAUDE.md § The product). Le design canonique `project/Atelier Artisan.dc.html`
 * (l.1150) n'est qu'une provenance de rendu : un `.dc.html` ne fait foi ni sur un
 * nombre ni sur un texte (KR-051).
 */
export const LIBELLES_TYPE_CRENEAU: Readonly<Record<TypeCreneau, string>> = {
	marche: 'Marché',
	boutique: 'Boutique',
}

/**
 * Type coché à l'ouverture du formulaire de création.
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, CA-FRM-4, l.135 — « un seul
 * actif, **Marché par défaut** ». La spec consolidée est muette là-dessus.
 *
 * **Défaut, pas constante** : l’artisane bascule sur « Boutique » d'un geste, et ce
 * choix-là est une donnée utilisateur, jamais une entrée de ce registre.
 */
export const TYPE_CRENEAU_DEFAUT: TypeCreneau = 'marche'

/**
 * Heure de début proposée d'emblée par le formulaire de créneau.
 *
 * Source : spec consolidée § 1.4 « Temps non-productifs », l.65, ligne
 * « Marché / Boutique » — « plage horaire (heure de début et de fin, **défaut
 * 9h–19h**) ». La spec écrit « 9h », le registre écrit `09:00` : c'est la forme
 * qu'un `<input type="time">` rend et consomme, et le passage de l'une à l'autre
 * est vérifié par la table dorée, jamais supposé.
 *
 * **Ne vient PAS du prototype** (`fm.start || '09:00'`, canonique l.1145), dont
 * les données sont déclarées non portables par la doc du bundle elle-même —
 * c'est précisément le mode de panne que KR-051 nomme.
 */
export const HEURE_DEBUT_DEFAUT: HeureHHMM = '09:00'

/**
 * Heure de fin proposée d'emblée. Même source, **même ligne** que
 * `HEURE_DEBUT_DEFAUT` : spec consolidée § 1.4, l.65, « défaut 9h–19h ».
 *
 * La table dorée vérifie aussi que cette plage est **valide** au sens de
 * CA-FRM-3 (la fin suit strictement le début) : une plage par défaut invalide
 * ouvrirait le formulaire sur un garde-fou déjà rouge, sans que l’artisane ait rien
 * saisi de travers.
 */
export const HEURE_FIN_DEFAUT: HeureHHMM = '19:00'

// Stryker restore StringLiteral,ArrayDeclaration

/*
 * ---------------------------------------------------------------------------
 * Catégories du rapport de période — registre posé ENTIER à l'itération 2 de
 * `statistiques` (« un registre se pose entier ou il n'est pas un registre »,
 * précédent `LIBELLES_ETAT`), et épinglé valeur par valeur dans
 * `regles.golden.test.ts` DANS LE MÊME LOT, sonde exécutée.
 *
 * Ici et non dans un `categories.ts` séparé : c'est l'amendement du désaccord
 * nº 3 du plan `statistiques-it2` — séparés, l'ajout d'un troisième type de
 * créneau ferait éditer deux registres, et `CATEGORIE_PAR_TYPE_CRENEAU` est
 * précisément la charnière entre les deux.
 *
 * SECOND bloc `Stryker disable`, distinct de celui des créneaux : il porte
 * `ObjectLiteral` en plus de `StringLiteral` et `ArrayDeclaration`, sans quoi les
 * deux `Record` ci-dessous resteraient mutés (désaccord nº 10). Le `restore` est
 * posé immédiatement après la dernière entrée, pour que les `ConditionalExpression`
 * et les `ArithmeticOperator` du fichier continuent d'être générés. La contrepartie
 * est la table dorée, qui tourne, elle, dans la porte de commit.
 * ---------------------------------------------------------------------------
 */

// Stryker disable StringLiteral,ObjectLiteral,ArrayDeclaration: registre de donnees pures (categories du rapport, libelles affiches, projection type de creneau -> categorie) — epingle valeur par valeur dans src/brain/regles.golden.test.ts

/**
 * Les cinq catégories du rapport de période, dans l'ordre de la source.
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, § 7 « Statistiques »,
 * CA-STA-3, l.153 — « Cinq catégories — Production, Autre, Marché, Boutique,
 * Vacances ». Les cinq mêmes entrées, dans le même ordre, se relisent au § 9
 * « Palette de données — les cinq catégories » (l.191-199), qui leur attache une
 * teinte chacune ; les teintes, elles, vivent dans `src/styles/tokens/couleurs.css`
 * et sont épinglées par `tokens.garde.test.ts`, jamais ici.
 *
 * Identifiants persistés : formes ASCII des libellés de la source (« Marché » →
 * `marche`), même convention que `STATUTS` et `TYPES_CRENEAU`. La table dorée
 * vérifie ce passage libellé → identifiant, il n'est pas supposé.
 *
 * **L'ordre est un contrat**, pas une commodité d'écriture : c'est l'ordre des
 * lignes du rapport, et c'est aussi l'ordre qui tranche les égalités de la
 * répartition au prorata (`brain/utils/rapport.ts`, KR-073). Le réordonner
 * changerait un nombre affiché.
 */
export const CATEGORIES_RAPPORT = ['production', 'autre', 'marche', 'boutique', 'vacances'] as const

export type CategorieRapport = (typeof CATEGORIES_RAPPORT)[number]

/**
 * Les quatre catégories qui portent du **temps de travail**.
 *
 * Source : spec consolidée § 1.4 « Temps non-productifs », l.68 — « Le temps de
 * travail total d'une période regroupe : fabrication + Autre + marché + boutique.
 * Les vacances en sont exclues. » Confirmé par le doc de critères § 14 point 14,
 * cas 7 : une période de vacances est un **marqueur**, jamais une enveloppe.
 *
 * `Exclude<…, 'vacances'>` et non un cinquième registre : l'exclusion devient une
 * erreur de compilation là où elle compte (une ligne de rapport « Vacances » ne
 * peut pas s'écrire), au lieu d'une seconde liste qui divergerait de la première.
 */
export type CategorieTemps = Exclude<CategorieRapport, 'vacances'>

/**
 * Graphie **affichée** d'une catégorie — libellé de la ligne du rapport, et de
 * toute légende qui la nomme (CA-STA-4 : la légende est identique d'une vue à
 * l'autre).
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, CA-STA-3, l.153, et le
 * tableau du § 9 l.193-199 qui reprend les cinq mêmes mots en tête de ligne. La
 * spec consolidée écrit, elle, « fabrication, Autre, marché, boutique » (§ 1.5,
 * l.84) et « travail manuel » (§ 1.6, l.89) : deux graphies de modèle de données,
 * et le doc de critères gagne sur toute contradiction (CLAUDE.md § The product).
 * C'est pourquoi `production` s'affiche « Production » et non « Fabrication ».
 *
 * Les **cinq**, bien que la vue Rapport n'en rende que quatre à cette itération :
 * un registre se pose entier, et `vacances` porte déjà sa teinte et sa place au
 * § 9. La ligne Vacances du rapport, elle, n'est pas produite — son unité n'est
 * pas tranchée (KR-070).
 */
export const LIBELLES_CATEGORIE: Readonly<Record<CategorieRapport, string>> = {
	production: 'Production',
	autre: 'Autre',
	marche: 'Marché',
	boutique: 'Boutique',
	vacances: 'Vacances',
}

/**
 * À quelle catégorie de temps compte un créneau de vente, selon son type.
 *
 * Sources croisées, et c'est tout le contenu de ce registre : la spec consolidée
 * § 3, l.155 énumère les deux types de créneau (« ├── type : marché | boutique »)
 * et le doc de critères CA-STA-3, l.153 énumère les catégories du rapport, dont
 * « Marché » et « Boutique ». La projection est donc l'identité — et c'est
 * exactement pour cela qu'elle est **écrite** plutôt que devinée : un troisième
 * type de créneau, ou une catégorie qui cesserait de porter le nom de son type,
 * ferait de ce raccourci un défaut silencieux. `Record<TypeCreneau, …>` rend
 * l'oubli d'un type impossible à compiler.
 *
 * Elle vit ici, adjacente à `TYPES_CRENEAU`, pour que l'ajout d'un type se voie
 * d'un seul coup d'œil sur ses deux conséquences (désaccord nº 3 du plan
 * `statistiques-it2`).
 */
export const CATEGORIE_PAR_TYPE_CRENEAU: Readonly<Record<TypeCreneau, CategorieTemps>> = {
	marche: 'marche',
	boutique: 'boutique',
}

// Stryker restore StringLiteral,ObjectLiteral,ArrayDeclaration

/*
 * ---------------------------------------------------------------------------
 * État du temps « Autre » d'une journée — registre d'UNE entrée, posé à
 * l'itération 1 de `autre` et épinglé dans `regles.golden.test.ts` DANS LE MÊME
 * LOT, sonde exécutée.
 *
 * TROISIÈME bloc `Stryker disable`, distinct des deux précédents et posé au plus
 * près : il ne porte que `StringLiteral`, la seule famille de mutants qu'une
 * constante de chaîne produit. Le `restore` suit immédiatement, pour que les
 * `ConditionalExpression` et les `ArithmeticOperator` du fichier continuent d'être
 * générés.
 * ---------------------------------------------------------------------------
 */

// Stryker disable StringLiteral: registre de donnee pure (libelle d etat d une journee ajustee) — epingle valeur par valeur dans src/brain/regles.golden.test.ts

/**
 * Le libellé d'état d'une journée dont le temps « Autre » a été **ajusté** —
 * pastille de la ligne de l'écran « Temps « Autre » » et pastille du cumul de
 * l'Accueil (CA-AUT-5).
 *
 * Source : `docs/Atelier - critères d'acceptance.md`, § 3 bis, CA-AUT-5, l.80 —
 * « L'écran **nomme l'état** (« ajusté ») plutôt que d'effacer silencieusement le
 * temps mesuré ; l'Accueil le signale au cumul du jour. » Le critère porte le
 * **mot**, en minuscule dans sa phrase ; la graphie affichée — capitale de tête,
 * la forme d'une pastille posée seule — vient du contrat de design du plan
 * d'itération (§ 3, validé par l'utilisatrice le 2026-09-02). Deux sources,
 * exactement comme `TYPES_CRENEAU` et `LIBELLES_TYPE_CRENEAU`, et la table dorée
 * vérifie le passage de l'une à l'autre au lieu de le supposer.
 *
 * **Un seul export pour deux surfaces**, et c'est le point : l'écran de la feature
 * `autre` et le bloc de cumul de la feature `chronometre` affichent le même mot.
 * Recopié dans l'une des deux, il divergerait de l'autre sans qu'aucun test ne
 * rougisse — un texte partagé entre deux features est un contrat `brain/`, jamais
 * une chaîne de composant (plan d'itération § 8, désaccord 10).
 *
 * Registre **distinct** de `LIBELLES_ETAT` : celui-là décrit l'état d'une SÉANCE
 * sur la carte de l'Accueil, celui-ci l'état du temps « Autre » d'une JOURNÉE. Les
 * fondre ferait changer la pastille d'un écran avec celle de l'autre.
 */
export const LIBELLE_ETAT_AJUSTE = 'Ajusté'

// Stryker restore StringLiteral

/**
 * Cible du chronomètre — union discriminée. Un seul chronomètre tourne à la fois,
 * tous types confondus (spec consolidée § 1.3, dernier paragraphe) : cette
 * exclusivité est une propriété du schéma de persistance, la clé unique
 * `chrono/intervalle-actif`, jamais une règle vérifiée après coup.
 *
 * Le membre `{ type: 'autre' }` est déclaré dès l'itération 1 parce qu'il est ce
 * qui rend l'union discriminée nécessaire ; l'itération 5 l'implémente et lui
 * donne son champ (CA-CHR-6/7/8).
 *
 * `idSeanceLiee` porte le `séance_liée (optionnel)` de la spec consolidée § 3
 * (l.147-151) : « Autre » peut être lancé depuis l'écran d'une séance — qu'il met
 * en pause — ou de façon autonome (§ 1.4, l.64). `null` est donc un cas nominal,
 * pas une absence de donnée, et c'est pourquoi le champ est requis et nullable
 * plutôt qu'optionnel : « autonome » se décide à l'ouverture de l'intervalle, il
 * ne se devine pas à la lecture.
 *
 * Aucun geste de l'itération 5 ne le renseigne — l'Accueil ouvre toujours un
 * « Autre » autonome. Le rattachement viendra avec l'écran de séance
 * (feature `production`).
 */
export type CibleChrono =
	| { readonly type: 'seance'; readonly idSeance: string }
	| { readonly type: 'autre'; readonly idSeanceLiee: string | null }
