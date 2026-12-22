import type { EntreeMenu } from './brain/components'
import type { TableRoutes } from './brain/Router'

/**
 * Table de routes réelle du produit — injectée dans `creerRouter`, jamais une
 * constante que `brain/` connaîtrait lui-même (voir `src/brain/Router.ts`, qui ne
 * reçoit la table qu'en paramètre).
 *
 * Les destinations s'ajoutent ici au fil des features, jamais dans `brain/`.
 * Ce fichier **compose** — il nomme des écrans de plusieurs features, et c'est du
 * câblage, pas du couplage (KR-008). Rien d'autre qu'une destination n'y transite :
 * un type, un utilitaire ou une valeur qui aurait besoin de passer par ici doit
 * d'abord remonter en contrat `brain/`.
 *
 * `cloture` — titre exact « Terminer la séance », présentation `push` : l'écran
 * s'empile sur l'Accueil et sort par une flèche de retour (CA-NAV-3, CA-NAV-4).
 * Le titre reste le nom accessible de la région même quand l'écran affiche à sa
 * place la référence de la séance (`CoquilleEcran.enTeteTitre`).
 *
 * `production` — titre exact « Production », présentation `push` : une entrée de
 * menu, pas un remplacement de racine (CA-NAV-3, `.claude/raffinage/
 * production-it1.plan.md` §3.A/§4). `Router.presenter` remplacerait la pile, et
 * `retour()` refuse de dépiler le dernier écran — Production serait alors sans
 * issue.
 *
 * `nouvelle-seance` — titre exact « Nouvelle séance », présentation `modale` : elle
 * surgit du bas par-dessus Production et sort par une croix (CA-NAV-3, CA-NAV-4,
 * CA-NAV-5, `.claude/raffinage/production-it3.plan.md` §3/§4). `modale` et non
 * `push` : c'est une saisie qu'on ouvre et qu'on referme sur place, pas une
 * destination où l'on descend — et l'affordance de sortie s'en dérive seule
 * (`CoquilleEcran`).
 *
 * `catalogue` — titre exact « Catalogue », présentation `push` : entrée de menu
 * entre Vacances et Réglages (CA-CAT-7, `ENTREES_MENU` ci-dessous).
 *
 * `modele` — titre exact « Modèle d'objet », présentation `modale` : une saisie
 * qu'on ouvre et referme sur place, comme `nouvelle-seance`
 * (`.claude/raffinage/catalogue-it1.plan.md` §3/§5 lot 2, CA-NAV-4/5). Ce titre
 * reste le nom accessible de la région, jamais affiché en clair — le titre
 * visible (« Nouveau modèle ») se pose en `CoquilleEcran.enTeteTitre`
 * (`EcranModele.tsx`).
 *
 * `reglages` — titre exact « Réglages », présentation `push` : entrée de menu
 * en fin de liste (CA-NAV-2, `ENTREES_MENU` ci-dessous). Même libellé que le
 * `<h1>` que `CoquilleEcran` en dérive (reglages-it1.plan.md §3/§5 lot 2).
 *
 * `marches-boutiques` — titre exact « Marchés / Boutiques », présentation
 * `push` : entrée de menu entre Production et Vacances (CA-NAV-2, `ENTREES_MENU`
 * ci-dessous ; `.claude/raffinage/creneaux-it1.plan.md` §3.A/§4/§5 lot 3).
 * L'id est IMPOSÉ par `ENTREES_MENU`, qui le déclarait déjà, inactif, avant
 * cette itération.
 *
 * `nouveau-creneau` — titre exact « Nouveau créneau », présentation `modale` :
 * une saisie qu'on ouvre et referme sur place, comme `nouvelle-seance`/`modele`
 * (creneaux-it1.plan.md §3/§5 lot 3, CA-NAV-4/5). Ce titre reste le nom
 * accessible de la région — `CoquilleEcran.enTeteTitre` porte lui aussi
 * « Nouveau créneau » dès it1 (`EcranFormulaireCreneau.tsx`).
 *
 * `modifier-creneau` — titre exact « Modifier le créneau », présentation
 * `modale` : itération 2 de `creneaux` (`.claude/raffinage/creneaux-it2.plan.md`
 * §3.B/§4/§5 lot 2, CA-NAV-5). DEUX routes pour un seul composant
 * (`EcranFormulaireCreneau.tsx`, renommé à it3) :
 * une route unique aurait laissé `CoquilleEcran.tsx:226` annoncer « Nouveau
 * créneau » au lecteur d'écran pendant que l'écran affiche « Modifier le
 * créneau » (plan it2 §8 désaccord 1) — `nouveau-creneau` ne s'applique qu'à
 * la création (`idCreneau={null}` en dur, `CompositionEcrans.tsx`), jamais à
 * l'édition.
 *
 * `vacances` — titre exact « Vacances », présentation `push` : entrée de menu
 * entre Marchés / Boutiques et Catalogue (CA-NAV-2, `ENTREES_MENU` ci-dessous ;
 * `.claude/raffinage/vacances-it1.plan.md` §3/§5 lot 2). L'id est IMPOSÉ par
 * `ENTREES_MENU`, qui le déclarait déjà, inactif, avant cette itération.
 *
 * `nouvelle-periode` — titre exact « Nouvelle période », présentation
 * `modale` : une saisie qu'on ouvre et referme sur place, comme
 * `nouveau-creneau`/`nouvelle-seance` (vacances-it1.plan.md §3/§5 lot 2,
 * CA-NAV-4/5). Ce titre reste le nom accessible de la région, porté aussi par
 * `CoquilleEcran.enTeteTitre` (`EcranPeriodeVacances.tsx`).
 *
 * `modifier-periode` — titre exact « Modifier la période », présentation
 * `modale` : itération 2 de `vacances` (`.claude/raffinage/vacances-it2.plan.md`
 * §3/§5 lot 1, CA-NAV-5). DEUX routes pour un seul composant
 * (`EcranPeriodeVacances.tsx`), même arbitrage qu'entre `nouveau-creneau` et
 * `modifier-creneau` : une route unique aurait laissé `CoquilleEcran` annoncer
 * « Nouvelle période » au lecteur d'écran pendant que l'écran affiche « Modifier
 * la période ». Ajout strictement ADDITIF — `nouvelle-periode` garde son titre
 * et ne s'applique qu'à la création (`idPeriode={null}` en dur,
 * `CompositionEcrans.tsx`), jamais à l'édition.
 *
 * `statistiques` — titre exact « Statistiques », présentation `push` :
 * itération 2 de `statistiques` (`.claude/raffinage/statistiques-it2.plan.md`
 * §3/§5 lot 3, CA-NAV-2/3). L'id est IMPOSÉ par `ENTREES_MENU`, qui le
 * déclarait déjà, inactif et première de la liste, depuis l'itération 1 de
 * `catalogue`. UN écran, trois vues en ONGLETS internes (Rapport / Graphique /
 * Moyennes) — jamais trois routes : CA-NAV-4/5 comptent l'écran une fois.
 *
 * `temps-autre` — titre exact « Temps « Autre » », présentation `push` :
 * itération 1 de `autre` (`.claude/raffinage/autre-it1.plan.md` §3/§5 lot 3,
 * CA-AUT-5). **Absente d'`ENTREES_MENU`** — ce n'est pas une entrée de menu
 * (CA-NAV-2 reste à ses six entrées) mais la destination du bloc cumul de
 * l'Accueil rendu actionnable (`chronometre`, `BlocCumulJour.onOuvrir`).
 */
export const routes: TableRoutes = {
	accueil: { titre: 'Accueil', presentation: 'racine' },
	cloture: { titre: 'Terminer la séance', presentation: 'push' },
	production: { titre: 'Production', presentation: 'push' },
	'nouvelle-seance': { titre: 'Nouvelle séance', presentation: 'modale' },
	catalogue: { titre: 'Catalogue', presentation: 'push' },
	modele: { titre: "Modèle d'objet", presentation: 'modale' },
	reglages: { titre: 'Réglages', presentation: 'push' },
	'marches-boutiques': { titre: 'Marchés / Boutiques', presentation: 'push' },
	'nouveau-creneau': { titre: 'Nouveau créneau', presentation: 'modale' },
	'modifier-creneau': { titre: 'Modifier le créneau', presentation: 'modale' },
	vacances: { titre: 'Vacances', presentation: 'push' },
	'nouvelle-periode': { titre: 'Nouvelle période', presentation: 'modale' },
	'modifier-periode': { titre: 'Modifier la période', presentation: 'modale' },
	statistiques: { titre: 'Statistiques', presentation: 'push' },
	'temps-autre': { titre: 'Temps « Autre »', presentation: 'push' },
}

/**
 * L'écran Accueil (`chronometre`) — identifiant que `App.tsx` teste pour savoir
 * QUEL composant rendre. Distinct de `ECRAN_RACINE` ci-dessous : les deux valent
 * `'accueil'` aujourd'hui, mais ils répondent à deux questions différentes
 * (« quel écran rendre » vs « quel écran est le fond de la pile du routeur »).
 * Revue tech-lead (PR, production-it1, BUG-028/finding 1) : les confondre ferait
 * qu'un futur écran de fond différent d'Accueil retomberait sur `EcranAccueil`
 * en silence, sous l'identité de cet autre écran, au lieu de lever.
 */
export const ECRAN_ACCUEIL = 'accueil'

/** Écran de fond de l'application — passé à `creerRouter(routes, ECRAN_RACINE)`. */
export const ECRAN_RACINE = ECRAN_ACCUEIL

/**
 * Les six entrées du menu principal, dans l'ordre CA-NAV-2 — données pures
 * consommées par `brain/components/MenuPrincipal`, qui ne connaît aucune
 * destination du produit (même doctrine que `routes` ci-dessus et que
 * `debutEnTete` sur `CoquilleEcran`).
 *
 * Six entrées `actif: true` : Production et Catalogue depuis l'itération 1
 * de `catalogue`, Réglages depuis l'itération 1 de `reglages`
 * (reglages-it1.plan.md §5 lot 2), Marchés / Boutiques depuis l'itération 1 de
 * `creneaux` (creneaux-it1.plan.md §5 lot 3), Vacances depuis l'itération 1 de
 * `vacances` (vacances-it1.plan.md §5 lot 2), Statistiques depuis l'itération 2
 * de `statistiques` (statistiques-it2.plan.md §3/§5 lot 3) — dernière à
 * basculer active, sa feature n'existant qu'à partir de là (contrat de design
 * §3.A, doctrine d'inertie structurelle §3.F, désormais close).
 *
 * `tracesIcone` : attributs `d` des `<path>` de `project/Atelier Artisan.dc.html`
 * l.579-587, dans l'ordre du canonique, sans le chevron de fin de ligne (rendu à
 * part par `MenuPrincipal`, même tracé que `TRACE_CHEVRON`). Deux icônes du
 * canonique ne sont pas des `<path>` : le rond central de Vacances (l.582) est un
 * `<circle cx="12" cy="12" r="4">`, converti ici en arc de cercle équivalent (même
 * centre, même rayon — aucune valeur inventée, une notation SVG pour une autre) ;
 * les neuf traits de Réglages (l.587) sont des `<line>`, convertis en segments
 * `M x1 y1L x2 y2` équivalents. Les deux conversions rendent exactement la même
 * géométrie que le canonique : `EntreeMenu.tracesIcone` (contrat figé au lot 1) ne
 * porte que des `d` de `<path>`, et CLAUDE.md est explicite — « Match the rendered
 * result; do not copy the prototype's internal structure ».
 */
export const ENTREES_MENU: readonly EntreeMenu[] = [
	{
		id: 'statistiques',
		libelle: 'Statistiques',
		tracesIcone: ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
		actif: true,
	},
	{
		id: 'production',
		libelle: 'Production',
		tracesIcone: [
			'M13 16a3 3 0 0 1 2.24 5',
			'M18 12h.01',
			'M18 21h-8a4 4 0 0 1-4-4 7 7 0 0 1 7-7h.2L9.6 6.4a1 1 0 1 1 2.8-2.8L15.8 7h.2c3.3 0 6 2.7 6 6v1a2 2 0 0 1-2 2h-1a3 3 0 0 0-3 3',
			'M20 8.54V4a2 2 0 1 0-4 0v3',
			'M7.612 12.524a3 3 0 1 0-1.6 4.3',
		],
		actif: true,
	},
	{
		id: 'marches-boutiques',
		libelle: 'Marchés / Boutiques',
		tracesIcone: [
			'm2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7',
			'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8',
			'M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4',
			'M2 7h20',
		],
		actif: true,
	},
	{
		id: 'vacances',
		libelle: 'Vacances',
		tracesIcone: [
			// Rond central du soleil (canonique l.582, <circle cx="12" cy="12" r="4">)
			// converti en arc de cercle équivalent — même centre, même rayon.
			'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
			'M12 2v2',
			'M12 20v2',
			'm4.93 4.93 1.41 1.41',
			'm17.66 17.66 1.41 1.41',
			'M2 12h2',
			'M20 12h2',
			'm6.34 17.66-1.41 1.41',
			'm19.07 4.93-1.41 1.41',
		],
		actif: true,
	},
	{
		id: 'catalogue',
		libelle: 'Catalogue',
		tracesIcone: [
			'M10 2v8l3-3 3 3V2',
			'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
		],
		actif: true,
	},
	{
		id: 'reglages',
		libelle: 'Réglages',
		tracesIcone: [
			// Neuf <line> du canonique (l.587), converties en segments équivalents.
			'M21 4L14 4',
			'M10 4L3 4',
			'M21 12L12 12',
			'M8 12L3 12',
			'M21 20L16 20',
			'M12 20L3 20',
			'M14 2L14 6',
			'M8 10L8 14',
			'M16 18L16 22',
		],
		actif: true,
	},
]
