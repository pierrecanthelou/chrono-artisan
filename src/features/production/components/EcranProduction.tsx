import { useEffect, useRef, useState } from 'react'

import { LigneBalayable } from '../../../brain/components'
import { CoquilleEcran, focaliserSortieAccessible } from '../../../brain/components/CoquilleEcran'
import { useRafraichirAuRetour } from '../../../brain/hooks/useRafraichirAuRetour'
import type { EcranCourant } from '../../../brain/Router'
import type { Seance, SeanceService } from '../../../brain/SeanceService'
import { useListeSeances } from '../hooks/useListeSeances'

import { BoutonCreerSeance } from './BoutonCreerSeance'
import { DialogueSuppressionSeance } from './DialogueSuppressionSeance'
import styles from './EcranProduction.module.css'
import { EtatVideProduction } from './EtatVideProduction'
import { LigneSeance } from './LigneSeance'

/**
 * Écran Production (CA-LST-1, CA-LST-2, CA-LST-6) — liste des séances, tous
 * statuts hors archivées, la plus récemment travaillée en premier. Contrat de
 * design `.claude/raffinage/production-it1.plan.md` §3.B/§3.E, ligne activée et
 * rafraîchissement au retour posés à l'itération 2
 * (`.claude/raffinage/production-it2.plan.md` §3, KR-026).
 *
 * `CoquilleEcran` presentation `'push'` (`src/routes.ts`) : `onSortir` reçu tel
 * quel de `App.tsx` (`router.retour`) jusqu'à l'itération 3 ; depuis
 * l'itération 4, il passe par `handleSortir`, qui intercepte le geste retour
 * tant qu'une ligne balayée est révélée (voir plus bas) — même doctrine que
 * `EcranCloture` pour le reste : jamais un second niveau de reconstruction. Un
 * seul `<h1>` dérivé du titre de la route.
 *
 * Trois états : chargement → retour anticipé, coquille vide, JAMAIS le
 * message d'invite — un flash trompeur sur un compte qui a des séances
 * romprait CA-LST-6 ; liste vide / liste non vide → `corps` calculé une
 * seule fois, un seul retour final (même patron que `EcranCloture`, qui
 * calcule `sousTitre`/`corps` pour la même raison : les deux branches
 * partageaient un `<CoquilleEcran>` identique à l'octet près, seul le
 * contenu différait) :
 *  · liste vide résolue → bloc d'invite centré, CTA inerte (it3 l'active) ;
 *  · liste non vide → `<ul>` défilante, chaque `LigneSeance` ouvre sa séance au
 *    clic/clavier (CA-LST-2).
 *
 * `overflow-y: auto` posé sur `.liste` seule (CA-NAV-8) : l'en-tête de
 * `CoquilleEcran` reste `flex: none`, jamais touché par ce fichier — c'est ce qui
 * garde la flèche de retour atteignable pendant le défilement.
 *
 * `useRafraichirAuRetour(auSommet, rafraichir)` (KR-026) : depuis production-it2,
 * cet écran n'est plus démonté quand la clôture s'ouvre par-dessus (App.tsx rend
 * une couche par entrée de `Router.pile()`) — une séance clôturée ou supprimée
 * depuis Production resterait donc affichée sans ce rafraîchissement au retour.
 *
 * Restitution du focus au retour (§3.C du plan) : vit ici, et non dans `App.tsx`,
 * qui ne connaît aucun id de ligne — seul cet écran sait quelle `LigneSeance` a
 * déclenché la navigation. `idLigneOuverteRef` mémorise l'id au clic ;
 * `attenteRestitutionRef` retarde la recherche du nœud DOM jusqu'au rendu
 * SUIVANT le passage `auSommet: false → true`, celui où `seances` porte déjà la
 * liste rafraîchie (`useListeSeances` construit un tableau neuf à chaque lecture
 * résolue, donc sa référence change à chaque fois) — chercher la ligne dès la
 * transition lirait encore l'ancienne liste, `useRafraichirAuRetour` n'ayant pas
 * forcément résolu à cet instant précis. Si la ligne a disparu (séance
 * supprimée entre-temps, §8-3 du plan), le focus va à la sortie de l'en-tête
 * (flèche « Retour »), jamais laissé au `<body>` — même doctrine que la
 * restauration de focus de `brain/components/MenuPrincipal`.
 *
 * Bouton « + » d'en-tête (CA-LST-5, production-it3.plan.md §3) : posé dans
 * `finEnTete` de `CoquilleEcran`, rendu sur les deux branches non-chargement
 * (liste et état vide) — jamais pendant la porte de chargement. Le CTA de l'état
 * vide (`+ Nouvelle création`) pousse la MÊME route par le même `handleCreerSeance`
 * — un seul chemin, deux affordances (CA-LST-6 + CA-LST-5). Restitution de focus
 * au retour de la modale (`creationEnCoursRef`) : même mécanisme que
 * `idLigneOuverteRef` ci-dessus, focus posé sur `boutonCreerRef` plutôt que
 * recherché par id — le bouton « + » ne dépend pas de `seances` et reste monté
 * tout du long (jamais dans la porte de chargement une fois la première lecture
 * résolue).
 *
 * Balayage et suppression (CA-LST-3, CA-LST-4, KR-025 — itération 4,
 * `.claude/raffinage/production-it4.plan.md` §5 lot 2) : `idLigneRevelee` est
 * l'unique état de révélation, partagé par toutes les lignes — en révéler une
 * écrase la valeur, donc toute AUTRE ligne repasse `revele=false` d'elle-même
 * (« une seule ligne ouverte à la fois » découle de cet état unique, pas d'une
 * garde explicite). `handleSortir` referme une ligne révélée au lieu de
 * naviguer (CA-LST-4) ; `LigneBalayable` (`brain/components`) porte le geste et
 * le rendu du bouton révélé, `LigneSeance` reste son `children` inchangé.
 * `seanceASupprimer` porte la séance visée par le dialogue de confirmation —
 * `null` quand aucune n'est en attente ; `DialogueSuppressionSeance` reste
 * monté en permanence (patron `DialogueConfirmation` : l'ouverture appartient à
 * l'appelant), ses props retombent sur des valeurs vides quand `ouvert` est
 * `false`, jamais lues par l'utilisatrice. Après résolution de
 * `seanceService.supprimer` (`onSupprimee`) : dialogue fermé, révélation
 * fermée, puis `rafraichir()` — même patron de rejet ignoré que
 * `useRafraichirAuRetour`, une lecture ratée laisse la liste affichée telle
 * quelle plutôt que de casser l'écran.
 */

/** Libellé du bouton révélé par le balayage — canonique, `project/Atelier Artisan.dc.html` l.418. */
const LIBELLE_ACTION_SUPPRIMER = 'Suppr.'

export type ProprietesEcranProduction = {
	readonly ecran: EcranCourant
	readonly seanceService: SeanceService
	/** Flèche de retour de l'en-tête — `router.retour()`, câblé par `App.tsx`. */
	readonly onSortir: () => void
	/**
	 * Ouvre la séance d'une ligne dans l'écran de clôture existant (CA-LST-2) —
	 * relayée telle quelle à chaque `LigneSeance.onOuvrir`. Requise, comme les
	 * autres callbacks de navigation du produit (`EcranAccueil.onTerminerSeance`) :
	 * un défaut no-op ferait d'un câblage oublié une ligne qui ne fait rien,
	 * silencieusement.
	 *
	 * `production` ne connaît ni la route ni l'écran de destination : il rend un
	 * identifiant de séance, la racine de composition décide où ça mène.
	 */
	readonly onOuvrirSeance: (idSeance: string) => void
	/**
	 * Ouvre l'écran « Nouvelle séance » (modale) — câblée à la fois sur le bouton
	 * « + » de l'en-tête (CA-LST-5) et sur le CTA de l'état vide (CA-LST-6), un
	 * seul chemin pour les deux affordances. **Requise**, pas optionnelle, même
	 * motif que `onOuvrirSeance` : un défaut no-op ferait d'un câblage oublié un
	 * bouton qui ne fait rien, silencieusement.
	 *
	 * `production` ne connaît ni la route ni l'écran de destination : il rend le
	 * geste, la racine de composition décide où ça mène.
	 */
	readonly onCreerSeance: () => void
	/**
	 * `true` quand cet écran est le **sommet** de la pile de navigation ; `false`
	 * quand il reste monté, masqué, sous la clôture poussée par-dessus
	 * (production-it2 §3.B). Déclenche le rafraîchissement de la liste et la
	 * restitution du focus au retour — jamais pour se masquer lui-même, c'est
	 * `App` qui rend les couches.
	 *
	 * **Requise**, pas optionnelle, exactement comme `EcranAccueil.auSommet` : un
	 * défaut à `true` ferait passer un câblage oublié pour un écran toujours au
	 * sommet, et une ligne déjà supprimée resterait affichée — silencieusement.
	 */
	readonly auSommet: boolean
}

export function EcranProduction({
	ecran,
	seanceService,
	onSortir,
	onOuvrirSeance,
	onCreerSeance,
	auSommet,
}: ProprietesEcranProduction) {
	const { chargement, seances, rafraichir } = useListeSeances(seanceService)
	useRafraichirAuRetour(auSommet, rafraichir)

	const listeRef = useRef<HTMLUListElement | null>(null)
	const boutonCreerRef = useRef<HTMLButtonElement | null>(null)
	const idLigneOuverteRef = useRef<string | null>(null)
	const creationEnCoursRef = useRef(false)
	const auSommetPrecedentRef = useRef(auSommet)
	const attenteRestitutionRef = useRef(false)

	// Balayage (CA-LST-3, CA-LST-4) : id de la seule ligne révélée, ou `null`. Un
	// état, pas une dérivée — c'est l'appelant qui possède la révélation
	// (`brain/components/LigneBalayable` est entièrement contrôlé).
	const [idLigneRevelee, setIdLigneRevelee] = useState<string | null>(null)
	// Séance visée par le dialogue de suppression, ou `null` quand aucune n'est
	// en attente -- `DialogueSuppressionSeance` reste monté, `ouvert` en dérive.
	const [seanceASupprimer, setSeanceASupprimer] = useState<Seance | null>(null)
	// Id de la dernière séance supprimée, en attente que `seances` la retire --
	// voir l'effet de restitution de focus plus bas.
	const idSeanceSupprimeeRef = useRef<string | null>(null)

	// Vue dérivée d'`idLigneRevelee` : une révélation ne vaut que tant que sa
	// ligne existe encore. Sans ce filtre, `LigneBalayable.handleFocus` rouvrant
	// la ligne au moment où Radix restitue le focus au bouton « Suppr. » qui a
	// déclenché le dialogue (avant que `rafraichir()` n'ait retiré la ligne)
	// laisserait l'id d'une séance supprimée avaler indéfiniment le geste retour
	// (CA-LST-4) -- revue tech-lead PR production-it4, reproduit par un test qui
	// retient `rafraichir()` pour forcer l'ordre (sinon la résolution immédiate
	// du mock masque le défaut).
	const idRevele = seances.some((resume) => resume.seance.id === idLigneRevelee)
		? idLigneRevelee
		: null

	// Restitution de focus après suppression (§8-8 du plan it4) : la ligne visée
	// disparaît de `seances` une fois `rafraichir()` résolu, potentiellement après
	// que Radix a déjà rendu le focus au bouton « Suppr. » qui a ouvert le
	// dialogue (`DialogueConfirmation.handleCloseAutoFocus`) -- ce bouton se
	// démonte alors avec le focus dessus, et le navigateur le fait retomber sur
	// `<body>`. Jamais posé DANS `handleSeanceSupprimee` : Radix restitue son
	// propre focus après coup, un appel synchrone y serait écrasé.
	useEffect(() => {
		const idCible = idSeanceSupprimeeRef.current
		if (idCible === null || seances.some((resume) => resume.seance.id === idCible)) {
			return
		}
		idSeanceSupprimeeRef.current = null
		if (document.activeElement === document.body) {
			focaliserSortieAccessible(ecran.presentation)
		}
	}, [seances, ecran.presentation])

	useEffect(() => {
		const precedent = auSommetPrecedentRef.current
		auSommetPrecedentRef.current = auSommet

		if (!auSommet) {
			// Écran masqué : rien à restituer tant qu'il ne redevient pas sommet.
			return
		}

		if (!precedent) {
			// Vient de redevenir sommet : la liste affichée à CE rendu peut encore
			// être celle d'avant le départ — on attend le rendu suivant, déclenché
			// par le rafraîchissement (`seances` change de référence à chaque
			// lecture résolue), avant de restituer le focus.
			attenteRestitutionRef.current =
				idLigneOuverteRef.current !== null || creationEnCoursRef.current
			return
		}

		if (!attenteRestitutionRef.current) {
			return
		}
		attenteRestitutionRef.current = false

		if (creationEnCoursRef.current) {
			creationEnCoursRef.current = false
			// Le bouton « + » ne dépend pas de `seances` (il est posé dans
			// `finEnTete`, hors de la liste) : pas besoin de le rechercher dans le
			// DOM, la ref suffit — il reste monté tout du long (jamais démonté par
			// la porte de chargement une fois la première lecture résolue).
			boutonCreerRef.current?.focus()
			return
		}

		const idCible = idLigneOuverteRef.current
		idLigneOuverteRef.current = null
		if (idCible === null) {
			return
		}

		const lignes = listeRef.current !== null ? [...listeRef.current.querySelectorAll('li')] : []
		const ligneCible = lignes.find((ligne) => ligne.dataset.idSeance === idCible)
		const boutonCible = ligneCible?.querySelector<HTMLButtonElement>('button') ?? null
		if (boutonCible !== null) {
			boutonCible.focus()
			// KR-039 : `boutonCible` vit à l'intérieur de `LigneBalayable`
			// (`brain/components`), dont l'`onFocus` interne révèle la ligne pour
			// tout focus() externe non restitué par son propre mécanisme privé
			// (`restitutionFocusRef`). Sans ce désarmement, une ligne rouverte
			// juste après un retour de clôture (ex. reprendre puis rouvrir la même
			// séance) resterait révélée en silence, et le PREMIER clic suivant
			// sur cette ligne serait avalé par `LigneBalayable.handlePointerUp`
			// (`franchi || revele`) au lieu d'ouvrir la séance. Neutralisé dans le
			// même tick que le `focus()` (React 18 regroupe les deux appels du
			// même setter, seul le dernier compte).
			setIdLigneRevelee(null)
			return
		}

		// La ligne a disparu (séance supprimée entre-temps, §8-3 du plan) : la
		// sortie de l'en-tête reçoit le focus plutôt que de le laisser au <body>.
		// `focaliserSortieAccessible` est **exportée par `CoquilleEcran`** depuis
		// creneaux-it3 : elle vise le bouton que cette coquille rend, et son libellé
		// n'a donc jamais à être recopié ici. Cet écran en portait une copie locale
		// (neuf lignes) — deux copies de la même parade KR-039 divergeraient au
		// premier correctif.
		focaliserSortieAccessible(ecran.presentation)
	}, [auSommet, seances, ecran.presentation])

	function handleOuvrirSeance(idSeance: string): void {
		idLigneOuverteRef.current = idSeance
		onOuvrirSeance(idSeance)
	}

	function handleCreerSeance(): void {
		creationEnCoursRef.current = true
		onCreerSeance()
	}

	function handleSortir(): void {
		if (idRevele !== null) {
			// Geste retour intercepté (CA-LST-4) : referme la révélation au lieu de
			// naviguer. Un second déclenchement, une fois refermée, retrouve
			// `idRevele === null` et navigue normalement.
			setIdLigneRevelee(null)
			return
		}
		onSortir()
	}

	function handleDemanderSuppression(seance: Seance): void {
		setSeanceASupprimer(seance)
	}

	function handleFermerSuppression(): void {
		setSeanceASupprimer(null)
	}

	function handleSeanceSupprimee(): void {
		idSeanceSupprimeeRef.current = seanceASupprimer?.id ?? null
		setSeanceASupprimer(null)
		setIdLigneRevelee(null)
		// Navigation/rafraîchissement après résolution de la persistance
		// (`DialogueSuppressionSeance` n'appelle `onSupprimee` qu'une fois
		// `seanceService.supprimer` résolu) -- rejet ignoré, même patron que
		// `useRafraichirAuRetour` : une lecture ratée laisse la liste affichée
		// telle quelle plutôt que de casser l'écran.
		void rafraichir().catch(() => {})
	}

	if (chargement) {
		return (
			<CoquilleEcran ecran={ecran} onSortir={handleSortir}>
				{null}
			</CoquilleEcran>
		)
	}

	// Un seul élément JSX, une seule ref, partagé par les deux branches ci-dessous
	// plutôt que recopié (`BoutonCreerSeance`, doc au-dessus de sa définition).
	const boutonCreerSeance = (
		<BoutonCreerSeance boutonRef={boutonCreerRef} onDeclencher={handleCreerSeance} />
	)

	const corps =
		seances.length === 0 ? (
			<EtatVideProduction onCreerSeance={handleCreerSeance} />
		) : (
			<ul className={styles.liste} ref={listeRef}>
				{seances.map((resume) => (
					<li
						key={resume.seance.id}
						className={styles.element}
						data-id-seance={resume.seance.id}
					>
						<LigneBalayable
							revele={idRevele === resume.seance.id}
							onRevelerChange={(revele) =>
								setIdLigneRevelee(revele ? resume.seance.id : null)
							}
							libelleAction={LIBELLE_ACTION_SUPPRIMER}
							onDeclencherAction={() => handleDemanderSuppression(resume.seance)}
						>
							<LigneSeance resume={resume} onOuvrir={handleOuvrirSeance} />
						</LigneBalayable>
					</li>
				))}
			</ul>
		)

	return (
		<CoquilleEcran ecran={ecran} onSortir={handleSortir} finEnTete={boutonCreerSeance}>
			{corps}
			<DialogueSuppressionSeance
				idSeance={seanceASupprimer?.id ?? ''}
				reference={seanceASupprimer?.reference ?? ''}
				statut={seanceASupprimer?.statut ?? 'nouveau'}
				ouvert={seanceASupprimer !== null}
				seanceService={seanceService}
				onFermer={handleFermerSuppression}
				onSupprimee={handleSeanceSupprimee}
			/>
		</CoquilleEcran>
	)
}
