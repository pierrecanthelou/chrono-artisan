import { fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'

import { CoquilleEcran, LIBELLE_SORTIE } from '../components/CoquilleEcran'
import { creerRouter, type TableRoutes } from '../Router'

/**
 * Le contrat de navigation, sur des tables de routes **fictives**.
 *
 * Aucun écran réel n'est nommé ici : la table est injectée, donc la primitive se
 * prouve sans livrer douze destinations d'avance. `chronometre` ne livre qu'un seul
 * écran ; ce fichier montre que `push` et `modale` tiennent déjà.
 *
 * Écrit en `createElement` plutôt qu'en JSX parce que le lot nomme ce fichier `.ts` :
 * pas de JSX dans un `.ts`, et la liste de fichiers du lot ne s'étend pas.
 */

/** Deux identifiants fictifs. `beta` change de présentation d'une table à l'autre. */
function tableFictive(presentationBeta: 'racine' | 'push' | 'modale'): TableRoutes {
	return {
		alpha: { titre: 'Ecran Alpha', presentation: 'racine' },
		beta: { titre: 'Ecran Beta', presentation: presentationBeta },
	}
}

/** Glyphes relevés sur les en-têtes du design canonique. */
const GLYPHE = {
	burger: 'M4 7h16M4 12h16M4 17h16',
	retour: 'M15 18l-6-6 6-6',
	fermer: 'M6 6l12 12M18 6L6 18',
} as const

describe('Router — construction et table injectee', () => {
	it('demarre sur la racine demandee', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		expect(router.ecranCourant()).toEqual({
			id: 'alpha',
			titre: 'Ecran Alpha',
			presentation: 'racine',
		})
	})

	it('refuse une racine absente de la table plutot que de demarrer casse', () => {
		expect(() => creerRouter(tableFictive('push'), 'inexistant')).toThrow(
			/destination inconnue/,
		)
	})

	it('refuse de naviguer vers une destination inconnue — reference orpheline exposee', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		expect(() => router.pousser('omega')).toThrow(/destination inconnue/)
		expect(() => router.presenter('omega')).toThrow(/destination inconnue/)
		// Et l'écran courant n'a pas bougé : l'échec ne laisse pas un état bâtard.
		expect(router.ecranCourant().id).toBe('alpha')
	})
})

describe('Router — pousser et retour fonctionnent sur une table de routes fictive', () => {
	it('pousser empile, retour depile', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')

		router.pousser('beta')
		expect(router.ecranCourant().id).toBe('beta')
		expect(router.ecranCourant().presentation).toBe('push')

		router.retour()
		expect(router.ecranCourant().id).toBe('alpha')
	})

	it('retour sur l ecran de fond est sans effet — la racine n a pas de sortie', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		const auditeur = jest.fn()
		router.souscrire(auditeur)

		router.retour()

		expect(router.ecranCourant().id).toBe('alpha')
		expect(auditeur).not.toHaveBeenCalled()
	})

	it('deux poussees de destinations differentes se depilent une par une', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')
		// `alpha` n'est pas le sommet : la poussée a lieu, la pile monte à trois.
		router.pousser('alpha')
		router.retour()
		expect(router.ecranCourant().id).toBe('beta')
		router.retour()
		expect(router.ecranCourant().id).toBe('alpha')
	})

	/**
	 * Double-tap (KR-009 sur un chemin sans écriture). L'ancienne version de ce
	 * fichier empilait deux fois `beta` et attendait deux retours pour revenir : ce
	 * comportement-là est précisément ce que l'itération 1 de `production` a fermé —
	 * L’artisane entre une fois dans un écran, elle en sort d'un geste (CA-NAV-3).
	 */
	it('pousser deux fois la meme destination n empile qu une fois et ne notifie qu une fois', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		const auditeur = jest.fn()
		router.souscrire(auditeur)

		router.pousser('beta')
		router.pousser('beta')

		expect(router.ecranCourant().id).toBe('beta')
		expect(auditeur).toHaveBeenCalledTimes(1)

		// Un seul retour suffit à revenir sur l'écran de fond : la pile fait deux, pas
		// trois. C'est l'assertion qui rougit si la garde disparaît.
		router.retour()
		expect(router.ecranCourant().id).toBe('alpha')
	})

	it('pousser une destination inconnue leve toujours, y compris depuis un ecran empile', () => {
		// La validation passe AVANT la garde de sommet : une destination absente de
		// la table n'est jamais absorbée en silence, quel que soit l'état de la pile.
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')
		const auditeur = jest.fn()
		router.souscrire(auditeur)

		expect(() => router.pousser('omega')).toThrow(/destination inconnue/)

		// L'échec ne laisse pas d'état bâtard : ni pile modifiée, ni auditeur réveillé.
		expect(router.ecranCourant().id).toBe('beta')
		expect(auditeur).not.toHaveBeenCalled()
		router.retour()
		expect(router.ecranCourant().id).toBe('alpha')
	})

	it('presenter remplace la pile — aucun retour vers l ecran precedent', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')

		router.presenter('alpha')
		expect(router.ecranCourant().id).toBe('alpha')

		router.retour()
		expect(router.ecranCourant().id).toBe('alpha')
	})

	it('souscrire notifie chaque changement et rend la desinscription', () => {
		const router = creerRouter(tableFictive('modale'), 'alpha')
		const auditeur = jest.fn()
		const desinscrire = router.souscrire(auditeur)

		router.pousser('beta')
		router.retour()
		expect(auditeur).toHaveBeenCalledTimes(2)

		desinscrire()
		router.pousser('beta')
		expect(auditeur).toHaveBeenCalledTimes(2)
	})
})

/**
 * `pile()` — production-it2.plan.md §4/§7. Deux propriétés, et rien d'autre :
 * l'ORDRE (sommet en dernier) et l'IDENTITÉ de la référence rendue.
 *
 * L'identité n'est pas un détail d'implémentation : `App` consomme cette pile
 * directement dans un `useSyncExternalStore`, qui reboucle à l'infini dès qu'un
 * instantané change de référence sans que rien n'ait changé (KR-018). Ces tests
 * sont donc le seul endroit du dépôt où ce piège se voit avant qu'il ne fige le
 * navigateur.
 */
describe('Router — pile', () => {
	it('retourne la pile complete, sommet en dernier', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		expect(router.pile()).toEqual(['alpha'])

		router.pousser('beta')
		expect(router.pile()).toEqual(['alpha', 'beta'])

		// Le dernier élément EST l'écran courant : l'ordre ne s'inverse pas au
		// passage du contrat, et les deux lectures ne peuvent pas se désaccorder.
		const empilee = router.pile()
		expect(empilee[empilee.length - 1]).toBe(router.ecranCourant().id)
		expect(empilee[0]).toBe('alpha')

		router.retour()
		expect(router.pile()).toEqual(['alpha'])
	})

	it('rend la meme reference entre deux appels tant que rien ne change', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		expect(router.pile()).toBe(router.pile())

		router.pousser('beta')
		const apresPoussee = router.pile()
		expect(router.pile()).toBe(apresPoussee)

		// Poussée no-op (même sommet, KR-009) : aucun auditeur n'est notifié, donc
		// aucune référence neuve non plus — sinon un consommateur verrait un
		// changement là où le routeur affirme n'en avoir fait aucun.
		router.pousser('beta')
		expect(router.pile()).toBe(apresPoussee)

		router.retour()
		const surRacine = router.pile()
		// Retour sur l'écran de fond : sans effet, donc référence inchangée elle aussi.
		router.retour()
		expect(router.pile()).toBe(surRacine)

		// presenter no-op (pile déjà exactement [id]) : même garde de principe que
		// pousser ci-dessus — revue tech-lead PR production-it2, le doc de pile()
		// promettait déjà ce no-op, presenter() ne le tenait pas encore.
		router.presenter('alpha')
		const surAlphaPresente = router.pile()
		router.presenter('alpha')
		expect(router.pile()).toBe(surAlphaPresente)
	})

	it('rend une nouvelle reference apres pousser', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		const avant = router.pile()

		router.pousser('beta')

		expect(router.pile()).not.toBe(avant)
		// L'instantané déjà remis n'a pas été muté sous les pieds de son appelant :
		// une mutation en place laisserait `useSyncExternalStore` croire que rien
		// n'a bougé, et l'écran poussé ne serait jamais rendu.
		expect(avant).toEqual(['alpha'])
	})

	it('rend une nouvelle reference apres retour', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')
		const avant = router.pile()

		router.retour()

		expect(router.pile()).not.toBe(avant)
		expect(router.pile()).toEqual(['alpha'])
		expect(avant).toEqual(['alpha', 'beta'])
	})

	it('rend une nouvelle reference apres presenter', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')
		const avant = router.pile()

		router.presenter('alpha')

		expect(router.pile()).not.toBe(avant)
		// `presenter` REMPLACE la pile : une seule entrée, la nouvelle racine.
		expect(router.pile()).toEqual(['alpha'])
		expect(avant).toEqual(['alpha', 'beta'])
	})
})

describe('CoquilleEcran — les 3 presentations derivent la bonne affordance', () => {
	function afficher(
		presentationBeta: 'racine' | 'push' | 'modale',
		destination: 'alpha' | 'beta',
	) {
		const router = creerRouter(tableFictive(presentationBeta), 'alpha')
		if (destination === 'beta') {
			router.pousser('beta')
		}
		render(createElement(CoquilleEcran, { ecran: router.ecranCourant(), children: null }))
	}

	it('racine — burger, aucune sortie, titre non affiche mais nom de region', () => {
		afficher('push', 'alpha')

		const bouton = screen.getByRole('button', { name: LIBELLE_SORTIE.racine })
		expect(bouton.querySelector('path')?.getAttribute('d')).toBe(GLYPHE.burger)
		// Un écran, une sortie, pas deux.
		expect(screen.getAllByRole('button')).toHaveLength(1)
		expect(screen.queryByRole('heading')).toBeNull()
		expect(screen.getByRole('region', { name: 'Ecran Alpha' })).toBeInTheDocument()
	})

	it('push — fleche de retour et titre affiche', () => {
		afficher('push', 'beta')

		const bouton = screen.getByRole('button', { name: LIBELLE_SORTIE.push })
		expect(bouton.querySelector('path')?.getAttribute('d')).toBe(GLYPHE.retour)
		expect(screen.getAllByRole('button')).toHaveLength(1)
		expect(screen.getByRole('heading', { name: 'Ecran Beta' })).toBeInTheDocument()
	})

	it('modale — croix de fermeture et titre affiche', () => {
		afficher('modale', 'beta')

		const bouton = screen.getByRole('button', { name: LIBELLE_SORTIE.modale })
		expect(bouton.querySelector('path')?.getAttribute('d')).toBe(GLYPHE.fermer)
		expect(screen.getAllByRole('button')).toHaveLength(1)
		expect(screen.getByRole('heading', { name: 'Ecran Beta' })).toBeInTheDocument()
	})

	it('les trois libelles de sortie sont distincts — aucune affordance ambigue', () => {
		const libelles = [LIBELLE_SORTIE.racine, LIBELLE_SORTIE.push, LIBELLE_SORTIE.modale]
		expect(new Set(libelles).size).toBe(3)
	})

	it('la sortie est inerte, jamais disabled — elle reste annoncable et focusable', () => {
		afficher('push', 'beta')

		const bouton = screen.getByRole('button', { name: LIBELLE_SORTIE.push })
		expect(bouton).toHaveAttribute('aria-disabled', 'true')
		expect(bouton).not.toBeDisabled()
		bouton.focus()
		expect(bouton).toHaveFocus()
	})

	it('activer la sortie ne navigue pas encore — inerte, pas omise', () => {
		// Contrat de design de l'itération 1 : l'affordance est rendue pour la
		// cohérence visuelle, sans destination réelle. Le jour où elle en reçoit une,
		// ce test doit être réécrit — c'est exactement ce qu'on veut qu'il signale.
		const router = creerRouter(tableFictive('push'), 'alpha')
		router.pousser('beta')
		const auditeur = jest.fn()
		router.souscrire(auditeur)
		render(createElement(CoquilleEcran, { ecran: router.ecranCourant(), children: null }))

		fireEvent.click(screen.getByRole('button', { name: LIBELLE_SORTIE.push }))

		expect(router.ecranCourant().id).toBe('beta')
		expect(auditeur).not.toHaveBeenCalled()
	})

	it('le contenu passe en enfants est rendu dans la coquille', () => {
		const router = creerRouter(tableFictive('push'), 'alpha')
		render(
			createElement(CoquilleEcran, {
				ecran: router.ecranCourant(),
				children: createElement('p', null, 'contenu de test'),
			}),
		)
		expect(screen.getByText('contenu de test')).toBeInTheDocument()
	})
})
