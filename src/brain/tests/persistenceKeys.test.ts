import {
	cleAmorcageCatalogue,
	cleAutre,
	cleChronoIntervalleActif,
	cleCreneau,
	cleJournee,
	cleModele,
	cleSeance,
	cleSeanceCourante,
	cleSmicReference,
	decomposerCleCreneau,
	idSeanceDeLaCleJournee,
	PREFIXE_AUTRE,
	PREFIXE_CRENEAU,
	PREFIXE_JOURNEE,
	PREFIXE_MODELE,
	PREFIXE_SEANCE,
} from '../persistenceKeys'
import { cleJour } from '../utils/temps'
import { creerPersistanceFactice } from './persistanceFactice'

describe('persistenceKeys — cleChronoIntervalleActif est une cle constante', () => {
	it('rend toujours la meme chaine, sans parametre ni variante', () => {
		expect(cleChronoIntervalleActif()).toBe('chrono/intervalle-actif')
		expect(cleChronoIntervalleActif()).toBe(cleChronoIntervalleActif())
	})

	it('la fonction ne prend aucun argument — l exclusivite est structurelle', () => {
		// KR-001 / précurseur de CA-CHR-6 : la clé n'est pas paramétrée par la cible.
		// Il n'existe donc aucune façon d'écrire deux intervalles actifs — « deux
		// compteurs qui tournent » n'est pas un état que le schéma sait décrire.
		expect(cleChronoIntervalleActif).toHaveLength(0)
	})

	it('la cle d intervalle ne collisionne pas avec l espace des seances', () => {
		expect(cleChronoIntervalleActif().startsWith(PREFIXE_SEANCE)).toBe(false)
	})
})

describe('persistenceKeys — cleSeance', () => {
	it('prefixe l identifiant, et deux identifiants donnent deux cles', () => {
		expect(cleSeance('abc')).toBe('seance/abc')
		expect(cleSeance('abc')).not.toBe(cleSeance('abd'))
		expect(cleSeance('abc').startsWith(PREFIXE_SEANCE)).toBe(true)
	})

	it('refuse un identifiant vide ou blanc plutot que de produire le prefixe nu', () => {
		// `seance/` serait le préfixe d'énumération lui-même : la séance se
		// confondrait avec la requête de plage qui l'énumère. Référence orpheline
		// exposée, jamais absorbée.
		for (const entree of ['', '   ', '\t']) {
			expect(() => cleSeance(entree)).toThrow(/sans identifiant de séance/)
		}
	})
})

describe('persistenceKeys — cleModele / PREFIXE_MODELE (catalogue it1)', () => {
	it('prefixe l identifiant, et deux identifiants donnent deux cles', () => {
		expect(cleModele('abc')).toBe('modele/abc')
		expect(cleModele('abc')).not.toBe(cleModele('abd'))
		expect(cleModele('abc').startsWith(PREFIXE_MODELE)).toBe(true)
	})

	it('refuse un identifiant vide ou blanc plutot que de produire le prefixe nu', () => {
		// `modele/` serait le préfixe d'énumération lui-même : le modèle écraserait
		// la requête de plage qui devait l'énumérer, et le catalogue entier
		// deviendrait indistinguable d'une de ses lignes.
		for (const entree of ['', '   ', '\t']) {
			expect(() => cleModele(entree)).toThrow(/sans identifiant de modèle/)
		}
	})

	it('vit dans un espace strictement separe des seances, des journees et du chronometre', () => {
		// `keys(PREFIXE_MODELE)` énumère TOUT le catalogue, et c'est cette requête
		// qui porte le dédoublonnage par nom (CA-CAT-3) : une clé étrangère qui y
		// entrerait serait lue comme un modèle.
		const cleDeModele = cleModele('abc')
		expect(cleDeModele.startsWith(PREFIXE_SEANCE)).toBe(false)
		expect(cleDeModele.startsWith(PREFIXE_JOURNEE)).toBe(false)
		expect(cleDeModele.startsWith(PREFIXE_AUTRE)).toBe(false)
		expect(cleDeModele).not.toBe(cleChronoIntervalleActif())
		expect(cleDeModele).not.toBe(cleSeanceCourante())
		// Et réciproquement : aucun préfixe du produit n'est le préfixe de l'autre,
		// donc une requête de plage sur l'un ne peut structurellement pas ramener
		// une clé de l'autre.
		expect(cleSeance('abc').startsWith(PREFIXE_MODELE)).toBe(false)
		for (const prefixe of [PREFIXE_SEANCE, PREFIXE_JOURNEE, PREFIXE_AUTRE]) {
			expect(PREFIXE_MODELE.startsWith(prefixe)).toBe(false)
			expect(prefixe.startsWith(PREFIXE_MODELE)).toBe(false)
		}
	})

	it('ne porte pas le nom du modele — les references sont par identifiant stable', () => {
		// Le nom porte l'unicité du registre (`cleReference`, insensible à la casse)
		// mais jamais l'identité : une clé par nom se réécrirait à chaque correction
		// de graphie, et la jointure Séance↔Modèle se scinderait en silence (KR-030).
		expect(cleModele('m-1')).not.toContain('vache')
	})
})

describe('persistenceKeys — cleSeanceCourante est une cle constante', () => {
	it('rend toujours la meme chaine, sans parametre ni variante', () => {
		expect(cleSeanceCourante()).toBe('chrono/seance-courante')
		expect(cleSeanceCourante).toHaveLength(0)
	})

	it('ne se confond ni avec l intervalle actif ni avec l espace des seances', () => {
		// Deux clés du même espace `chrono/` et deux sens strictement distincts :
		// « un chrono tourne » d'un côté (KR-001), « voici la séance que l'Accueil
		// montre » de l'autre. Les confondre remettrait la carte à la merci de la
		// pause, qui efface l'intervalle par construction.
		expect(cleSeanceCourante()).not.toBe(cleChronoIntervalleActif())
		expect(cleSeanceCourante().startsWith(PREFIXE_SEANCE)).toBe(false)
		expect(cleSeanceCourante().startsWith(PREFIXE_JOURNEE)).toBe(false)
	})
})

describe('persistenceKeys — cleAmorcageCatalogue est une cle constante (catalogue it4)', () => {
	it('rend toujours la meme chaine, sans parametre ni variante', () => {
		expect(cleAmorcageCatalogue()).toBe('catalogue/amorcage')
		expect(cleAmorcageCatalogue).toHaveLength(0)
	})

	it('vit HORS de tout prefixe d enumeration — jamais lue comme un modele', () => {
		// `keys(PREFIXE_MODELE)` énumère TOUT le catalogue, et c'est cette requête qui
		// porte le dédoublonnage par nom (CA-CAT-3) : loger le marqueur sous `modele/`
		// en ferait une ligne fantôme, sans nom ni prix, au milieu des créations de
		// L’artisane — et `lister()` la rendrait à l'écran.
		const cleDuMarqueur = cleAmorcageCatalogue()
		for (const prefixe of [PREFIXE_MODELE, PREFIXE_SEANCE, PREFIXE_JOURNEE, PREFIXE_AUTRE]) {
			expect(cleDuMarqueur.startsWith(prefixe)).toBe(false)
		}
		// Et elle ne se confond avec aucune des deux autres clés constantes : trois
		// faits uniques de l'appareil, trois sens strictement distincts.
		expect(cleDuMarqueur).not.toBe(cleChronoIntervalleActif())
		expect(cleDuMarqueur).not.toBe(cleSeanceCourante())
	})

	it('n est le prefixe d aucun espace du produit, ni l inverse', () => {
		// Une requête de plage sur un préfixe du produit ne peut structurellement pas
		// ramener le marqueur, et `keys('catalogue/')` ne ramènerait rien d'autre.
		for (const prefixe of [PREFIXE_MODELE, PREFIXE_SEANCE, PREFIXE_JOURNEE, PREFIXE_AUTRE]) {
			expect(prefixe.startsWith(cleAmorcageCatalogue())).toBe(false)
		}
	})
})

describe('persistenceKeys — cleSmicReference (reglages it1, KR-047)', () => {
	it('constante, hors de tout prefixe d enumeration', async () => {
		expect(cleSmicReference()).toBe('reglages/smic-reference')
		expect(cleSmicReference).toHaveLength(0)
		expect(cleSmicReference()).toBe(cleSmicReference())

		// La garde qui compte n'est pas la forme de la chaîne mais ce que les requêtes
		// de plage du produit ramènent : une préférence énumérée par `keys('seance/')`
		// serait lue comme une séance, et par `keys('modele/')` comme une ligne de
		// catalogue — une ligne fantôme, sans nom ni prix, au milieu des créations de
		// L’artisane. L'assertion porte donc sur la persistance réelle, pas sur `startsWith`.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleSmicReference()]: 20,
				[cleSeance('s1')]: {},
				[cleJournee('2026-08-04', 's1')]: {},
				[cleAutre('2026-08-04', 'a1')]: {},
				[cleModele('m1')]: {},
			},
		})

		for (const prefixe of [PREFIXE_SEANCE, PREFIXE_JOURNEE, PREFIXE_AUTRE, PREFIXE_MODELE]) {
			const enumerees = await persistance.keys(prefixe)
			expect(enumerees).toHaveLength(1)
			expect(enumerees).not.toContain(cleSmicReference())
		}
	})

	it('ne se confond avec aucune des trois autres cles constantes de l appareil', () => {
		// Quatre faits uniques de l'appareil, quatre sens strictement distincts — et
		// UNE clé par préférence (KR-047) : le code de synchronisation de la feature
		// `sauvegarde` (9) prendra la sienne, avec son marqueur de sensibilité. Un
		// enregistrement `reglages` unique ferait cohabiter un secret et une préférence
		// banale dans la même valeur, et l'audit de `persistenceKeys.ts` cesserait
		// d'être lisible.
		expect(cleSmicReference()).not.toBe(cleChronoIntervalleActif())
		expect(cleSmicReference()).not.toBe(cleSeanceCourante())
		expect(cleSmicReference()).not.toBe(cleAmorcageCatalogue())
	})

	it('n est le prefixe d aucun espace du produit, ni l inverse', () => {
		for (const prefixe of [PREFIXE_MODELE, PREFIXE_SEANCE, PREFIXE_JOURNEE, PREFIXE_AUTRE]) {
			expect(prefixe.startsWith(cleSmicReference())).toBe(false)
			expect(cleSmicReference().startsWith(prefixe)).toBe(false)
		}
	})
})

describe('persistenceKeys — cleJournee', () => {
	it('compose l axe jour-premier : journee/<jour>/<idSeance>', () => {
		expect(cleJournee('2026-08-04', 'abc')).toBe('journee/2026-08-04/abc')
		expect(cleJournee('2026-08-04', 'abc').startsWith(PREFIXE_JOURNEE)).toBe(true)
		// Deux séances d'un même jour, deux clés ; une même séance sur deux jours,
		// deux clés aussi — une séance n'a pas de date propre, elle a des journées.
		expect(cleJournee('2026-08-04', 'abc')).not.toBe(cleJournee('2026-08-04', 'abd'))
		expect(cleJournee('2026-08-04', 'abc')).not.toBe(cleJournee('2026-08-05', 'abc'))
	})

	it('accepte sans reserve ce que produit cleJour, annee courte comprise', () => {
		// Le contrat entre les deux fonctions, asserté et non supposé : `cleJour`
		// remplit l'année sur quatre chiffres, et c'est ce remplissage qui fait
		// passer le format ici.
		const instant = new Date(2026, 7, 4, 9, 30, 0, 0).getTime()
		expect(cleJournee(cleJour(instant), 'abc')).toBe('journee/2026-08-04/abc')
		expect(() => cleJournee(cleJour(new Date(999, 0, 5).getTime()), 'abc')).not.toThrow()
	})

	it('trie lexicographiquement par jour — ce dont vit la requete de plage', () => {
		// Le mois se lit par préfixe (`journee/2026-08`) sans lire une seule valeur.
		// Ce tri est la raison de l'axe jour-premier ; s'il tombe, l'axe n'a plus
		// d'intérêt et personne ne le verrait autrement.
		const cles = [
			cleJournee('2026-09-01', 'abc'),
			cleJournee('2026-08-04', 'abc'),
			cleJournee('2026-08-31', 'abc'),
		]
		expect([...cles].sort()).toEqual([
			'journee/2026-08-04/abc',
			'journee/2026-08-31/abc',
			'journee/2026-09-01/abc',
		])
		expect(cles.filter((cle) => cle.startsWith('journee/2026-08'))).toHaveLength(2)
	})

	it('refuse un jour mal forme plutot que de corrompre la requete de plage', () => {
		// Un segment de longueur variable casse le tri lexicographique ; un segment
		// vide produit `journee//abc`, qui se confond avec le préfixe du niveau
		// supérieur. Les deux se refusent à voix haute.
		for (const jour of [
			'',
			'   ',
			'2026-8-4',
			'04-08-2026',
			'2026-08-04T09:30',
			'2026/08/04',
		]) {
			expect(() => cleJournee(jour, 'abc')).toThrow(/jour mal formé/)
		}
	})

	it('refuse un identifiant de seance vide ou blanc', () => {
		for (const entree of ['', '   ', '\t']) {
			expect(() => cleJournee('2026-08-04', entree)).toThrow(/sans identifiant de séance/)
		}
	})
})

describe('persistenceKeys — idSeanceDeLaCleJournee, l inverse de cleJournee (KR-012)', () => {
	it('prend le dernier segment, jamais une sous-chaine — a1 ne matche pas a12', () => {
		// LE défaut que cette fonction existe pour empêcher : `cle.includes('a1')`
		// est vrai sur `journee/2026-08-04/a12`. Un rapport compterait alors le temps
		// de la voisine ; une suppression effacerait ses journées. Ni l'un ni l'autre
		// ne laisse la moindre trace.
		const cleDeA12 = cleJournee('2026-08-04', 'a12')
		expect(idSeanceDeLaCleJournee(cleDeA12)).toBe('a12')
		expect(idSeanceDeLaCleJournee(cleDeA12)).not.toBe('a1')
		expect(cleDeA12.includes('a1')).toBe(true)

		// Et le préfixe dans l'autre sens : `a12` ne ramasse pas les journées de `a1`.
		expect(idSeanceDeLaCleJournee(cleJournee('2026-08-04', 'a1'))).toBe('a1')
	})

	it('fait l aller-retour avec cleJournee, quel que soit le jour', () => {
		// Le contrat entre les deux fonctions, asserté et non supposé : elles portent
		// la même grammaire de clé, et elles vivent dans le même fichier pour ça.
		for (const jour of ['2026-08-04', '2026-12-31', '0999-01-05'] as const) {
			for (const id of ['abc', 'a1', 'a12', 'm9x-4f2b1c7d']) {
				expect(idSeanceDeLaCleJournee(cleJournee(jour, id))).toBe(id)
			}
		}
	})

	it('est totale — aucune garde de forme, jamais une exception au milieu d un balayage', () => {
		// Contrairement à `cleJournee`, elle ne refuse rien : elle se lit sur ce qu'un
		// balayage a énuméré, pas sur une saisie. Lever sur une clé inattendue ferait
		// échouer le balayage entier — donc une suppression, donc un écran — pour une
		// clé qui n'était même pas la sienne. Sa sûreté vient de l'appelant, qui la
		// compare toujours à un identifiant attendu.
		expect(idSeanceDeLaCleJournee('sans-barre')).toBe('sans-barre')
		expect(idSeanceDeLaCleJournee('')).toBe('')
		expect(idSeanceDeLaCleJournee('journee/2026-08-04/')).toBe('')
		// Un identifiant vide ne peut de toute façon pas exister : `cleJournee` le
		// refuse à voix haute, donc aucune clé énumérée ne peut le porter.
		expect(() => cleJournee('2026-08-04', '')).toThrow(/sans identifiant de séance/)
	})
})

describe('persistenceKeys — cleAutre / PREFIXE_AUTRE', () => {
	it('compose l axe jour-premier : autre/<jour>/<id>', () => {
		expect(cleAutre('2026-08-04', 'abc')).toBe('autre/2026-08-04/abc')
		expect(cleAutre('2026-08-04', 'abc').startsWith(PREFIXE_AUTRE)).toBe(true)
		// Trois segments, jamais deux : le jour vit dans la clé, pas dans la valeur.
		expect(cleAutre('2026-08-04', 'abc').split('/')).toEqual(['autre', '2026-08-04', 'abc'])
		// Deux entrees d un meme jour, deux cles ; une meme entree ne peut pas
		// exister sur deux jours, mais deux jours donnent bien deux espaces.
		expect(cleAutre('2026-08-04', 'abc')).not.toBe(cleAutre('2026-08-04', 'abd'))
		expect(cleAutre('2026-08-04', 'abc')).not.toBe(cleAutre('2026-08-05', 'abc'))
	})

	it('accepte sans reserve ce que produit cleJour, annee courte comprise', () => {
		const instant = new Date(2026, 7, 4, 9, 30, 0, 0).getTime()
		expect(cleAutre(cleJour(instant), 'abc')).toBe('autre/2026-08-04/abc')
		expect(() => cleAutre(cleJour(new Date(999, 0, 5).getTime()), 'abc')).not.toThrow()
	})

	it('vit dans un espace strictement separe de journee/ — sinon Autre compte en fabrication', () => {
		// Le temps de travail total additionne fabrication + Autre + marché +
		// boutique (spec consolidée § 1.4, l.68), quatre catégories DISTINCTES. Un
		// balayage de `journee/` qui ramasserait une entrée « Autre » produirait un
		// rapport faux que rien d'autre ne verrait — l'instrument, c'est cette
		// assertion-là.
		const cleDAutre = cleAutre('2026-08-04', 'abc')
		expect(cleDAutre.startsWith(PREFIXE_JOURNEE)).toBe(false)
		expect(cleDAutre.startsWith(PREFIXE_SEANCE)).toBe(false)
		expect(cleDAutre).not.toBe(cleChronoIntervalleActif())
		expect(cleDAutre).not.toBe(cleSeanceCourante())
		// Et réciproquement : une clé de journée n'entre pas dans l'espace « Autre ».
		expect(cleJournee('2026-08-04', 'abc').startsWith(PREFIXE_AUTRE)).toBe(false)
		// Deux préfixes dont aucun n'est le préfixe de l'autre : une requête de plage
		// sur l'un ne peut structurellement pas ramener une clé de l'autre.
		expect(PREFIXE_AUTRE.startsWith(PREFIXE_JOURNEE)).toBe(false)
		expect(PREFIXE_JOURNEE.startsWith(PREFIXE_AUTRE)).toBe(false)
	})

	it('trie lexicographiquement par jour — ce dont vivra le rapport periodique', () => {
		const cles = [
			cleAutre('2026-09-01', 'abc'),
			cleAutre('2026-08-04', 'abc'),
			cleAutre('2026-08-31', 'abc'),
		]
		expect([...cles].sort()).toEqual([
			'autre/2026-08-04/abc',
			'autre/2026-08-31/abc',
			'autre/2026-09-01/abc',
		])
		expect(cles.filter((cle) => cle.startsWith('autre/2026-08'))).toHaveLength(2)
	})

	it('refuse un jour mal forme, meme garde que cleJournee', () => {
		for (const jour of [
			'',
			'   ',
			'2026-8-4',
			'04-08-2026',
			'2026-08-04T09:30',
			'2026/08/04',
		]) {
			expect(() => cleAutre(jour, 'abc')).toThrow(/jour mal formé/)
		}
	})

	it('refuse un identifiant vide ou blanc plutot que de produire un segment nu', () => {
		// `autre/2026-08-04/` se confondrait avec le préfixe d'énumération du jour :
		// l'entrée écraserait la requête de plage qui devait l'énumérer.
		for (const entree of ['', '   ', '\t']) {
			expect(() => cleAutre('2026-08-04', entree)).toThrow(/sans identifiant d'entrée Autre/)
		}
	})
})

describe('persistenceKeys — cleCreneau / PREFIXE_CRENEAU (creneaux it1, KR-049)', () => {
	it('cleCreneau rend creneau slash jour slash id et refuse un jour mal forme puis un id vide', () => {
		expect(cleCreneau('2026-08-04', 'abc')).toBe('creneau/2026-08-04/abc')
		expect(cleCreneau('2026-08-04', 'abc').startsWith(PREFIXE_CRENEAU)).toBe(true)
		// Trois segments, jamais deux : le jour vit dans la clé, pas dans la valeur.
		expect(cleCreneau('2026-08-04', 'abc').split('/')).toEqual(['creneau', '2026-08-04', 'abc'])
		// Deux créneaux d'un même jour, deux clés ; le même identifiant sur deux
		// jours, deux clés aussi — c'est ce déplacement que l'itération 2 devra
		// rendre atomique (KR-049).
		expect(cleCreneau('2026-08-04', 'abc')).not.toBe(cleCreneau('2026-08-04', 'abd'))
		expect(cleCreneau('2026-08-04', 'abc')).not.toBe(cleCreneau('2026-08-05', 'abc'))

		// Les deux gardes, à voix haute — mêmes que `cleAutre`, mot pour mot.
		for (const jour of [
			'',
			'   ',
			'2026-8-4',
			'04-08-2026',
			'2026-08-04T09:30',
			'2026/08/04',
		]) {
			expect(() => cleCreneau(jour, 'abc')).toThrow(/jour mal formé/)
		}
		for (const entree of ['', '   ', '\t']) {
			expect(() => cleCreneau('2026-08-04', entree)).toThrow(/sans identifiant de créneau/)
		}
	})

	it('accepte sans reserve ce que produit cleJour, annee courte comprise', () => {
		const instant = new Date(2026, 7, 4, 9, 30, 0, 0).getTime()
		expect(cleCreneau(cleJour(instant), 'abc')).toBe('creneau/2026-08-04/abc')
		expect(() => cleCreneau(cleJour(new Date(999, 0, 5).getTime()), 'abc')).not.toThrow()
	})

	it('trie lexicographiquement par jour — ce dont vivra le rapport periodique', () => {
		const cles = [
			cleCreneau('2026-09-01', 'abc'),
			cleCreneau('2026-08-04', 'abc'),
			cleCreneau('2026-08-31', 'abc'),
		]
		expect([...cles].sort()).toEqual([
			'creneau/2026-08-04/abc',
			'creneau/2026-08-31/abc',
			'creneau/2026-09-01/abc',
		])
		expect(cles.filter((cle) => cle.startsWith('creneau/2026-08'))).toHaveLength(2)
	})

	it('decomposerCleCreneau rend le jour et le dernier segment, et null sur une cle etrangere', () => {
		// Aller-retour avec `cleCreneau` : les deux portent la même grammaire, et
		// elles vivent dans le même fichier pour ça.
		for (const jour of ['2026-08-04', '2026-12-31', '0999-01-05'] as const) {
			for (const id of ['abc', 'a1', 'a12', 'm9x-4f2b1c7d']) {
				expect(decomposerCleCreneau(cleCreneau(jour, id))).toEqual({ jour, id })
			}
		}

		// KR-012 — le DERNIER segment, jamais une sous-chaîne : `a1` ne doit pas
		// ramasser `a12`. Les identifiants sont générés sur un instant en base 36
		// plus un suffixe aléatoire, donc rien n'interdit ce préfixe.
		const cleDeA12 = cleCreneau('2026-08-04', 'a12')
		expect(decomposerCleCreneau(cleDeA12)?.id).toBe('a12')
		expect(decomposerCleCreneau(cleDeA12)?.id).not.toBe('a1')
		expect(cleDeA12.includes('a1')).toBe(true)

		// Et le jour est le segment MÉDIAN, jamais le premier ni le dernier.
		expect(decomposerCleCreneau(cleDeA12)?.jour).toBe('2026-08-04')

		// Clés étrangères : `null`, jamais une exception. La fonction se lit sur ce
		// que `keys()` a énuméré, pas sur une saisie — refuser à voix haute ferait
		// échouer un balayage entier, donc un écran, sur une clé qui n'était même
		// pas la sienne (doctrine d'`idSeanceDeLaCleJournee`).
		for (const etrangere of [
			cleJournee('2026-08-04', 'abc'),
			cleAutre('2026-08-04', 'abc'),
			cleSeance('abc'),
			cleModele('abc'),
			cleChronoIntervalleActif(),
			cleSmicReference(),
			'',
			'creneau/',
			'creneau/abc',
			'creneau/2026-08-04',
			'creneau/2026-08-04/',
			'creneau//abc',
			'creneau/2026-8-4/abc',
			'creneau/2026-08-04/a/b',
			'CRENEAU/2026-08-04/abc',
			'sans-barre',
		]) {
			expect(() => decomposerCleCreneau(etrangere)).not.toThrow()
			expect(decomposerCleCreneau(etrangere)).toBeNull()
		}
	})

	it('l espace de cles creneau est etanche a journee autre seance et modele', async () => {
		// La garde qui compte n'est pas la forme de la chaîne mais ce que les
		// requêtes de plage du produit ramènent : le temps de travail total
		// additionne fabrication + Autre + marché + boutique (spec consolidée § 1.4,
		// l.68), QUATRE catégories distinctes. Un créneau énuméré par
		// `keys('journee/')` compterait comme de la fabrication, et le rapport serait
		// faux sans une ligne d'erreur.
		const persistance = creerPersistanceFactice({
			donneesInitiales: {
				[cleCreneau('2026-08-04', 'c1')]: {},
				[cleJournee('2026-08-04', 's1')]: {},
				[cleAutre('2026-08-04', 'a1')]: {},
				[cleSeance('s1')]: {},
				[cleModele('m1')]: {},
			},
		})

		for (const prefixe of [PREFIXE_JOURNEE, PREFIXE_AUTRE, PREFIXE_SEANCE, PREFIXE_MODELE]) {
			const enumerees = await persistance.keys(prefixe)
			expect(enumerees).toHaveLength(1)
			expect(enumerees).not.toContain(cleCreneau('2026-08-04', 'c1'))
		}

		// Et réciproquement : `keys('creneau/')` ne ramène QUE des créneaux.
		const creneaux = await persistance.keys(PREFIXE_CRENEAU)
		expect(creneaux).toEqual([cleCreneau('2026-08-04', 'c1')])

		// Aucun préfixe du produit n'est le préfixe d'un autre : une requête de plage
		// sur l'un ne peut structurellement pas ramener une clé de l'autre.
		for (const prefixe of [PREFIXE_JOURNEE, PREFIXE_AUTRE, PREFIXE_SEANCE, PREFIXE_MODELE]) {
			expect(PREFIXE_CRENEAU.startsWith(prefixe)).toBe(false)
			expect(prefixe.startsWith(PREFIXE_CRENEAU)).toBe(false)
		}
		expect(cleCreneau('2026-08-04', 'c1')).not.toBe(cleChronoIntervalleActif())
		expect(cleCreneau('2026-08-04', 'c1')).not.toBe(cleSeanceCourante())
		expect(cleCreneau('2026-08-04', 'c1')).not.toBe(cleAmorcageCatalogue())
	})

	it('ne porte pas le lieu du creneau — les references sont par identifiant stable', () => {
		// Le lieu n'est ni unique ni immuable (deux marchés au même endroit sont deux
		// créneaux) : une clé par lieu se réécrirait à chaque correction de graphie.
		expect(cleCreneau('2026-08-04', 'c-1')).not.toContain('Cluny')
	})
})
