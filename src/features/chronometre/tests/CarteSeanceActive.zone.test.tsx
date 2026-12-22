import fs from 'node:fs'
import path from 'node:path'

import fsPromises from 'node:fs'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { creerEventBus } from '../../../brain/EventBus'
import type { EcranCourant } from '../../../brain/Router'
import { creerModeleServiceFactice } from '../../../brain/tests/modeleServiceFactice'
import { creerPersistanceFactice } from '../../../brain/tests/persistanceFactice'
import { creerSeanceService } from '../../../brain/SeanceService'
import { type Horloge } from '../../../brain/utils/temps'
import { EcranAccueil } from '../components/EcranAccueil'

/**
 * Tests nommés de la zone d'action divisée — itération 12
 * (.claude/raffinage/chronometre-it12.plan.md §6/§7, CA-CHR-2 amendé).
 *
 * `chronometre` n'expose aucun geste pour créer une SECONDE séance non
 * terminée pendant qu'une première est active (la production le fait, hors de
 * cette feature) : l'historique de ce fichier est semé par de VRAIS appels de
 * service (jamais d'objets bruts posés dans la persistance), même patron que
 * « selectionner un raccourci » d'`EcranAccueil.test.tsx`. La sélection des 1 à
 * 3 occupants (filtre, ordre, présence garantie de `courante`) vit dans
 * `useSeanceCourante` (`assemblerNonTerminees`) — ces tests l'exercent au
 * niveau composant, à travers `EcranAccueil`, exactement le chemin de
 * production : `CarteSeanceActive` seule ne fait que rendre `nonTerminees` tel
 * quel, elle ne sélectionne rien.
 *
 * Itération 13 (.claude/raffinage/chronometre-it13.plan.md §7, demande
 * utilisatrice 2026-08-23) : la densité compacte regagne le mot d'état et la
 * pilule d'action — « le même dessin » (point 16 (a)) à deux comme à trois
 * occupants, un seul gabarit (`densite` binaire, § 8 désaccord 1).
 *
 * Itération 14 (demande utilisatrice 2026-08-24, point 18) : la séance qui
 * TOURNE est toujours en tête de la zone. Renverse le désaccord #4 du plan
 * it12, qui refusait la promotion faute de source — la source est désormais la
 * décision de l'utilisatrice, écrite au document de critères avant d'être
 * codée. Le test « au-dela de trois » ci-dessous affirmait l'inverse : il
 * affirme maintenant la règle neuve, sur le même scénario.
 */

const ECRAN_ACCUEIL: EcranCourant = { id: 'accueil', titre: 'Accueil', presentation: 'racine' }

const T0 = 1_785_000_000_000
const DIX_MINUTES_MS = 10 * 60 * 1000

function creerHorlogePilotee(instantInitial: number): {
	maintenant: Horloge
	avancerDe(ms: number): void
} {
	let instant = instantInitial
	return {
		maintenant: () => instant,
		avancerDe: (ms: number) => {
			instant += ms
		},
	}
}

function monter() {
	const persistance = creerPersistanceFactice()
	const bus = creerEventBus()
	const horloge = creerHorlogePilotee(T0)
	const service = creerSeanceService({ persistance, bus, maintenant: horloge.maintenant })
	const modeleService = creerModeleServiceFactice()
	return { service, horloge, modeleService }
}

function rendreAccueil(
	service: ReturnType<typeof monter>['service'],
	modeleService: ReturnType<typeof monter>['modeleService'],
) {
	return render(
		<EcranAccueil
			ecran={ECRAN_ACCUEIL}
			auSommet
			seanceService={service}
			modeleService={modeleService}
			onTerminerSeance={() => {}}
			onOuvrirTempsAutre={() => {}}
			onOuvrirMenu={() => {}}
		/>,
	)
}

describe('CarteSeanceActive — zone d action divisee', () => {
	it('trois seances non terminees occupent la zone en densite compacte', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(vache.id)

		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(mouton.id)

		// Laissée en cours : seule occupante `demarre`, donc seule à porter « en
		// cours » dans son nom accessible.
		await service.creerEtDemarrer('cochon')

		rendreAccueil(service, modeleService)

		const carteCochon = await screen.findByRole('button', {
			name: 'Pause · cochon, en cours, 1 sur 3',
		})
		const carteMouton = await screen.findByRole('button', {
			name: 'Reprendre mouton, en pause, 2 sur 3',
		})
		const carteVache = await screen.findByRole('button', {
			name: 'Reprendre vache, en pause, 3 sur 3',
		})

		expect(carteCochon).toHaveClass('carteCompacte')
		expect(carteMouton).toHaveClass('carteCompacte')
		expect(carteVache).toHaveClass('carteCompacte')

		// Ordre DOM = ordre de `listerSeances()` filtré (antichronologique) :
		// cochon (le plus récent) précède mouton, qui précède vache.
		expect(carteCochon.compareDocumentPosition(carteMouton)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)
		expect(carteMouton.compareDocumentPosition(carteVache)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)

		// Un seul « en cours » dans toute la zone.
		expect(screen.getAllByRole('button', { name: /, en cours/ })).toHaveLength(1)
	})

	it('au-dela de trois, seules les trois premieres figurent — celle qui tourne en tete', async () => {
		const { service, horloge, modeleService } = monter()

		async function creerEtPauser(reference: string) {
			const seance = await service.creerEtDemarrer(reference)
			horloge.avancerDe(DIX_MINUTES_MS)
			await service.pauser(seance.id)
			return seance
		}

		const a = await creerEtPauser('a')
		const b = await creerEtPauser('b')
		const c = await creerEtPauser('c')
		await creerEtPauser('d')
		// La dernière créée reste `demarre` (courante initiale) — antichronologique :
		// ordre naturel e, d, c, b, a.
		await service.creerEtDemarrer('e')

		// Reprendre b la fait devenir courante sans changer son rang CHRONOLOGIQUE
		// (son `dernierJour` ne bouge pas, seul `creeeLe` compte au sein d'un même
		// jour) : elle reste 4e de l'ordre naturel [e, d, c, b, a].
		await service.reprendre(b.id)

		rendreAccueil(service, modeleService)

		// it14 (point 18) : `b` TOURNE, elle passe donc en tête — c'est le seul
		// effet de la promotion, la SÉLECTION est inchangée (elle était déjà
		// forcée dans les trois, à la place de `c` évincée). Les deux autres
		// gardent leur ordre relatif d'origine : e avant d.
		expect(
			await screen.findByRole('button', { name: 'Pause · b, en cours, 1 sur 3' }),
		).toBeInTheDocument()
		const carteE = await screen.findByRole('button', {
			name: 'Reprendre e, en pause, 2 sur 3',
		})
		const carteD = await screen.findByRole('button', {
			name: 'Reprendre d, en pause, 3 sur 3',
		})
		expect(carteE.compareDocumentPosition(carteD)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

		// c et a n'apparaissent nulle part sur cet écran.
		expect(screen.queryByText('c')).not.toBeInTheDocument()
		expect(screen.queryByText('a')).not.toBeInTheDocument()

		// Sentinelle : les identifiants existent bien tous les cinq côté service —
		// la restriction est un fait du RENDU, jamais de la persistance.
		expect([a, c].every((seance) => seance.id.length > 0)).toBe(true)
	})

	/**
	 * T11 — it14, point 18 (« la carte active en cours toujours la première »).
	 * Le scénario le plus révélateur : la séance qui tourne est la PLUS ANCIENNE
	 * des trois, donc la dernière de l'ordre antichronologique. Sans promotion
	 * elle serait 3 sur 3 ; avec, elle est 1 sur 3, et les deux autres gardent
	 * leur ordre relatif — la promotion déplace UNE carte, elle ne retrie pas.
	 */
	it('la seance qui tourne passe en tete, les autres gardent leur ordre', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.creerEtDemarrer('cochon')
		horloge.avancerDe(DIX_MINUTES_MS)
		// La plus ANCIENNE des trois redevient celle qui tourne : dernière de
		// l ordre naturel [cochon, mouton, vache], première à l écran.
		await service.reprendre(vache.id)

		rendreAccueil(service, modeleService)

		const carteVache = await screen.findByRole('button', {
			name: 'Pause · vache, en cours, 1 sur 3',
		})
		const carteCochon = await screen.findByRole('button', {
			name: 'Reprendre cochon, en pause, 2 sur 3',
		})
		const carteMouton = await screen.findByRole('button', {
			name: 'Reprendre mouton, en pause, 3 sur 3',
		})
		expect(carteVache.compareDocumentPosition(carteCochon)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)
		expect(carteCochon.compareDocumentPosition(carteMouton)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)

		// Une seule « en cours » : la promotion ne fabrique aucun second chrono.
		expect(screen.getAllByRole('button', { name: /, en cours/ })).toHaveLength(1)
	})

	/**
	 * T12 — it14, point 18. Aucune séance ne tourne (toutes en pause pendant
	 * qu'« Autre » est arrêté aussi) : il n'y a rien à promouvoir, l'ordre
	 * antichronologique reste intact. Sans ce test, une promotion qui se
	 * tromperait de critère (`courante` au lieu du statut affiché) resterait
	 * verte partout ailleurs.
	 */
	it('sans seance qui tourne, l ordre antichronologique est intact', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		// `courante` reste mouton, mais elle est en PAUSE : rien ne tourne.
		await service.pauser(mouton.id)

		rendreAccueil(service, modeleService)

		const carteMouton = await screen.findByRole('button', {
			name: 'Reprendre mouton, en pause, 1 sur 2',
		})
		const carteVache = await screen.findByRole('button', {
			name: 'Reprendre vache, en pause, 2 sur 2',
		})
		expect(carteMouton.compareDocumentPosition(carteVache)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)
		expect(screen.queryByRole('button', { name: /, en cours/ })).not.toBeInTheDocument()
		expect(vache.id).not.toBe(mouton.id)
	})

	it('une seule seance garde le gabarit plein', async () => {
		const { service, modeleService } = monter()
		await service.creerEtDemarrer('vache')

		rendreAccueil(service, modeleService)

		const carte = await screen.findByRole('button', { name: 'Pause · vache, en cours' })
		expect(carte).toHaveClass('carte')
		expect(carte).not.toHaveClass('carteCompacte')
		expect(screen.getByText('Pause')).toBeInTheDocument()
	})

	it('Autre en cours conserve le rendu it11, aucune division', async () => {
		const { service, horloge, modeleService } = monter()

		await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		// mouton absorbe vache (pause) et devient courante, en cours.
		await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		// Autre absorbe mouton (pause) : deux séances non terminées existent
		// (vache, mouton), toutes deux en pause, pendant qu'Autre tourne.
		await service.demarrerAutre()

		rendreAccueil(service, modeleService)

		// Un seul aplat « Autre » au 1er emplacement.
		const boutonArreterAutre = await screen.findByRole('button', {
			name: /Arrêter « Autre »/,
		})
		expect(boutonArreterAutre).toHaveClass('aplat', 'aplatGoldActive')

		// Un seul sous-aplat compact au 3e emplacement (courante, mouton) — jamais
		// deux, jamais la zone divisée : le rendu it10/it11 est strictement
		// conservé, aucune division ne s'applique pendant qu'Autre tourne.
		const carteEnAttente = await screen.findByRole('button', {
			name: 'Reprendre mouton, arrête « Autre »',
		})
		expect(carteEnAttente).toHaveClass('carteAttenteAutre')

		// vache, pourtant `pause` et non terminée, n'apparaît nulle part : la
		// sélection à 1-3 occupants ne s'applique jamais tant qu'Autre tourne.
		expect(screen.queryByText('vache')).not.toBeInTheDocument()
		expect(
			screen.getAllByRole('button').filter((b) => b.textContent === 'mouton'),
		).toHaveLength(1)
	})

	// T5 — .claude/raffinage/chronometre-it13.plan.md §7, critères #1/#2 : le
	// même gabarit s'applique à deux ET trois occupants — mot d'état et pilule
	// présents sur chacun, sans changement de structure entre les deux comptes.
	it('deux puis trois occupants portent le meme gabarit', async () => {
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(vache.id)
		await service.creerEtDemarrer('mouton')

		const { unmount } = rendreAccueil(service, modeleService)

		const carteMouton2 = await screen.findByRole('button', {
			name: 'Pause · mouton, en cours, 1 sur 2',
		})
		const carteVache2 = await screen.findByRole('button', {
			name: 'Reprendre vache, en pause, 2 sur 2',
		})
		for (const carte of [carteMouton2, carteVache2]) {
			expect(carte.querySelector('.ligneEtat')).not.toBeNull()
			expect(carte.querySelector('.pilule')).not.toBeNull()
		}
		unmount()

		const { service: service3, horloge: horloge3, modeleService: modeleService3 } = monter()
		const vache3 = await service3.creerEtDemarrer('vache')
		horloge3.avancerDe(DIX_MINUTES_MS)
		await service3.pauser(vache3.id)
		const mouton3 = await service3.creerEtDemarrer('mouton')
		horloge3.avancerDe(DIX_MINUTES_MS)
		await service3.pauser(mouton3.id)
		await service3.creerEtDemarrer('cochon')

		rendreAccueil(service3, modeleService3)

		const carteCochon3 = await screen.findByRole('button', {
			name: 'Pause · cochon, en cours, 1 sur 3',
		})
		const carteMouton3 = await screen.findByRole('button', {
			name: 'Reprendre mouton, en pause, 2 sur 3',
		})
		const carteVache3 = await screen.findByRole('button', {
			name: 'Reprendre vache, en pause, 3 sur 3',
		})
		for (const carte of [carteCochon3, carteMouton3, carteVache3]) {
			expect(carte.querySelector('.ligneEtat')).not.toBeNull()
			expect(carte.querySelector('.pilule')).not.toBeNull()
		}
	})

	/**
	 * T13 — it14, demande utilisatrice 2026-08-24 (« un fondu enchaîné pour bien
	 * voir le switch entre les cartes actives qui passent en position 1 »).
	 *
	 * Ce que jsdom PEUT prouver : que la classe d'animation ALTERNE au bon
	 * moment. Elle est le seul mécanisme de relance — reposer la même classe ne
	 * redémarrerait aucune animation, et c'est exactement le mode de panne
	 * silencieux (l'animation ne joue qu'une fois, plus jamais ensuite). jsdom ne
	 * joue aucune animation : le rendu reste une porte humaine (KR-060).
	 */
	it('la classe de fondu alterne a chaque changement de tete de zone', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		const mouton = await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)

		const { container } = rendreAccueil(service, modeleService)

		function zone(): HTMLElement {
			const trouvee = container.querySelector('.zoneOccupants')
			if (!(trouvee instanceof HTMLElement)) {
				throw new Error('zone introuvable')
			}
			return trouvee
		}

		// Premier rendu : aucun fondu — rien n'a encore changé de place, et une
		// animation au montage se jouerait à chaque retour sur l'écran.
		await screen.findByRole('button', { name: /Pause · mouton, en cours/ })
		expect(zone()).not.toHaveClass('fonduA')
		expect(zone()).not.toHaveClass('fonduB')

		// Reprendre vache : elle passe en tête, la tête change → premier fondu.
		await utilisateur.click(screen.getByRole('button', { name: /Reprendre vache, en pause/ }))
		await screen.findByRole('button', { name: /Pause · vache, en cours, 1 sur 2/ })
		expect(zone()).toHaveClass('fonduA')

		// Reprendre mouton : la tête change de nouveau → l'AUTRE classe. C'est
		// l'alternance qui relance l'animation ; reposer `fonduA` ne rejouerait
		// rien du tout.
		await utilisateur.click(screen.getByRole('button', { name: /Reprendre mouton, en pause/ }))
		await screen.findByRole('button', { name: /Pause · mouton, en cours, 1 sur 2/ })
		expect(zone()).toHaveClass('fonduB')
		expect(zone()).not.toHaveClass('fonduA')

		// Troisième bascule : retour à la première classe.
		await utilisateur.click(screen.getByRole('button', { name: /Reprendre vache, en pause/ }))
		await screen.findByRole('button', { name: /Pause · vache, en cours, 1 sur 2/ })
		expect(zone()).toHaveClass('fonduA')

		expect(vache.id).not.toBe(mouton.id)
	})

	/**
	 * T14 — it14. Le fondu annonce un changement de TÊTE, pas n'importe quel
	 * re-rendu. Ici la séance qui tourne est AUSSI la plus récente : la mettre en
	 * pause ne déplace rien (elle reste première par l'ordre antichronologique),
	 * et la zone ne doit pas clignoter pour un changement d'état qui ne bouge
	 * aucune carte.
	 */
	it('une pause qui ne deplace aucune carte ne relance aucun fondu', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		// mouton absorbe vache : la plus RÉCENTE est celle qui tourne, elle est
		// donc en tête des deux façons — par l'ordre naturel et par la promotion.
		await service.creerEtDemarrer('mouton')

		const { container } = rendreAccueil(service, modeleService)

		function classesFondu(): string[] {
			const trouvee = container.querySelector('.zoneOccupants')
			if (!(trouvee instanceof HTMLElement)) {
				throw new Error('zone introuvable')
			}
			return ['fonduA', 'fonduB'].filter((classe) => trouvee.classList.contains(classe))
		}

		await screen.findByRole('button', { name: /Pause · mouton, en cours, 1 sur 2/ })
		expect(classesFondu()).toEqual([])

		await utilisateur.click(
			screen.getByRole('button', { name: /Pause · mouton, en cours, 1 sur 2/ }),
		)
		await screen.findByRole('button', { name: /Reprendre mouton, en pause, 1 sur 2/ })
		expect(classesFondu()).toEqual([])
	})

	/**
	 * T15 — it14, conséquence assumée du point 18, épinglée pour qu'elle ne
	 * surprenne personne deux fois : mettre en pause la carte que la PROMOTION
	 * tenait en tête la fait redescendre à son rang chronologique — elle n'est
	 * plus « en cours », donc plus promue. C'est un mouvement de carte, et c'est
	 * précisément ce que le fondu est là pour annoncer.
	 */
	it('pauser la carte promue la fait redescendre, et le fondu l annonce', async () => {
		const utilisateur = userEvent.setup()
		const { service, horloge, modeleService } = monter()

		const vache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.creerEtDemarrer('mouton')
		horloge.avancerDe(DIX_MINUTES_MS)
		// La plus ANCIENNE redevient celle qui tourne : promue en tête, alors que
		// l'ordre antichronologique la mettrait seconde.
		await service.reprendre(vache.id)

		const { container } = rendreAccueil(service, modeleService)

		function classesFondu(): string[] {
			const trouvee = container.querySelector('.zoneOccupants')
			if (!(trouvee instanceof HTMLElement)) {
				throw new Error('zone introuvable')
			}
			return ['fonduA', 'fonduB'].filter((classe) => trouvee.classList.contains(classe))
		}

		await screen.findByRole('button', { name: /Pause · vache, en cours, 1 sur 2/ })
		expect(classesFondu()).toEqual([])

		await utilisateur.click(
			screen.getByRole('button', { name: /Pause · vache, en cours, 1 sur 2/ }),
		)

		// Plus rien ne tourne : l'ordre antichronologique reprend la main, mouton
		// (la plus récente) passe en tête et vache redescend.
		await screen.findByRole('button', { name: /Reprendre mouton, en pause, 1 sur 2/ })
		expect(
			screen.getByRole('button', { name: /Reprendre vache, en pause, 2 sur 2/ }),
		).toBeInTheDocument()
		expect(classesFondu()).toEqual(['fonduA'])
	})

	it('deux seances homonymes restent distinguables au nom accessible', async () => {
		const { service, horloge, modeleService } = monter()

		const premiereVache = await service.creerEtDemarrer('vache')
		horloge.avancerDe(DIX_MINUTES_MS)
		await service.pauser(premiereVache.id)

		// Même référence, seconde séance distincte : `key={idSeance}` ne règle que
		// React, jamais l'audio — le suffixe de rang est la seule distinction.
		await service.creerEtDemarrer('vache')

		rendreAccueil(service, modeleService)

		expect(
			await screen.findByRole('button', { name: 'Pause · vache, en cours, 1 sur 2' }),
		).toBeInTheDocument()
		expect(
			await screen.findByRole('button', { name: 'Reprendre vache, en pause, 2 sur 2' }),
		).toBeInTheDocument()
	})
})

/**
 * Critère #5 du plan it12 — moitié ARITHMÉTIQUE de la QA de CA-CHR-2 (l'autre
 * moitié, le rendu, reste une porte humaine — jsdom ne mesure aucune hauteur,
 * KR-060). `tokens.garde.test.ts` (src/styles/tokens/) n'est PAS dans la liste
 * de fichiers du lot 1 : cette suite lit les mêmes tokens directement dans
 * `dimensions.css`, sans y toucher, plutôt que d'étendre un fichier hors lot.
 */
/**
 * T15 — it14. jsdom ne joue aucune animation : ce que ce fichier peut encore
 * prouver du fondu est STATIQUE, et c'est le point qu'un futur « nettoyage »
 * casserait sans rien faire rougir — deux blocs `@keyframes` identiques ont
 * l'air d'une duplication à supprimer. Ils ne le sont pas : c'est le
 * changement de NOM d'animation qui la relance, et fusionner les deux noms
 * ferait taire le fondu pour toujours, en silence.
 */
describe('CA-CHR-2 — fondu enchaine de la zone (statique)', () => {
	const css = fsPromises.readFileSync(
		path.resolve(__dirname, '..', 'components', 'EcranAccueil.module.css'),
		'utf8',
	)

	it('les deux classes de fondu portent DEUX noms d animation distincts', () => {
		const blocA = /^\.fonduA\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		const blocB = /^\.fonduB\s*\{[^}]*\}/m.exec(css)?.[0] ?? ''
		expect(blocA).toMatch(/animation:\s*fonduZoneA var\(--duration-fondu\)/)
		expect(blocB).toMatch(/animation:\s*fonduZoneB var\(--duration-fondu\)/)
		expect(css).toMatch(/@keyframes fonduZoneA\s*\{/)
		expect(css).toMatch(/@keyframes fonduZoneB\s*\{/)
	})

	it('le fondu passe par un creux, jamais par une simple apparition', () => {
		for (const nom of ['fonduZoneA', 'fonduZoneB']) {
			const bloc = new RegExp(`@keyframes ${nom}\\s*\\{[\\s\\S]*?\\n\\}`).exec(css)?.[0] ?? ''
			// Départ ET arrivée à pleine opacité : le DOM porte déjà le nouvel
			// ordre quand l'animation s'ouvre.
			expect(bloc).toMatch(/0%\s*\{\s*opacity:\s*1;/)
			expect(bloc).toMatch(/100%\s*\{\s*opacity:\s*1;/)
			expect(bloc).toMatch(/45%\s*\{\s*opacity:\s*0\.08;/)
		}
	})

	it('prefers-reduced-motion neutralise le fondu', () => {
		const bloc =
			/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? ''
		expect(bloc).toMatch(/\.fonduA/)
		expect(bloc).toMatch(/\.fonduB/)
		expect(bloc).toMatch(/animation:\s*none;/)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(/animation:\s*fonduZoneA/.test('.fonduA { animation: fonduZoneB 1s; }')).toBe(false)
		expect(/45%\s*\{\s*opacity:\s*0\.08;/.test('@keyframes x { 45% { opacity: 1; } }')).toBe(
			false,
		)
	})
})

describe('CA-CHR-2 — plancher tactile de la zone divisee (tokens)', () => {
	const css = fs.readFileSync(
		path.resolve(__dirname, '..', '..', '..', 'styles', 'tokens', 'dimensions.css'),
		'utf8',
	)

	function lireToken(nom: string): number {
		const match = new RegExp(`${nom}:\\s*(\\d+)px`).exec(css)
		if (match?.[1] === undefined) {
			throw new Error(`token ${nom} introuvable dans dimensions.css`)
		}
		return Number(match[1])
	}

	it('(196 - (n-1) x 10) / n reste >= 44 pour n dans {1, 2, 3}', () => {
		const heroMin = lireToken('--size-hero-min')
		const gap = lireToken('--gap-10')
		const toucheMin = lireToken('--size-touch-min')

		expect(heroMin).toBe(196)
		expect(gap).toBe(10)
		expect(toucheMin).toBe(44)

		for (const n of [1, 2, 3]) {
			const hauteurParOccupant = (heroMin - (n - 1) * gap) / n
			expect(hauteurParOccupant).toBeGreaterThanOrEqual(toucheMin)
		}
	})
})
