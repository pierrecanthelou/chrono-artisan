import {
	CATEGORIE_PAR_TYPE_CRENEAU,
	CATEGORIES_RAPPORT,
	HEURE_DEBUT_DEFAUT,
	HEURE_FIN_DEFAUT,
	LIBELLE_ETAT_AJUSTE,
	LIBELLES_CATEGORIE,
	LIBELLES_ETAT,
	LIBELLES_STATUT_LIGNE,
	LIBELLES_TYPE_CRENEAU,
	RENOMMABLE_PAR_STATUT,
	SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE,
	STATUTS,
	TRANSITIONS,
	TYPE_CRENEAU_DEFAUT,
	TYPES_CRENEAU,
	type CategorieTemps,
} from './regles'

/**
 * TABLE DORÉE — machine à états d'une séance, et libellés d'état de sa carte.
 *
 * Elle épingle, valeur par valeur, les trois registres de `src/brain/regles.ts`.
 * Elle n'appelle aucune fonction du domaine : ce n'est pas un test de comportement,
 * et ce n'est surtout pas un instantané — un instantané se régénère depuis le code
 * et enregistrerait le défaut au lieu de le refuser.
 *
 * Sens d'écriture : spec produit → cette table → le code. Jamais l'inverse.
 *
 * SOURCES — deux sections distinctes, citées séparément :
 *
 *  · STATUTS ......... project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 3 « Modèle de données », l.135, dans le bloc `Séance` :
 *                          « ├── statut : nouveau | démarré | pause | terminé | archivé »
 *
 *  · TRANSITIONS ..... project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 1.3 « Machine à états du temps ("boutons de temps") »,
 *                      tableau l.46-54 (en-tête l.46, sept lignes l.48-54) :
 *                          | État actuel | Action     | Nouvel état |
 *                          | Nouveau     | Démarrer   | Démarré     |
 *                          | Démarré     | Pause      | Pause       |
 *                          | Démarré     | Terminer   | Terminé     |
 *                          | Pause       | Reprendre  | Démarré     |
 *                          | Pause       | Terminer   | Terminé     |
 *                          | Terminé     | Archiver   | Archivé     |
 *                          | Terminé     | Reprendre  | Démarré     |
 *                      La septième ligne (l.54) est un AMENDEMENT de la spec
 *                      produit, daté et motivé sous le tableau (note l.56) :
 *                          « Amendement ADD-01 (retour utilisatrice, 2026-08-13)
 *                            — la ligne « Terminé | Reprendre | Démarré » complète
 *                            le tableau : reprendre une séance déjà déclarée
 *                            terminée est un geste du produit (CA-LST-8, doc de
 *                            critères), et cette reprise conserve la quantité et le
 *                            prix unitaire déjà enregistrés (CA-LST-9). »
 *                      Sens d'écriture tenu, et vérifiable dans l'ordre des
 *                      commits : la § 1.3 a été amendée AVANT cette table, et cette
 *                      table AVANT `regles.ts` (production-it5.plan.md § 4 bis).
 *                      `CA-LST-8` est une référence CROISÉE, jamais la source
 *                      première du registre : c'est la § 1.3 qui porte la machine à
 *                      états, ici comme pour les six lignes d'origine.
 *
 *  · LIBELLES_ETAT .. src/features/chronometre/specification.json,
 *                      `plan.design_contract.textes_exacts.libelles_etat_carte`,
 *                      l.50, tableau de trois libellés dans l'ordre :
 *                          ["En cours", "En pause", "En attente · autre en cours"]
 *                      Source **distincte** des deux précédentes, et assumée comme
 *                      telle : la § 1.3 de la spec consolidée porte la machine à
 *                      états, jamais les libellés d'affichage d'une carte — les y
 *                      lire serait un sourcing faux (arbitré au raffinage it1, l'it3
 *                      n'a fait que le confirmer). Le design canonique
 *                      `project/Atelier Artisan.dc.html` l.1013-1014 n'est qu'une
 *                      provenance de rendu : un `.dc.html` ne fait foi ni sur un
 *                      nombre ni sur un texte.
 *
 *  · LIBELLES_STATUT_LIGNE
 *  ................. src/features/production/specification.json,
 *                      `plan.design_contract.textes_exacts.libelles_statut_ligne`,
 *                      l.51, quatre libellés dans l'ordre de la source :
 *                          « demarre → « En cours » ; pause → « En pause » ;
 *                            termine → « Dernier jour travaillé » ;
 *                            nouveau → « Pas encore démarrée ». archive exclu par
 *                            le type (Exclude<StatutSeance,'archive'>), jamais une
 *                            5e entrée morte. »
 *                      Cette entrée de spec est elle-même le report du § 3.D du
 *                      plan validé `.claude/raffinage/production-it1.plan.md` —
 *                      report exécuté AVANT l'écriture de cette table, donc le
 *                      sens spec → table dorée → code est tenu, pas contourné.
 *                      Source **distincte** de LIBELLES_ETAT et assumée comme
 *                      telle : les deux registres n'ont pas le même axe
 *                      (`StatutSeance` persisté ici, `EtatCarteSeance` affiché
 *                      là-bas), et `demarre`/`pause` y portent le même texte par
 *                      coïncidence de source, jamais par couplage. Le design
 *                      canonique ne les montre pas du tout : son écran Production
 *                      ne dessine qu'un seul jeu de lignes factices.
 *
 *  · SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE
 *  ................. project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 1.5 « Calculs et rapports », l.76 :
 *                          « - Valeur par défaut du SMIC horaire de référence :
 *                            9,4 €/h (modifiable, § 3 « Paramètres utilisatrice ») »
 *                      Confirmée par docs/Atelier - critères d'acceptance.md § 1
 *                      « Vocabulaire », ligne « SMIC de référence » (l.26) :
 *                          « Le taux horaire cible, paramétrable, contre lequel se
 *                            mesure la rentabilité d'une séance. Valeur par défaut :
 *                            9,4 €/h. »
 *                      Les deux documents d'autorité la portent (KR-013) — elle ne
 *                      vient NI de `CLAUDE.md`, NI du prototype, NI du code.
 *
 *  · TYPES_CRENEAU ... project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 3 « Modèle de données », l.155, dans le bloc
 *                      `CréneauVente (marché / boutique)` :
 *                          « ├── type : marché | boutique »
 *
 *  · LIBELLES_TYPE_CRENEAU et TYPE_CRENEAU_DEFAUT
 *  ................. docs/Atelier - critères d'acceptance.md, § 6 « Créneaux et
 *                      périodes : garde-fous de saisie », CA-FRM-4, l.135 :
 *                          « Créneau : le type est **Marché ou Boutique**, un seul
 *                            actif, Marché par défaut. »
 *                      Source **distincte** de la précédente, et assumée comme
 *                      telle : la spec consolidée est MUETTE sur la graphie
 *                      affichée (elle écrit « marché | boutique » en minuscules,
 *                      forme du modèle de données) et muette sur le défaut. Le doc
 *                      de critères gagne sur toute contradiction (CLAUDE.md
 *                      § The product), et c'est lui qui porte les deux.
 *
 *  · HEURE_DEBUT_DEFAUT / HEURE_FIN_DEFAUT
 *  ................. project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 1.4 « Temps non-productifs », l.65, ligne
 *                      « Marché / Boutique » du tableau :
 *                          « | Marché / Boutique | Type (marché ou boutique), date,
 *                            plage horaire (heure de début et de fin, défaut 9h–19h)
 *                            | Entité indépendante, non rattachée à une séance | »
 *                      La spec écrit « 9h–19h » ; le registre écrit « 09:00 » et
 *                      « 19:00 », la forme d'un `<input type="time">`. Ce passage
 *                      est exactement ce que la table vérifie — la valeur attendue
 *                      se DÉRIVE de l'écriture de la spec, jamais du littéral du
 *                      code (même discipline que « 9,4 » → `9.4`).
 *
 *  · CATEGORIES_RAPPORT, LIBELLES_CATEGORIE et CategorieTemps
 *  ................. docs/Atelier - critères d'acceptance.md, § 7 « Statistiques »,
 *                      CA-STA-3, l.153 :
 *                          « Cinq catégories — Production, Autre, Marché,
 *                            Boutique, Vacances — une teinte distincte chacune,
 *                            prises dans la palette de données de la section 9 »
 *                      Les cinq mêmes mots, dans le même ordre, en tête de ligne
 *                      du tableau du § 9 « Palette de données — les cinq
 *                      catégories » (l.193-199). Les TEINTES de ce tableau ne sont
 *                      pas recopiées ici : elles vivent dans les tokens et sont
 *                      épinglées par `tokens.garde.test.ts` — une table dorée
 *                      couvre la surface neutralisée, ni moins NI PLUS.
 *                      La spec consolidée écrit, elle, « fabrication » (§ 1.5,
 *                      l.84) et « travail manuel » (§ 1.6, l.89) : deux graphies
 *                      de modèle de données, et le doc de critères gagne sur toute
 *                      contradiction (CLAUDE.md § The product). D'où « Production ».
 *                      L'exclusion de `vacances` du temps de travail, elle, vient
 *                      de la spec consolidée § 1.4 « Temps non-productifs », l.68 :
 *                          « Le temps de travail total d'une période regroupe :
 *                            fabrication + Autre + marché + boutique. Les vacances
 *                            en sont exclues. »
 *                      confirmée par le doc de critères § 14 point 14, cas 7 (une
 *                      période de vacances est un marqueur, jamais une enveloppe).
 *
 *  · CATEGORIE_PAR_TYPE_CRENEAU
 *  ................. les DEUX sources croisées, et c'est tout son contenu :
 *                      project/uploads/specifications-consolidees-app-artisan (1).md
 *                      § 3, l.155 pour les types (« ├── type : marché | boutique »),
 *                      docs/Atelier - critères d'acceptance.md CA-STA-3, l.153 pour
 *                      les catégories (« Marché, Boutique »). La projection est
 *                      l'identité ; elle est écrite plutôt que devinée parce qu'un
 *                      troisième type de créneau la rendrait fausse en silence.
 *
 *  · LIBELLE_ETAT_AJUSTE
 *  ................. docs/Atelier - critères d'acceptance.md, § 3 bis
 *                      « Rattrapage du temps "Autre" », CA-AUT-5, l.80 :
 *                          « L'écran **nomme l'état** (« ajusté ») plutôt que
 *                            d'effacer silencieusement le temps mesuré ; l'Accueil
 *                            le signale au cumul du jour. »
 *                      Le critère porte le MOT d'état, en minuscule dans sa phrase.
 *                      La graphie **affichée** — capitale de tête, la forme d'une
 *                      pastille posée seule — vient du contrat de design du plan
 *                      d'itération `.claude/raffinage/autre-it1.plan.md` § 3
 *                      (validé par l'utilisatrice le 2026-09-02, ligne « Pastille
 *                      d'état »). Deux sources, exactement comme `TYPES_CRENEAU`
 *                      (modèle de données) et `LIBELLES_TYPE_CRENEAU` (graphie
 *                      affichée) : l'assertion ci-dessous DÉRIVE la seconde de la
 *                      première, elle ne recopie pas le littéral de `regles.ts`.
 *                      La spec consolidée est muette — le § 1.5 ne connaît pas
 *                      d'état « ajusté » —, et le design canonique
 *                      `project/Atelier Artisan.dc.html` ne porte aucun écran
 *                      « Autre » : il n'est source de rien ici (KR-013).
 *
 *  · RENOMMABLE_PAR_STATUT
 *  ................. docs/Atelier - critères d'acceptance.md, § 4, CA-FIN-10,
 *                      l.100, cellule « Critère » :
 *                          « Une séance **non terminée** (nouvelle, démarrée ou en
 *                            pause) se **renomme** […] Une séance terminée ou
 *                            archivée ne se renomme pas. »
 *                      Croisée avec le § 14 point 32, l.557, qui nomme les mêmes
 *                      trois statuts dans le vocabulaire du modèle de données :
 *                          « limitée aux séances non terminées** (`nouveau`,
 *                            `démarré`, `pause`) »
 *                      Les cinq statuts sont épinglés, les deux refus compris :
 *                      un refus qui basculerait à `true` rouvrirait KR-030 (la
 *                      jointure séance↔modèle par nom) sans qu'aucun autre test ne
 *                      le voie. La spec consolidée est muette — elle ne connaît
 *                      pas le renommage —, et le design canonique ne dessine aucun
 *                      champ de nom sur cet écran : il n'est source de rien ici.
 *
 *  KR-051 est fermé par ce bloc : aucune des cinq entrées du registre de créneau
 *  n'est lue dans `project/Atelier Artisan.dc.html`, dont les données (`SLOTS`,
 *  `fm.start || '09:00'`) sont déclarées non portables par la doc du bundle
 *  elle-même. Les heures viennent de la spec consolidée, le type par défaut et les
 *  libellés du doc de critères.
 */

// --- 1. Forme attendue, déclarée à part -------------------------------------
// Volontairement PAS les types de `regles.ts` : en les réutilisant, la table
// suivrait en silence un changement de la production au lieu de rougir.

interface StatutDore {
	readonly rang: number
	/** Identifiant persisté, tel qu'attendu dans le code. */
	readonly id: string
	/** Libellé exact lu dans la spec produit, accents compris. */
	readonly libelleSpec: string
}

interface TransitionDoree {
	readonly rang: number
	readonly depuis: string
	readonly action: string
	readonly vers: string
	/** La ligne du tableau de la § 1.3, recopiée telle quelle. */
	readonly ligneSpec: string
}

interface RegleChiffreeDoree {
	/** Nom de la constante exportée par `regles.ts`. */
	readonly cle: string
	/**
	 * La valeur telle qu'elle est **écrite dans la spec**, virgule décimale
	 * française comprise. Jamais un littéral JavaScript recopié du code : le
	 * passage « 9,4 » → `9.4` est justement ce que la table vérifie.
	 */
	readonly ecritureSpec: string
	/** L'unité de la spec — « €/h ». Un taux à la minute serait 60 fois faux. */
	readonly uniteSpec: string
	/** La ligne de la source, recopiée telle quelle. */
	readonly ligneSpec: string
}

interface LibelleEtatDore {
	/** Rang dans le tableau `libelles_etat_carte` de la source. */
	readonly rang: number
	/** Clé du registre, figée par le contrat § 4 du plan d'itération 3. */
	readonly cle: string
	/** Libellé exact relu dans la source, caractère par caractère. */
	readonly libelleSource: string
}

interface LibelleStatutLigneDore {
	/** Rang dans l'énumération `libelles_statut_ligne` de la source. */
	readonly rang: number
	/** Statut persisté, tel qu'écrit à gauche de la flèche dans la source. */
	readonly statut: string
	/** Libellé exact relu dans la source, caractère par caractère. */
	readonly libelleSource: string
}

interface TypeCreneauDore {
	/** Rang dans l'énumération de la spec consolidée § 3, l.155. */
	readonly rang: number
	/** Identifiant persisté, tel qu'attendu dans le code. */
	readonly id: string
	/**
	 * Libellé exact lu dans la **spec consolidée** § 3, l.155 — minuscule, la
	 * forme du modèle de données (« marché »).
	 */
	readonly libelleSpec: string
	/**
	 * Graphie **affichée**, lue dans le **doc de critères** CA-FRM-4, l.135
	 * (« Marché »). Source distincte de la précédente, jamais la même : l'une
	 * nomme une valeur du modèle, l'autre un mot posé sur un segment.
	 */
	readonly libelleAffiche: string
}

interface HeureDoree {
	/** Nom de la constante exportée par `regles.ts`. */
	readonly cle: string
	/**
	 * L'heure telle qu'elle est **écrite dans la spec** — « 9h », jamais
	 * « 09:00 ». Le passage de l'une à l'autre est ce que la table vérifie ;
	 * recopier le littéral du code rendrait cette table verte et fausse.
	 */
	readonly ecritureSpec: string
	/** La ligne de la source, recopiée telle quelle. */
	readonly ligneSpec: string
}

interface CategorieRapportDoree {
	/** Rang dans l'énumération de CA-STA-3, l.153. */
	readonly rang: number
	/** Identifiant persisté, tel qu'attendu dans le code. */
	readonly id: string
	/**
	 * Graphie **affichée**, lue caractère par caractère dans CA-STA-3 (l.153) et
	 * reprise en tête de ligne du tableau du § 9 (l.193-199). Un seul mot par
	 * catégorie, celui du doc de critères — jamais « fabrication » ni « travail
	 * manuel », qui sont les graphies de modèle de données de la spec consolidée.
	 */
	readonly libelleAffiche: string
	/**
	 * La catégorie entre-t-elle dans le temps de travail ? Spec consolidée § 1.4,
	 * l.68 : « fabrication + Autre + marché + boutique. Les vacances en sont
	 * exclues. » C'est ce champ que `CategorieTemps` traduit en type.
	 */
	readonly porteDuTempsDeTravail: boolean
}

interface EtatAjusteDore {
	/** Nom de la constante exportée par `regles.ts`. */
	readonly cle: string
	/**
	 * Le **mot d'état** relu dans CA-AUT-5, tel qu'il y est écrit : « ajusté »,
	 * minuscule comprise. Jamais le littéral du code — c'est le passage de ce
	 * mot-là à la graphie de pastille que cette table vérifie.
	 */
	readonly motSource: string
	/** La ligne de la source, recopiée telle quelle. */
	readonly ligneSpec: string
}

interface ProjectionCreneauDoree {
	/** Type de créneau, tel que la spec consolidée § 3 l.155 l'énumère. */
	readonly typeCreneau: string
	/** Catégorie du rapport visée, telle que CA-STA-3 l.153 l'énumère. */
	readonly categorie: string
}

interface RenommableDore {
	/** Rang du statut dans l'ordre de vie d'une séance (`STATUTS_ATTENDUS`). */
	readonly rang: number
	/** Statut persisté, clé du registre. */
	readonly statut: string
	/**
	 * Le mot par lequel CA-FIN-10 (l.100) **range** ce statut, tel qu'il y est
	 * écrit — accord au féminin compris (« démarrée », « archivée »). C'est la
	 * phrase où ce mot apparaît, et non le littéral du code, qui dit si le statut
	 * se renomme.
	 */
	readonly motSource: string
	/** Le statut admet-il `renommer` ? Lu dans la source, jamais dans `regles.ts`. */
	readonly renommable: boolean
}

/**
 * Passage du libellé de la spec (accentué, capitalisé en tête de cellule) à
 * l'identifiant persisté. La valeur attendue est donc dérivée du LIBELLE DE LA
 * SOURCE, jamais de la constante de production : si quelqu'un renomme
 * `'demarre'` en `'started'`, l'assertion tombe et nomme le champ.
 */
function identifiantDepuisLibelleSpec(libelleSpec: string): string {
	return libelleSpec
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
}

/**
 * Passage du **mot d'état** de la source (« ajusté », minuscule dans la phrase du
 * critère) à la **graphie affichée** sur une pastille, capitale de tête. Même
 * discipline qu'`identifiantDepuisLibelleSpec`, dans l'autre sens : la valeur
 * attendue se dérive de la source, jamais de la constante de production — si
 * quelqu'un renomme `'Ajusté'` en `'Modifié'`, l'assertion tombe et nomme le champ.
 */
function graphieDePastille(motSource: string): string {
	return motSource.charAt(0).toUpperCase() + motSource.slice(1)
}

// --- 2. Les tables littérales, écrites à la main depuis la source ------------

const STATUTS_ATTENDUS: readonly StatutDore[] = [
	{ rang: 0, id: 'nouveau', libelleSpec: 'nouveau' },
	{ rang: 1, id: 'demarre', libelleSpec: 'démarré' },
	{ rang: 2, id: 'pause', libelleSpec: 'pause' },
	{ rang: 3, id: 'termine', libelleSpec: 'terminé' },
	{ rang: 4, id: 'archive', libelleSpec: 'archivé' },
]

const TRANSITIONS_ATTENDUES: readonly TransitionDoree[] = [
	{
		rang: 0,
		depuis: 'nouveau',
		action: 'demarrer',
		vers: 'demarre',
		ligneSpec: '| Nouveau | Démarrer | Démarré |',
	},
	{
		rang: 1,
		depuis: 'demarre',
		action: 'pause',
		vers: 'pause',
		ligneSpec: '| Démarré | Pause | Pause |',
	},
	{
		rang: 2,
		depuis: 'demarre',
		action: 'terminer',
		vers: 'termine',
		ligneSpec: '| Démarré | Terminer | Terminé |',
	},
	{
		rang: 3,
		depuis: 'pause',
		action: 'reprendre',
		vers: 'demarre',
		ligneSpec: '| Pause | Reprendre | Démarré |',
	},
	{
		rang: 4,
		depuis: 'pause',
		action: 'terminer',
		vers: 'termine',
		ligneSpec: '| Pause | Terminer | Terminé |',
	},
	{
		rang: 5,
		depuis: 'termine',
		action: 'archiver',
		vers: 'archive',
		ligneSpec: '| Terminé | Archiver | Archivé |',
	},
	{
		// Septième ligne, amendement ADD-01 de la § 1.3 (l.54) — CA-LST-8. L'action
		// `reprendre` est RÉUTILISÉE, pas dédoublée : le couple (depuis, action)
		// reste unique parce que `depuis` diffère, et `franchir(avant, 'reprendre')`
		// n'a donc aucun branchement à apprendre.
		rang: 6,
		depuis: 'termine',
		action: 'reprendre',
		vers: 'demarre',
		ligneSpec: '| Terminé | Reprendre | Démarré |',
	},
]

/**
 * Les trois libellés, recopiés à la main depuis le tableau de la source, dans son
 * ordre. Le séparateur du troisième est écrit en échappement Unicode **exprès** :
 * `·` est le POINT MÉDIAN, celui de la source — un puce `•` (U+2022) ou un
 * point `.` lui ressemblent à l'œil dans un diff et ne sont pas le même caractère.
 */
const LIBELLES_ETAT_ATTENDUS: readonly LibelleEtatDore[] = [
	{ rang: 0, cle: 'enCours', libelleSource: 'En cours' },
	{ rang: 1, cle: 'enPause', libelleSource: 'En pause' },
	{ rang: 2, cle: 'attenteAutre', libelleSource: 'En attente · autre en cours' },
]

/**
 * Les quatre sous-textes de ligne, recopiés à la main depuis la source, dans son
 * ordre — celui de l'énumération de `libelles_statut_ligne`, qui n'est PAS celui
 * de `STATUTS` (la source ouvre par `demarre` et ferme par `nouveau`). L'ordre
 * d'un registre est une donnée comme une autre : le réaligner « pour faire
 * propre » ferait diverger la table de sa source.
 *
 * Le statut `archive` n'a volontairement pas de ligne ici : il est exclu par le
 * type du registre, et une cinquième entrée serait exactement le libellé mort que
 * la conception a refusé.
 */
const LIBELLES_STATUT_LIGNE_ATTENDUS: readonly LibelleStatutLigneDore[] = [
	{ rang: 0, statut: 'demarre', libelleSource: 'En cours' },
	{ rang: 1, statut: 'pause', libelleSource: 'En pause' },
	{ rang: 2, statut: 'termine', libelleSource: 'Dernier jour travaillé' },
	{ rang: 3, statut: 'nouveau', libelleSource: 'Pas encore démarrée' },
]

/**
 * Les règles chiffrées du registre — une ligne par constante, écrite à la main
 * depuis la spec consolidée. La valeur numérique attendue n'est **jamais** écrite
 * en littéral JavaScript ici : elle se dérive de `ecritureSpec`, l'écriture de la
 * source. Recopier `9.4` du code rendrait cette table verte et fausse.
 */
const REGLES_CHIFFREES_ATTENDUES: readonly RegleChiffreeDoree[] = [
	{
		cle: 'SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE',
		ecritureSpec: '9,4',
		uniteSpec: '€/h',
		ligneSpec:
			'- Valeur par défaut du SMIC horaire de référence : 9,4 €/h (modifiable, § 3 « Paramètres utilisatrice »)',
	},
]

/**
 * Passage de l'écriture française de la source au nombre attendu du code. La
 * virgule décimale est la seule différence entre les deux — et `Number('9,4')`
 * rend `NaN`, donc une conversion oubliée ne passerait pas inaperçue.
 */
function nombreDepuisEcritureFrancaise(ecritureSpec: string): number {
	return Number(ecritureSpec.replace(',', '.'))
}

/**
 * Les deux types de créneau, recopiés à la main depuis leurs **deux** sources.
 * L'identifiant persisté se dérive du libellé de la spec consolidée ; la graphie
 * affichée vient du doc de critères, qui est le seul des deux à la porter.
 */
const TYPES_CRENEAU_ATTENDUS: readonly TypeCreneauDore[] = [
	{ rang: 0, id: 'marche', libelleSpec: 'marché', libelleAffiche: 'Marché' },
	{ rang: 1, id: 'boutique', libelleSpec: 'boutique', libelleAffiche: 'Boutique' },
]

/** Spec consolidée § 3, l.155 — la ligne `type` du bloc `CréneauVente`. */
const LIGNE_SPEC_TYPE_CRENEAU = '├── type : marché | boutique'

/** Doc de critères CA-FRM-4, l.135 — la cellule « Critère », recopiée telle quelle. */
const LIGNE_SPEC_CA_FRM_4 =
	'Créneau : le type est **Marché ou Boutique**, un seul actif, Marché par défaut. Le choix est persistant et se retrouve à la réouverture.'

/** Spec consolidée § 1.4, l.65 — la ligne « Marché / Boutique » du tableau. */
const LIGNE_SPEC_PLAGE_DEFAUT =
	'| Marché / Boutique | Type (marché ou boutique), date, plage horaire (heure de début et de fin, défaut 9h–19h) | Entité indépendante, non rattachée à une séance |'

/**
 * La graphie du **défaut**, relue dans CA-FRM-4 : « Marché par défaut ». L'écrire
 * ici en libellé plutôt qu'en identifiant est ce qui fait passer l'assertion par
 * la même dérivation que les deux types eux-mêmes.
 */
const TYPE_CRENEAU_DEFAUT_LIBELLE_SPEC = 'Marché'

const HEURES_CRENEAU_ATTENDUES: readonly HeureDoree[] = [
	{ cle: 'HEURE_DEBUT_DEFAUT', ecritureSpec: '9h', ligneSpec: LIGNE_SPEC_PLAGE_DEFAUT },
	{ cle: 'HEURE_FIN_DEFAUT', ecritureSpec: '19h', ligneSpec: LIGNE_SPEC_PLAGE_DEFAUT },
]

/**
 * Les cinq catégories du rapport, recopiées à la main depuis CA-STA-3. La graphie
 * affichée vient du doc de critères ; l'identifiant persisté s'en dérive par la
 * même convention ASCII que `STATUTS` et `TYPES_CRENEAU`. Le drapeau de temps de
 * travail, lui, vient de la spec consolidée § 1.4, l.68.
 */
const CATEGORIES_RAPPORT_ATTENDUES: readonly CategorieRapportDoree[] = [
	{ rang: 0, id: 'production', libelleAffiche: 'Production', porteDuTempsDeTravail: true },
	{ rang: 1, id: 'autre', libelleAffiche: 'Autre', porteDuTempsDeTravail: true },
	{ rang: 2, id: 'marche', libelleAffiche: 'Marché', porteDuTempsDeTravail: true },
	{ rang: 3, id: 'boutique', libelleAffiche: 'Boutique', porteDuTempsDeTravail: true },
	{ rang: 4, id: 'vacances', libelleAffiche: 'Vacances', porteDuTempsDeTravail: false },
]

/** Doc de critères CA-STA-3, l.153 — la cellule « Critère », recopiée telle quelle. */
const LIGNE_SPEC_CA_STA_3 =
	"Cinq catégories — Production, Autre, Marché, Boutique, Vacances — **une teinte distincte chacune**, prises dans la palette de données de la section 9, volontairement séparée de la palette d'interface."

/**
 * Doc de critères § 9 « Palette de données — les cinq catégories », l.193-199 —
 * la colonne « Catégorie » du tableau, dans l'ordre des lignes. Les teintes de la
 * deuxième colonne ne sont PAS recopiées ici : elles vivent dans
 * `src/styles/tokens/couleurs.css` et sont épinglées par `tokens.garde.test.ts`
 * (« ni moins, ni plus » — une table dorée n'épingle que la surface neutralisée).
 */
const CELLULES_SPEC_PALETTE_DONNEES: readonly string[] = [
	'**Production**',
	'**Autre**',
	'**Marché**',
	'**Boutique**',
	'**Vacances**',
]

/** Spec consolidée § 1.4 « Temps non-productifs », l.68 — la phrase de clôture. */
const LIGNE_SPEC_TEMPS_TRAVAIL_TOTAL =
	"Le temps de travail total d'une période regroupe : fabrication + Autre + marché + boutique. Les vacances en sont exclues."

/**
 * La projection d'un type de créneau vers sa catégorie de rapport, recopiée de ses
 * **deux** sources : le type vient de la spec consolidée § 3 l.155, la catégorie du
 * doc de critères CA-STA-3 l.153. Elles portent le même mot, et c'est justement ce
 * que la table vérifie plutôt que de le supposer.
 */
const PROJECTIONS_CRENEAU_ATTENDUES: readonly ProjectionCreneauDoree[] = [
	{ typeCreneau: 'marche', categorie: 'marche' },
	{ typeCreneau: 'boutique', categorie: 'boutique' },
]

/** Le tiret des énumérations de CA-STA-3 : cadratin, ni demi-cadratin ni trait d'union. */
const TIRET_CADRATIN = '\u2014'

/**
 * Épinglage à la COMPILATION des quatre membres de `CategorieTemps` : si l'un
 * d'eux quittait le type, cette ligne cesserait de compiler. L'entrée inverse —
 * `vacances` qui rejoindrait le type — est gardée par le `@ts-expect-error` du
 * test dédié plus bas ; les deux ensemble ferment le jeu de membres.
 */
const CATEGORIES_TEMPS_ATTENDUES: readonly CategorieTemps[] = [
	'production',
	'autre',
	'marche',
	'boutique',
]

/**
 * Passage de l'écriture d'heure de la spec (« 9h ») à la forme `HH:MM` du
 * registre (« 09:00 »). Deux différences, toutes deux vérifiées ici plutôt que
 * supposées : le remplissage sur deux chiffres, et les minutes implicites à zéro.
 */
function heureHHMMDepuisEcritureSpec(ecritureSpec: string): string {
	const trouve = /^(\d{1,2})h(\d{2})?$/.exec(ecritureSpec)
	if (trouve === null) {
		throw new Error(
			`table dorée — écriture d'heure illisible dans la spec : « ${ecritureSpec} »`,
		)
	}
	return `${(trouve[1] ?? '').padStart(2, '0')}:${trouve[2] ?? '00'}`
}

/**
 * La ligne de CA-AUT-5 (§ 3 bis, l.80), recopiée telle quelle — la cellule
 * « Critère » du tableau, sans ses deux voisines.
 */
const LIGNE_SPEC_CA_AUT_5 =
	"L'écran **nomme l'état** (« ajusté ») plutôt que d'effacer silencieusement le temps mesuré ; l'Accueil le signale au cumul du jour."

/**
 * L'unique entrée du registre d'état du temps « Autre » d'une journée, recopiée à
 * la main depuis CA-AUT-5. La graphie affichée n'est PAS écrite ici : elle se
 * dérive de `motSource` par `graphieDePastille`, faute de quoi cette table serait
 * verte et fausse — elle enregistrerait ce que le code produit.
 */
const ETAT_AJUSTE_ATTENDU: EtatAjusteDore = {
	cle: 'LIBELLE_ETAT_AJUSTE',
	motSource: 'ajusté',
	ligneSpec: LIGNE_SPEC_CA_AUT_5,
}

/**
 * La cellule « Critère » de CA-FIN-10 (§ 4, l.100), recopiée telle quelle, gras
 * compris — sans ses deux voisines.
 */
const LIGNE_SPEC_CA_FIN_10 =
	"Une séance **non terminée** (nouvelle, démarrée ou en pause) se **renomme** depuis l'écran Terminer la séance, derrière la confirmation commune. Son temps enregistré, son chronomètre et son statut sont inchangés. Une séance terminée ou archivée ne se renomme pas. Ajouté le 2026-11-19, demande utilisatrice (§ 14 point 32)."

/**
 * Le début du § 14 point 32, second alinéa (l.557), recopié tel quel : les trois
 * statuts admis y sont écrits dans le vocabulaire du **modèle de données**, entre
 * accents graves — c'est ce qui permet d'en dériver les identifiants persistés.
 */
const LIGNE_SPEC_POINT_32 =
	'**Retenue le 2026-11-19, limitée aux séances non terminées** (`nouveau`, `démarré`, `pause`)'

/**
 * Les cinq statuts et leur droit au renommage, écrits à la main depuis CA-FIN-10.
 * L'ordre est celui de `STATUTS_ATTENDUS` (vie d'une séance), qui est aussi celui
 * dans lequel CA-FIN-10 les cite : les trois admis, puis les deux refusés.
 */
const RENOMMABLES_ATTENDUS: readonly RenommableDore[] = [
	{ rang: 0, statut: 'nouveau', motSource: 'nouvelle', renommable: true },
	{ rang: 1, statut: 'demarre', motSource: 'démarrée', renommable: true },
	{ rang: 2, statut: 'pause', motSource: 'en pause', renommable: true },
	{ rang: 3, statut: 'termine', motSource: 'terminée', renommable: false },
	{ rang: 4, statut: 'archive', motSource: 'archivée', renommable: false },
]

/**
 * Les deux phrases de CA-FIN-10 qui rangent les statuts : la parenthèse des
 * admis, et la phrase du refus. Extraites de la ligne recopiée, jamais réécrites :
 * si l'une des deux disparaît de la source, l'extraction lève et nomme laquelle.
 */
function phraseDeLaSource(ligneSpec: string, motif: RegExp, nom: string): string {
	const trouve = motif.exec(ligneSpec)
	if (trouve === null) {
		throw new Error(`table dorée — phrase « ${nom} » introuvable dans CA-FIN-10`)
	}
	return trouve[1] ?? ''
}

/** Rang du séparateur dans le troisième libellé, et le caractère attendu. */
const RANG_SEPARATEUR_ATTENTE_AUTRE = 11
const POINT_MEDIAN = 0x00b7

/** Découpe une ligne du tableau de la § 1.3 en ses trois cellules. */
function cellules(ligneSpec: string): readonly string[] {
	return ligneSpec
		.split('|')
		.map((cellule) => cellule.trim())
		.filter((cellule) => cellule !== '')
}

describe('table doree — STATUTS (spec consolidee § 3 « Modele de donnees », l.135)', () => {
	it('la table est figee (5 entrees, identifiant et libelle source)', () => {
		// 3. Cardinal épinglé des deux côtés : le premier interdit de retirer une
		//    ligne de l'attendu pour faire passer, le second refuse toute addition
		//    ou suppression en production.
		expect(STATUTS_ATTENDUS).toHaveLength(5)
		expect(STATUTS).toHaveLength(STATUTS_ATTENDUS.length)

		// 4. Jeu de valeurs épinglé dans l'ordre — la § 3 énumère les cinq statuts
		//    dans l'ordre de la vie d'une séance, c'est un ordre, pas un ensemble.
		expect([...STATUTS]).toEqual(['nouveau', 'demarre', 'pause', 'termine', 'archive'])

		// 5. Comparaison champ à champ, en bouclant sur L'ATTENDU. Boucler sur la
		//    production ne verrait pas une ligne supprimée : elle itérerait une fois
		//    de moins et passerait au vert.
		STATUTS_ATTENDUS.forEach((attendu) => {
			expect(STATUTS[attendu.rang]).toBe(attendu.id)
			expect(attendu.id).toBe(identifiantDepuisLibelleSpec(attendu.libelleSpec))
		})
	})

	it('chaque statut est unique', () => {
		const ids = STATUTS_ATTENDUS.map((statut) => statut.id)
		expect(new Set(ids).size).toBe(ids.length)
		expect(new Set(STATUTS).size).toBe(STATUTS.length)
	})
})

describe('table doree — TRANSITIONS (spec consolidee § 1.3, tableau l.46-54)', () => {
	it('la table est figee (7 lignes, depuis/action/vers)', () => {
		expect(TRANSITIONS_ATTENDUES).toHaveLength(7)
		expect(TRANSITIONS).toHaveLength(TRANSITIONS_ATTENDUES.length)

		TRANSITIONS_ATTENDUES.forEach((attendue) => {
			const reelle = TRANSITIONS[attendue.rang]
			expect(reelle).toBeDefined()
			// Un `expect` par champ : le message d'échec doit nommer le champ fautif.
			expect(reelle?.depuis).toBe(attendue.depuis)
			expect(reelle?.action).toBe(attendue.action)
			expect(reelle?.vers).toBe(attendue.vers)
		})
	})

	it('chaque ligne attendue est la transcription exacte de sa ligne de spec', () => {
		TRANSITIONS_ATTENDUES.forEach((attendue) => {
			const [etatActuel, action, nouvelEtat] = cellules(attendue.ligneSpec)
			expect(cellules(attendue.ligneSpec)).toHaveLength(3)
			expect(attendue.depuis).toBe(identifiantDepuisLibelleSpec(etatActuel ?? ''))
			expect(attendue.action).toBe(identifiantDepuisLibelleSpec(action ?? ''))
			expect(attendue.vers).toBe(identifiantDepuisLibelleSpec(nouvelEtat ?? ''))
		})
	})

	it('le couple (depuis, action) est unique — aucune transition ambigue', () => {
		const couples = TRANSITIONS_ATTENDUES.map((t) => `${t.depuis}+${t.action}`)
		expect(new Set(couples).size).toBe(couples.length)

		const couplesReels = TRANSITIONS.map((t) => `${t.depuis}+${t.action}`)
		expect(new Set(couplesReels).size).toBe(couplesReels.length)
	})

	it('aucune transition ne cite un statut absent de STATUTS', () => {
		TRANSITIONS_ATTENDUES.forEach((attendue) => {
			expect(STATUTS_ATTENDUS.map((s) => s.id)).toContain(attendue.depuis)
			expect(STATUTS_ATTENDUS.map((s) => s.id)).toContain(attendue.vers)
		})
	})
})

describe('table doree — LIBELLES_ETAT (specification.json, design_contract.textes_exacts.libelles_etat_carte, l.50)', () => {
	it('la table est figee (3 entrees, cle et libelle source)', () => {
		// 3. Cardinal épinglé des deux côtés.
		expect(LIBELLES_ETAT_ATTENDUS).toHaveLength(3)
		expect(Object.keys(LIBELLES_ETAT)).toHaveLength(LIBELLES_ETAT_ATTENDUS.length)

		// 4. Jeu de clés épinglé, dans l'ordre — `toEqual`, jamais `toContain` :
		//    l'ordre et l'exhaustivité comptent tous les deux.
		expect(Object.keys(LIBELLES_ETAT)).toEqual(['enCours', 'enPause', 'attenteAutre'])

		// 5. Comparaison en bouclant sur L'ATTENDU, un `expect` par entrée. La clé
		//    voyage DANS l'assertion : sans elle, le message d'échec n'oppose que
		//    deux chaînes qui se ressemblent (« En pause » / « En Pause ») sans dire
		//    laquelle des trois entrées a bougé — sonde exécutée, cas constaté.
		LIBELLES_ETAT_ATTENDUS.forEach((attendu) => {
			const reel = LIBELLES_ETAT[attendu.cle as keyof typeof LIBELLES_ETAT]
			expect([attendu.cle, reel]).toEqual([attendu.cle, attendu.libelleSource])
		})
	})

	it('le separateur du troisieme libelle est le point median, pas un sosie', () => {
		// Le seul caractère de ce registre qu'un diff ne distingue pas d'un autre :
		// `·` (U+00B7), `•` (U+2022) et `‧` (U+2027) se ressemblent à l'œil. La
		// source (specification.json l.50) porte U+00B7 — vérifié caractère par
		// caractère, pas supposé.
		const attendu = LIBELLES_ETAT_ATTENDUS[2]
		expect(attendu?.cle).toBe('attenteAutre')
		expect(attendu?.libelleSource.codePointAt(RANG_SEPARATEUR_ATTENTE_AUTRE)).toBe(POINT_MEDIAN)
		expect(LIBELLES_ETAT.attenteAutre.codePointAt(RANG_SEPARATEUR_ATTENTE_AUTRE)).toBe(
			POINT_MEDIAN,
		)
	})

	it('chaque cle et chaque libelle est unique', () => {
		const cles = LIBELLES_ETAT_ATTENDUS.map((libelle) => libelle.cle)
		expect(new Set(cles).size).toBe(cles.length)

		// Deux états qui porteraient le même libellé seraient indistinguables à
		// l'écran : la carte annoncerait un état sans le nommer.
		const libelles = LIBELLES_ETAT_ATTENDUS.map((libelle) => libelle.libelleSource)
		expect(new Set(libelles).size).toBe(libelles.length)
		expect(new Set(Object.values(LIBELLES_ETAT)).size).toBe(Object.values(LIBELLES_ETAT).length)
	})

	it('aucun libelle n est vide ni entoure d espaces', () => {
		// Un libellé qui se vide ne fait pas rougir une assertion de forme — il rend
		// la carte muette en silence.
		LIBELLES_ETAT_ATTENDUS.forEach((attendu) => {
			expect(attendu.libelleSource.length).toBeGreaterThan(0)
			expect(attendu.libelleSource).toBe(attendu.libelleSource.trim())
		})
	})
})

describe('table doree — LIBELLES_STATUT_LIGNE (production/specification.json, design_contract.textes_exacts.libelles_statut_ligne, l.51)', () => {
	it('la table est figee (4 entrees, statut et libelle source)', () => {
		// 3. Cardinal épinglé des deux côtés.
		expect(LIBELLES_STATUT_LIGNE_ATTENDUS).toHaveLength(4)
		expect(Object.keys(LIBELLES_STATUT_LIGNE)).toHaveLength(
			LIBELLES_STATUT_LIGNE_ATTENDUS.length,
		)

		// 4. Jeu de clés épinglé, DANS L'ORDRE de la source — `toEqual`, jamais
		//    `toContain` : l'ordre et l'exhaustivité comptent tous les deux.
		expect(Object.keys(LIBELLES_STATUT_LIGNE)).toEqual([
			'demarre',
			'pause',
			'termine',
			'nouveau',
		])

		// 5. Comparaison en bouclant sur L'ATTENDU, un `expect` par entrée. La clé
		//    voyage DANS l'assertion : sans elle, le message d'échec n'oppose que
		//    deux chaînes qui se ressemblent (« En cours » / « En Cours ») sans dire
		//    laquelle des quatre entrées a bougé.
		LIBELLES_STATUT_LIGNE_ATTENDUS.forEach((attendu) => {
			const reel = LIBELLES_STATUT_LIGNE[attendu.statut as keyof typeof LIBELLES_STATUT_LIGNE]
			expect([attendu.statut, reel]).toEqual([attendu.statut, attendu.libelleSource])
			// Et le rang, séparément : réordonner la table de production sans
			// réordonner la source doit rougir.
			expect(Object.keys(LIBELLES_STATUT_LIGNE)[attendu.rang]).toBe(attendu.statut)
		})
	})

	it('exactement les 4 statuts non archives, archive exclu', () => {
		// Le registre couvre `StatutSeance` moins `archive` : ni plus (un libellé
		// mort que rien ne rend), ni moins (une ligne de liste muette pour un statut
		// que `listerSeances` renvoie bel et bien). L'attendu se DÉRIVE de STATUTS,
		// pas d'une seconde liste recopiée qui pourrait dériver en silence.
		const statutsNonArchives = STATUTS_ATTENDUS.map((statut) => statut.id).filter(
			(id) => id !== 'archive',
		)

		expect([...LIBELLES_STATUT_LIGNE_ATTENDUS].map((entree) => entree.statut).sort()).toEqual(
			[...statutsNonArchives].sort(),
		)
		expect(Object.keys(LIBELLES_STATUT_LIGNE)).not.toContain('archive')
		expect(Object.keys(LIBELLES_STATUT_LIGNE).sort()).toEqual([...statutsNonArchives].sort())
	})

	it('chaque statut et chaque libelle est unique', () => {
		const statuts = LIBELLES_STATUT_LIGNE_ATTENDUS.map((entree) => entree.statut)
		expect(new Set(statuts).size).toBe(statuts.length)

		// Deux statuts qui porteraient le même sous-texte seraient indistinguables
		// dans la liste : la ligne annoncerait un état sans le nommer.
		const libelles = LIBELLES_STATUT_LIGNE_ATTENDUS.map((entree) => entree.libelleSource)
		expect(new Set(libelles).size).toBe(libelles.length)
		expect(new Set(Object.values(LIBELLES_STATUT_LIGNE)).size).toBe(
			Object.values(LIBELLES_STATUT_LIGNE).length,
		)
	})

	it('aucun libelle n est vide ni entoure d espaces', () => {
		LIBELLES_STATUT_LIGNE_ATTENDUS.forEach((attendu) => {
			expect(attendu.libelleSource.length).toBeGreaterThan(0)
			expect(attendu.libelleSource).toBe(attendu.libelleSource.trim())
		})
	})

	it('reste un registre DISTINCT de LIBELLES_ETAT — deux axes, jamais couples', () => {
		// Le veto architectural du raffinage (§ 8, désaccord 2) : `LIBELLES_ETAT` a
		// pour axe `EtatCarteSeance` (« ce qui se passe en ce moment »), celui-ci a
		// pour axe `StatutSeance` (ce qui est écrit sur l'appareil). Aucune clé
		// commune : fusionner les deux ferait suivre la ligne de liste chaque fois
		// que la carte d'Accueil change de vocabulaire, et romprait la table dorée
		// de l'autre registre.
		const clesEtat = Object.keys(LIBELLES_ETAT)
		const clesLigne = Object.keys(LIBELLES_STATUT_LIGNE)
		expect(clesLigne.filter((cle) => clesEtat.includes(cle))).toEqual([])

		// Les deux textes recopiés le sont VOLONTAIREMENT (même mot, deux sources) :
		// l'épingler ici empêche qu'on « factorise » l'un en référence à l'autre.
		expect(LIBELLES_STATUT_LIGNE.demarre).toBe('En cours')
		expect(LIBELLES_STATUT_LIGNE.pause).toBe('En pause')
	})
})

describe('table doree — SMIC de reference par defaut (spec consolidee § 1.5, l.76)', () => {
	it('la table est figee (1 entree, valeur et unite relues dans la spec)', () => {
		// 3. Cardinal épinglé côté attendu. Côté production, le registre est un
		//    export scalaire nommé et non une table : son cardinal est tenu par le
		//    contrôle de types — supprimer la constante fait échouer l'import de ce
		//    fichier, donc rougir la porte de commit avant même la première
		//    assertion. C'est le même verrou, obtenu par le compilateur.
		expect(REGLES_CHIFFREES_ATTENDUES).toHaveLength(1)

		// 5. Comparaison champ à champ, en bouclant sur L'ATTENDU. La valeur
		//    attendue se DÉRIVE de l'écriture de la spec (« 9,4 »), jamais du
		//    littéral du code : c'est ce qui empêche cette table d'être verte et
		//    fausse.
		const attendu = REGLES_CHIFFREES_ATTENDUES[0]
		expect(attendu?.cle).toBe('SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE')
		expect(attendu?.uniteSpec).toBe('€/h')
		expect(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE).toBe(
			nombreDepuisEcritureFrancaise(attendu?.ecritureSpec ?? ''),
		)
	})

	it('la ligne attendue est la transcription exacte de sa ligne de spec', () => {
		// La valeur et son unité doivent se lire côte à côte DANS la ligne recopiée :
		// sans ça, `ecritureSpec` pourrait dériver de la ligne sans que rien ne le
		// dise, et la table épinglerait une valeur qui n'est plus dans la source.
		REGLES_CHIFFREES_ATTENDUES.forEach((attendue) => {
			expect(attendue.ligneSpec).toContain(`${attendue.ecritureSpec} ${attendue.uniteSpec}`)
			// Virgule décimale française, jamais un point : la source est un document
			// en français, et `Number('9,4')` vaut `NaN`.
			expect(attendue.ecritureSpec).toContain(',')
			expect(attendue.ecritureSpec).not.toContain('.')
		})
	})

	it('le SMIC de reference est un nombre fini strictement positif', () => {
		// Ce n'est pas une coquetterie de forme : `pourcentageDuSmic` divise par
		// cette valeur. Un zéro, un négatif ou un NaN glissés ici rendraient le
		// pourcentage du bandeau muet (0 %) sur TOUTES les séances, sans qu'aucun
		// test de comportement du registre ne le voie.
		expect(Number.isFinite(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE)).toBe(true)
		expect(SMIC_REFERENCE_DEFAUT_EUR_PAR_HEURE).toBeGreaterThan(0)
	})

	it('chaque cle chiffree est unique', () => {
		const cles = REGLES_CHIFFREES_ATTENDUES.map((regle) => regle.cle)
		expect(new Set(cles).size).toBe(cles.length)
	})
})

describe('table doree — TYPES_CRENEAU (spec consolidee § 3 « Modele de donnees », l.155)', () => {
	it('la table est figee (2 entrees, identifiant derive du libelle de spec)', () => {
		// 3. Cardinal épinglé des deux côtés : le premier interdit de retirer une
		//    ligne de l'attendu pour faire passer, le second refuse toute addition
		//    ou suppression en production. C'est ce qui donne son sens à « un
		//    registre se pose entier ou il n'est pas un registre » : livrer
		//    `['marche']` seul ferait rougir la seconde ligne.
		expect(TYPES_CRENEAU_ATTENDUS).toHaveLength(2)
		expect(TYPES_CRENEAU).toHaveLength(TYPES_CRENEAU_ATTENDUS.length)

		// 4. Jeu de valeurs épinglé dans l'ordre — la § 3 énumère les deux types
		//    dans cet ordre, et c'est aussi celui des segments à l'écran.
		expect([...TYPES_CRENEAU]).toEqual(['marche', 'boutique'])

		// 5. Comparaison champ à champ, en bouclant sur L'ATTENDU. Boucler sur la
		//    production ne verrait pas une ligne supprimée : elle itérerait une fois
		//    de moins et passerait au vert.
		TYPES_CRENEAU_ATTENDUS.forEach((attendu) => {
			expect(TYPES_CRENEAU[attendu.rang]).toBe(attendu.id)
			expect(attendu.id).toBe(identifiantDepuisLibelleSpec(attendu.libelleSpec))
		})
	})

	it('chaque libelle attendu est la transcription exacte de sa ligne de spec', () => {
		// La ligne du modèle de données se lit « ├── type : marché | boutique » :
		// tout ce qui suit le deux-points, découpé sur la barre verticale.
		const enumeres = (LIGNE_SPEC_TYPE_CRENEAU.split(':')[1] ?? '')
			.split('|')
			.map((valeur) => valeur.trim())
			.filter((valeur) => valeur !== '')

		expect(enumeres).toEqual(TYPES_CRENEAU_ATTENDUS.map((attendu) => attendu.libelleSpec))
	})

	it('chaque type est unique', () => {
		const ids = TYPES_CRENEAU_ATTENDUS.map((type) => type.id)
		expect(new Set(ids).size).toBe(ids.length)
		expect(new Set(TYPES_CRENEAU).size).toBe(TYPES_CRENEAU.length)
	})
})

describe('table doree — LIBELLES_TYPE_CRENEAU (doc de criteres CA-FRM-4, l.135)', () => {
	it('la table est figee (2 entrees, cle et graphie affichee)', () => {
		// 3. Cardinal épinglé des deux côtés.
		expect(TYPES_CRENEAU_ATTENDUS).toHaveLength(2)
		expect(Object.keys(LIBELLES_TYPE_CRENEAU)).toHaveLength(TYPES_CRENEAU_ATTENDUS.length)

		// 4. Jeu de clés épinglé, DANS L'ORDRE — `toEqual`, jamais `toContain`.
		expect(Object.keys(LIBELLES_TYPE_CRENEAU)).toEqual(['marche', 'boutique'])

		// 5. Comparaison en bouclant sur L'ATTENDU, un `expect` par entrée. La clé
		//    voyage DANS l'assertion : sans elle, le message d'échec n'oppose que
		//    deux chaînes qui se ressemblent (« Marché » / « Marche ») sans dire
		//    laquelle des deux entrées a bougé.
		TYPES_CRENEAU_ATTENDUS.forEach((attendu) => {
			const reel = LIBELLES_TYPE_CRENEAU[attendu.id as keyof typeof LIBELLES_TYPE_CRENEAU]
			expect([attendu.id, reel]).toEqual([attendu.id, attendu.libelleAffiche])
			// Et le rang, séparément : réordonner la table de production sans
			// réordonner la source doit rougir.
			expect(Object.keys(LIBELLES_TYPE_CRENEAU)[attendu.rang]).toBe(attendu.id)
		})
	})

	it('chaque graphie affichee est bien celle du doc de criteres, jamais celle du modele de donnees', () => {
		// Les deux sources ne disent pas la même chose : la spec consolidée écrit
		// « marché » (valeur du modèle), CA-FRM-4 écrit « Marché » (mot posé sur le
		// segment). Confondre les deux mettrait une minuscule sur le contrôle — et
		// rien d'autre ne le verrait.
		TYPES_CRENEAU_ATTENDUS.forEach((attendu) => {
			expect(LIGNE_SPEC_CA_FRM_4).toContain(attendu.libelleAffiche)
			expect(attendu.libelleAffiche).not.toBe(attendu.libelleSpec)
			// La graphie affichée reste le MÊME mot que celui du modèle, à la casse
			// et aux accents près : c'est ce qui interdit d'y écrire « Marchés » ou
			// « Stand ».
			expect(identifiantDepuisLibelleSpec(attendu.libelleAffiche)).toBe(attendu.id)
		})
	})

	it('chaque cle et chaque libelle est unique', () => {
		const cles = TYPES_CRENEAU_ATTENDUS.map((type) => type.id)
		expect(new Set(cles).size).toBe(cles.length)

		// Deux types qui porteraient le même libellé seraient indistinguables sur le
		// contrôle segmenté comme sur la pastille de la ligne (CA-FRM-4, méthode).
		const libelles = TYPES_CRENEAU_ATTENDUS.map((type) => type.libelleAffiche)
		expect(new Set(libelles).size).toBe(libelles.length)
		expect(new Set(Object.values(LIBELLES_TYPE_CRENEAU)).size).toBe(
			Object.values(LIBELLES_TYPE_CRENEAU).length,
		)
	})

	it('aucun libelle n est vide ni entoure d espaces', () => {
		// Un libellé qui se vide ne fait pas rougir une assertion de forme — il rend
		// le segment muet en silence.
		TYPES_CRENEAU_ATTENDUS.forEach((attendu) => {
			expect(attendu.libelleAffiche.length).toBeGreaterThan(0)
			expect(attendu.libelleAffiche).toBe(attendu.libelleAffiche.trim())
		})
	})
})

describe('table doree — TYPE_CRENEAU_DEFAUT (doc de criteres CA-FRM-4, l.135)', () => {
	it('le defaut est Marche, derive du libelle de la source et jamais ecrit en dur', () => {
		// La valeur attendue se DÉRIVE de la graphie du doc de critères (« Marché
		// par défaut »), jamais du littéral du code : recopier `'marche'` d'ici
		// rendrait cette ligne verte et fausse.
		expect(LIGNE_SPEC_CA_FRM_4).toContain(`${TYPE_CRENEAU_DEFAUT_LIBELLE_SPEC} par défaut`)
		expect(TYPE_CRENEAU_DEFAUT).toBe(
			identifiantDepuisLibelleSpec(TYPE_CRENEAU_DEFAUT_LIBELLE_SPEC),
		)
	})

	it('le defaut est un membre du registre, jamais une troisieme valeur', () => {
		// Un défaut hors registre serait un segment coché qui n'existe pas : le
		// contrôle segmenté n'aurait plus d'option active, et CA-FRM-4 (« un seul
		// actif ») tomberait sans qu'aucun test de forme ne le voie.
		expect([...TYPES_CRENEAU]).toContain(TYPE_CRENEAU_DEFAUT)
		expect(TYPES_CRENEAU_ATTENDUS.map((type) => type.id)).toContain(TYPE_CRENEAU_DEFAUT)
	})
})

/** Le tiret de « 9h–19h » dans la spec : demi-cadratin, pas un trait d'union. */
const TIRET_DEMI_CADRATIN = 0x2013

describe('table doree — plage horaire par defaut (spec consolidee § 1.4, l.65)', () => {
	it('la table est figee (2 entrees, valeur derivee de l ecriture de la spec)', () => {
		// 3. Cardinal épinglé côté attendu. Côté production, les deux constantes sont
		//    des exports scalaires nommés : leur cardinal est tenu par le contrôle de
		//    types — en supprimer une fait échouer l'import de ce fichier, donc rougir
		//    la porte de commit avant même la première assertion.
		expect(HEURES_CRENEAU_ATTENDUES).toHaveLength(2)

		const reelles: Readonly<Record<string, string>> = {
			HEURE_DEBUT_DEFAUT,
			HEURE_FIN_DEFAUT,
		}

		// 5. Comparaison champ à champ, en bouclant sur L'ATTENDU. La valeur attendue
		//    se DÉRIVE de l'écriture de la spec (« 9h »), jamais du littéral du code.
		//    La clé voyage DANS l'assertion : « 09:00 » et « 19:00 » se ressemblent
		//    assez pour qu'un message d'échec sans clé ne dise pas laquelle a bougé.
		HEURES_CRENEAU_ATTENDUES.forEach((attendue) => {
			expect([attendue.cle, reelles[attendue.cle]]).toEqual([
				attendue.cle,
				heureHHMMDepuisEcritureSpec(attendue.ecritureSpec),
			])
		})
	})

	it('les deux ecritures attendues se lisent cote a cote dans la ligne de spec', () => {
		// « défaut 9h–19h » : les deux valeurs et leur séparateur doivent se lire
		// DANS la ligne recopiée. Sans ça, `ecritureSpec` pourrait dériver de la
		// source sans que rien ne le dise, et la table épinglerait une plage qui n'y
		// est plus.
		const debut = HEURES_CRENEAU_ATTENDUES[0]
		const fin = HEURES_CRENEAU_ATTENDUES[1]
		expect(debut?.cle).toBe('HEURE_DEBUT_DEFAUT')
		expect(fin?.cle).toBe('HEURE_FIN_DEFAUT')

		const fragment = `défaut ${debut?.ecritureSpec}\u2013${fin?.ecritureSpec}`
		expect(LIGNE_SPEC_PLAGE_DEFAUT).toContain(fragment)

		// Le seul caractère de cette ligne qu'un diff ne distingue pas d'un autre :
		// « – » (U+2013), « — » (U+2014) et « - » (U+002D) se ressemblent à l'œil.
		// La source porte U+2013 — vérifié, pas supposé.
		const rangTiret = LIGNE_SPEC_PLAGE_DEFAUT.indexOf(fragment) + 'défaut 9h'.length
		expect(LIGNE_SPEC_PLAGE_DEFAUT.codePointAt(rangTiret)).toBe(TIRET_DEMI_CADRATIN)
	})

	it('la plage par defaut est une plage VALIDE — la fin suit strictement le debut', () => {
		// Ce n'est pas une coquetterie de forme : c'est la plage que le formulaire
		// propose d'emblée. Une plage par défaut invalide ouvrirait l'écran sur un
		// garde-fou déjà rouge (« La fin doit suivre le début »), et « Durée comptée »
		// afficherait « — » sans que l’artisane ait rien saisi de travers. Comparaison de
		// chaînes `HH:MM`, qui est lexicographique par construction — aucune fonction
		// du domaine n'est appelée ici, une table dorée n'en appelle jamais.
		const debutAttendu = heureHHMMDepuisEcritureSpec('9h')
		const finAttendue = heureHHMMDepuisEcritureSpec('19h')
		expect(finAttendue > debutAttendu).toBe(true)
		expect(HEURE_FIN_DEFAUT > HEURE_DEBUT_DEFAUT).toBe(true)
	})

	it('les deux heures sont ecrites sur cinq caracteres HH:MM, la forme d un input time', () => {
		// Le remplissage sur deux chiffres n'est pas décoratif : « 9:00 » n'est pas
		// ce que rend un `<input type="time">`, et deux graphies pour la même heure
		// entreraient dans la persistance.
		HEURES_CRENEAU_ATTENDUES.forEach((attendue) => {
			const valeur = heureHHMMDepuisEcritureSpec(attendue.ecritureSpec)
			expect([attendue.cle, valeur]).toEqual([
				attendue.cle,
				expect.stringMatching(/^\d\d:\d\d$/),
			])
		})
		expect(HEURE_DEBUT_DEFAUT).toMatch(/^\d\d:\d\d$/)
		expect(HEURE_FIN_DEFAUT).toMatch(/^\d\d:\d\d$/)
	})

	it('chaque cle d heure est unique', () => {
		const cles = HEURES_CRENEAU_ATTENDUES.map((heure) => heure.cle)
		expect(new Set(cles).size).toBe(cles.length)
	})
})

describe('table doree — CATEGORIES_RAPPORT (doc de criteres CA-STA-3, l.153)', () => {
	it('la table est figee (5 entrees, identifiant derive du libelle de la source)', () => {
		// 3. Cardinal épinglé des deux côtés : le premier interdit de retirer une
		//    ligne de l'attendu pour faire passer, le second refuse toute addition
		//    ou suppression en production. CA-STA-3 dit « Cinq catégories » : livrer
		//    les quatre du rapport et oublier Vacances ferait rougir la seconde.
		expect(CATEGORIES_RAPPORT_ATTENDUES).toHaveLength(5)
		expect(CATEGORIES_RAPPORT).toHaveLength(CATEGORIES_RAPPORT_ATTENDUES.length)

		// 4. Jeu de valeurs épinglé DANS L'ORDRE — c'est l'ordre des lignes du
		//    rapport, et celui qui tranche les égalités du prorata (KR-073).
		expect([...CATEGORIES_RAPPORT]).toEqual([
			'production',
			'autre',
			'marche',
			'boutique',
			'vacances',
		])

		// 5. Comparaison champ à champ, en bouclant sur L'ATTENDU. Boucler sur la
		//    production ne verrait pas une ligne supprimée : elle itérerait une fois
		//    de moins et passerait au vert.
		CATEGORIES_RAPPORT_ATTENDUES.forEach((attendu) => {
			expect([attendu.rang, CATEGORIES_RAPPORT[attendu.rang]]).toEqual([
				attendu.rang,
				attendu.id,
			])
			expect(attendu.id).toBe(identifiantDepuisLibelleSpec(attendu.libelleAffiche))
		})
	})

	it('les cinq libelles se lisent dans CA-STA-3, dans cet ordre', () => {
		// « Cinq catégories — Production, Autre, Marché, Boutique, Vacances — … » :
		// le segment entre les deux tirets cadratins, découpé sur la virgule.
		const segments = LIGNE_SPEC_CA_STA_3.split(TIRET_CADRATIN)
		const enumeres = (segments[1] ?? '')
			.split(',')
			.map((valeur) => valeur.trim())
			.filter((valeur) => valeur !== '')

		expect(enumeres).toEqual(
			CATEGORIES_RAPPORT_ATTENDUES.map((attendu) => attendu.libelleAffiche),
		)
	})

	it('le § 9 porte les memes cinq mots, dans le meme ordre', () => {
		// Seconde source, lue séparément : la palette de données du § 9 énumère les
		// mêmes catégories dans le même ordre. Deux sections qui divergeraient
		// seraient un défaut du doc, pas un détail à trancher dans le code.
		expect(CELLULES_SPEC_PALETTE_DONNEES).toHaveLength(CATEGORIES_RAPPORT_ATTENDUES.length)
		CATEGORIES_RAPPORT_ATTENDUES.forEach((attendu) => {
			expect(CELLULES_SPEC_PALETTE_DONNEES[attendu.rang]).toBe(
				`**${attendu.libelleAffiche}**`,
			)
		})
	})

	it('chaque categorie est unique', () => {
		const ids = CATEGORIES_RAPPORT_ATTENDUES.map((categorie) => categorie.id)
		expect(new Set(ids).size).toBe(ids.length)
		expect(new Set(CATEGORIES_RAPPORT).size).toBe(CATEGORIES_RAPPORT.length)
	})

	it('CategorieTemps porte les quatre categories de travail, et exclut vacances', () => {
		// Spec consolidée § 1.4, l.68 : les vacances ne sont pas du temps de travail
		// (doc de critères § 14 point 14, cas 7 : un marqueur, jamais une enveloppe).
		expect(LIGNE_SPEC_TEMPS_TRAVAIL_TOTAL).toContain('Les vacances en sont exclues')

		const horsTravail = CATEGORIES_RAPPORT_ATTENDUES.filter(
			(categorie) => !categorie.porteDuTempsDeTravail,
		)
		expect(horsTravail.map((categorie) => categorie.id)).toEqual(['vacances'])

		expect(CATEGORIES_TEMPS_ATTENDUES).toHaveLength(4)
		expect([...CATEGORIES_TEMPS_ATTENDUES]).toEqual(
			CATEGORIES_RAPPORT_ATTENDUES.filter((categorie) => categorie.porteDuTempsDeTravail).map(
				(categorie) => categorie.id,
			),
		)

		// Épinglage à la compilation de l'exclusion elle-même : si l'`Exclude` de
		// `regles.ts` disparaissait, l'erreur attendue n'existerait plus et `tsc`
		// ferait échouer CE fichier — un registre ne se relâche pas en silence.
		// @ts-expect-error vacances n est pas une categorie de temps de travail (spec consolidee, 1.4, l.68)
		const refuse: CategorieTemps = 'vacances'
		expect(refuse).toBe('vacances')
	})
})

describe('table doree — LIBELLES_CATEGORIE (doc de criteres CA-STA-3, l.153)', () => {
	it('la table est figee (5 entrees, cle et graphie affichee)', () => {
		// 3. Cardinal épinglé des deux côtés.
		expect(CATEGORIES_RAPPORT_ATTENDUES).toHaveLength(5)
		expect(Object.keys(LIBELLES_CATEGORIE)).toHaveLength(CATEGORIES_RAPPORT_ATTENDUES.length)

		// 4. Jeu de clés épinglé, DANS L'ORDRE — `toEqual`, jamais `toContain`.
		expect(Object.keys(LIBELLES_CATEGORIE)).toEqual([
			'production',
			'autre',
			'marche',
			'boutique',
			'vacances',
		])

		// 5. Comparaison en bouclant sur L'ATTENDU, un `expect` par entrée. La clé
		//    voyage DANS l'assertion : sans elle, le message d'échec n'oppose que
		//    deux chaînes qui se ressemblent (« Marché » / « Marche ») sans dire
		//    laquelle des cinq entrées a bougé.
		CATEGORIES_RAPPORT_ATTENDUES.forEach((attendu) => {
			const reel = LIBELLES_CATEGORIE[attendu.id as keyof typeof LIBELLES_CATEGORIE]
			expect([attendu.id, reel]).toEqual([attendu.id, attendu.libelleAffiche])
			// Et le rang, séparément : réordonner la table de production sans
			// réordonner la source doit rougir.
			expect(Object.keys(LIBELLES_CATEGORIE)[attendu.rang]).toBe(attendu.id)
		})
	})

	it('production s affiche Production, jamais la graphie de modele de donnees', () => {
		// La spec consolidée écrit « fabrication » (§ 1.5, l.84) et « travail
		// manuel » (§ 1.6, l.89) ; CA-STA-3 écrit « Production », et le doc de
		// critères gagne sur toute contradiction (CLAUDE.md § The product). Sans
		// cette ligne, un agent qui relit la seule spec consolidée poserait
		// « Fabrication » sur la ligne du rapport et rien ne le verrait.
		expect(LIBELLES_CATEGORIE.production).toBe('Production')
		expect(LIGNE_SPEC_CA_STA_3).toContain('Production')
		expect(LIGNE_SPEC_TEMPS_TRAVAIL_TOTAL).toContain('fabrication')
		expect(LIBELLES_CATEGORIE.production).not.toBe('Fabrication')
	})

	it('chaque cle et chaque libelle est unique', () => {
		const cles = CATEGORIES_RAPPORT_ATTENDUES.map((categorie) => categorie.id)
		expect(new Set(cles).size).toBe(cles.length)

		// Deux catégories qui porteraient le même libellé seraient indistinguables
		// dans la légende, et CA-STA-4 tomberait sans qu'un test de forme le voie.
		const libelles = CATEGORIES_RAPPORT_ATTENDUES.map((categorie) => categorie.libelleAffiche)
		expect(new Set(libelles).size).toBe(libelles.length)
		expect(new Set(Object.values(LIBELLES_CATEGORIE)).size).toBe(
			Object.values(LIBELLES_CATEGORIE).length,
		)
	})

	it('aucun libelle n est vide ni entoure d espaces', () => {
		// Un libellé qui se vide ne fait pas rougir une assertion de forme — il rend
		// la ligne du rapport muette en silence.
		CATEGORIES_RAPPORT_ATTENDUES.forEach((attendu) => {
			expect(attendu.libelleAffiche.length).toBeGreaterThan(0)
			expect(attendu.libelleAffiche).toBe(attendu.libelleAffiche.trim())
		})
	})
})

describe('table doree — CATEGORIE_PAR_TYPE_CRENEAU (spec consolidee 3 l.155 x CA-STA-3 l.153)', () => {
	it('la table est figee (2 entrees, un type de creneau vers une categorie)', () => {
		// 3. Cardinal épinglé des deux côtés : un troisième type de créneau qui
		//    n'aurait pas sa catégorie ferait rougir ici, pas en production.
		expect(PROJECTIONS_CRENEAU_ATTENDUES).toHaveLength(2)
		expect(Object.keys(CATEGORIE_PAR_TYPE_CRENEAU)).toHaveLength(
			PROJECTIONS_CRENEAU_ATTENDUES.length,
		)

		// 4. Jeu de clés épinglé, DANS L'ORDRE de la section 3.
		expect(Object.keys(CATEGORIE_PAR_TYPE_CRENEAU)).toEqual(['marche', 'boutique'])

		// 5. Comparaison en bouclant sur L'ATTENDU, la clé dans l'assertion.
		PROJECTIONS_CRENEAU_ATTENDUES.forEach((attendu) => {
			const reel =
				CATEGORIE_PAR_TYPE_CRENEAU[
					attendu.typeCreneau as keyof typeof CATEGORIE_PAR_TYPE_CRENEAU
				]
			expect([attendu.typeCreneau, reel]).toEqual([attendu.typeCreneau, attendu.categorie])
		})
	})

	it('chaque type projete vient de la spec, chaque cible vient de CA-STA-3', () => {
		// Les deux bouts de la projection sont relus dans LEUR source : la clé dans
		// l'énumération de la section 3, la valeur dans celle de CA-STA-3. Écrire la
		// projection sans ça reviendrait à supposer que les deux listes coïncident.
		PROJECTIONS_CRENEAU_ATTENDUES.forEach((attendu) => {
			expect(TYPES_CRENEAU_ATTENDUS.map((type) => type.id)).toContain(attendu.typeCreneau)
			expect(CATEGORIES_RAPPORT_ATTENDUES.map((categorie) => categorie.id)).toContain(
				attendu.categorie,
			)
		})
	})

	it('aucune cible ne sort du temps de travail — jamais vacances', () => {
		// Un créneau qui compterait en « Vacances » sortirait du temps de travail
		// (spec consolidée § 1.4, l.68) : le total du jour perdrait sa plage sans
		// qu'une ligne d'erreur ne le dise.
		PROJECTIONS_CRENEAU_ATTENDUES.forEach((attendu) => {
			const visee = CATEGORIES_RAPPORT_ATTENDUES.find(
				(categorie) => categorie.id === attendu.categorie,
			)
			expect([attendu.typeCreneau, visee?.porteDuTempsDeTravail]).toEqual([
				attendu.typeCreneau,
				true,
			])
		})
		expect(Object.values(CATEGORIE_PAR_TYPE_CRENEAU)).not.toContain('vacances')
	})

	it('chaque cle et chaque cible est unique', () => {
		// Deux types qui viseraient la même catégorie fondraient deux lignes du
		// rapport en une, et le prorata du cas 10 n'aurait plus de sens.
		const cles = PROJECTIONS_CRENEAU_ATTENDUES.map((projection) => projection.typeCreneau)
		expect(new Set(cles).size).toBe(cles.length)
		const cibles = PROJECTIONS_CRENEAU_ATTENDUES.map((projection) => projection.categorie)
		expect(new Set(cibles).size).toBe(cibles.length)
		expect(new Set(Object.values(CATEGORIE_PAR_TYPE_CRENEAU)).size).toBe(
			Object.values(CATEGORIE_PAR_TYPE_CRENEAU).length,
		)
	})
})

describe('table doree — LIBELLE_ETAT_AJUSTE (doc de criteres § 3 bis, CA-AUT-5, l.80)', () => {
	it('la table est figee (1 entree, graphie derivee du mot de CA-AUT-5)', () => {
		// 3. Cardinal épinglé côté attendu. Côté production, la constante est un
		//    export scalaire nommé : son cardinal est tenu par le contrôle de types,
		//    comme celui de `TYPE_CRENEAU_DEFAUT` et du SMIC de référence.
		expect(ETAT_AJUSTE_ATTENDU.cle).toBe('LIBELLE_ETAT_AJUSTE')

		// Le mot attendu se lit DANS la ligne du critère, entre guillemets français
		// — c'est ce qui interdit de le recopier depuis `regles.ts`.
		expect(LIGNE_SPEC_CA_AUT_5).toContain(`« ${ETAT_AJUSTE_ATTENDU.motSource} »`)

		// 5. La graphie affichée se DÉRIVE du mot de la source, elle n'est jamais
		//    écrite en littéral dans cette table.
		expect(LIBELLE_ETAT_AJUSTE).toBe(graphieDePastille(ETAT_AJUSTE_ATTENDU.motSource))
	})

	it('le libelle porte son accent, sa capitale de tete, et aucun espace de bordure', () => {
		// Six caractères, accent compris : « Ajusté » perdu en « Ajuste » passerait
		// une comparaison faite à la légère, et la pastille afficherait un mot que
		// le critère n'écrit pas.
		expect(LIBELLE_ETAT_AJUSTE).toHaveLength(ETAT_AJUSTE_ATTENDU.motSource.length)
		expect(LIBELLE_ETAT_AJUSTE.normalize('NFD')).toMatch(/\p{Diacritic}/u)
		expect(LIBELLE_ETAT_AJUSTE.charAt(0)).toBe(
			ETAT_AJUSTE_ATTENDU.motSource.charAt(0).toUpperCase(),
		)
		expect(LIBELLE_ETAT_AJUSTE.trim()).toBe(LIBELLE_ETAT_AJUSTE)
		expect(LIBELLE_ETAT_AJUSTE).not.toBe('')
	})

	it('reste un registre DISTINCT de LIBELLES_ETAT — deux axes, jamais couples', () => {
		// `LIBELLES_ETAT` décrit ce qui se passe sur la carte d'une SÉANCE ; celui-ci
		// nomme l'état du temps « Autre » d'une JOURNÉE (CA-AUT-5). Les fondre ferait
		// changer la pastille d'un écran avec celle de l'autre, sans qu'aucune des
		// deux sources ne l'ait demandé — même veto que LIBELLES_STATUT_LIGNE.
		expect(Object.values(LIBELLES_ETAT)).not.toContain(LIBELLE_ETAT_AJUSTE)
		expect(Object.values(LIBELLES_STATUT_LIGNE)).not.toContain(LIBELLE_ETAT_AJUSTE)
	})
})

describe('table doree — RENOMMABLE_PAR_STATUT (doc de criteres CA-FIN-10, l.100)', () => {
	it('la table est figee (5 entrees, statut et droit au renommage)', () => {
		// 3. Cardinal épinglé des deux côtés.
		expect(RENOMMABLES_ATTENDUS).toHaveLength(5)
		expect(Object.keys(RENOMMABLE_PAR_STATUT)).toHaveLength(RENOMMABLES_ATTENDUS.length)

		// 4. Jeu de clés épinglé, dans l'ordre de vie d'une séance — `toEqual`,
		//    jamais `toContain` : l'ordre et l'exhaustivité comptent tous les deux.
		expect(Object.keys(RENOMMABLE_PAR_STATUT)).toEqual([
			'nouveau',
			'demarre',
			'pause',
			'termine',
			'archive',
		])

		// 5. Comparaison en bouclant sur L'ATTENDU, un `expect` par entrée. Le statut
		//    voyage DANS l'assertion : un `true`/`false` nu ne dirait pas lequel des
		//    cinq a basculé.
		RENOMMABLES_ATTENDUS.forEach((attendu) => {
			const reel = RENOMMABLE_PAR_STATUT[attendu.statut as keyof typeof RENOMMABLE_PAR_STATUT]
			expect([attendu.statut, reel]).toEqual([attendu.statut, attendu.renommable])
			// Et le rang, séparément : réordonner le registre doit rougir.
			expect(Object.keys(RENOMMABLE_PAR_STATUT)[attendu.rang]).toBe(attendu.statut)
		})
	})

	it('chaque droit attendu est lu dans la phrase de CA-FIN-10 qui range son statut', () => {
		// Le booléen attendu n'est pas cru sur parole : son mot source doit figurer
		// dans la parenthèse des admis s'il vaut `true`, dans la phrase du refus s'il
		// vaut `false` — et jamais dans les deux.
		const admis = phraseDeLaSource(
			LIGNE_SPEC_CA_FIN_10,
			/\(([^)]*)\) se \*\*renomme\*\*/,
			'statuts admis',
		)
		const refuses = phraseDeLaSource(
			LIGNE_SPEC_CA_FIN_10,
			/Une séance ([^.]*) ne se renomme pas\./,
			'statuts refusés',
		)
		expect(admis).toBe('nouvelle, démarrée ou en pause')
		expect(refuses).toBe('terminée ou archivée')

		RENOMMABLES_ATTENDUS.forEach((attendu) => {
			expect([
				attendu.statut,
				admis.includes(attendu.motSource),
				refuses.includes(attendu.motSource),
			]).toEqual([attendu.statut, attendu.renommable, !attendu.renommable])
		})
	})

	it('les statuts admis sont exactement ceux que nomme le § 14 point 32, l.557', () => {
		// Identifiants DÉRIVÉS des libellés du modèle de données (`démarré` →
		// `demarre`), jamais recopiés : c'est ce qui relie le mot féminin de
		// CA-FIN-10 à la clé persistée.
		const nommes = [...LIGNE_SPEC_POINT_32.matchAll(/`([^`]+)`/g)].map((trouve) =>
			identifiantDepuisLibelleSpec(trouve[1] ?? ''),
		)
		expect(nommes).toHaveLength(3)

		expect(
			RENOMMABLES_ATTENDUS.filter((attendu) => attendu.renommable).map((a) => a.statut),
		).toEqual(nommes)
		expect(
			Object.keys(RENOMMABLE_PAR_STATUT).filter(
				(statut) => RENOMMABLE_PAR_STATUT[statut as keyof typeof RENOMMABLE_PAR_STATUT],
			),
		).toEqual(nommes)
	})

	it('couvre exactement les cinq statuts, refus compris, sans doublon', () => {
		// Le jeu de statuts se DÉRIVE de STATUTS_ATTENDUS (spec consolidée § 3,
		// l.135) : un sixième statut qui entrerait sans son droit au renommage
		// rougirait ici avant de tomber, côté service, dans un `undefined` falsy.
		const ids = STATUTS_ATTENDUS.map((statut) => statut.id)
		expect(RENOMMABLES_ATTENDUS.map((attendu) => attendu.statut)).toEqual(ids)
		expect(Object.keys(RENOMMABLE_PAR_STATUT)).toEqual(ids)

		RENOMMABLES_ATTENDUS.forEach((attendu) => {
			expect(STATUTS_ATTENDUS[attendu.rang]?.id).toBe(attendu.statut)
		})

		const statuts = RENOMMABLES_ATTENDUS.map((attendu) => attendu.statut)
		expect(new Set(statuts).size).toBe(statuts.length)
		const mots = RENOMMABLES_ATTENDUS.map((attendu) => attendu.motSource)
		expect(new Set(mots).size).toBe(mots.length)

		// Un booléen, jamais une valeur « vraie » par coercition : `1` ou `'oui'`
		// passeraient la garde du service et rendraient la table illisible.
		Object.values(RENOMMABLE_PAR_STATUT).forEach((valeur) => {
			expect(typeof valeur).toBe('boolean')
		})
	})
})
