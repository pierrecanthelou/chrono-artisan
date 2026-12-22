import type { Modele } from '../ModeleService'
import { composerCandidats, resserrerParSaisie } from '../modele/raccourcis'
import type { ReferenceClasseeSeance } from '../seance/referencesClassees'
import { cleReference } from '../utils/frequences'

/**
 * Contrat des deux fonctions pures du canal de **saisie assistée**
 * (`composerCandidats`, `resserrerParSaisie`).
 *
 * Le troisième canal, `composerRaccourcis` — l'intersection stricte qui
 * alimentait les rangées de pastilles — a été RETIRÉ le 2026-08-28 avec ces
 * rangées (demande utilisatrice, CA-CHR-4 abrogé), et ses trois `describe` avec
 * lui. La SENTINELLE qui gardait la séparation des deux canaux part aussi : il
 * n'y a plus qu'un canal à séparer de rien.
 *
 * Fichier dédié, même motif que `ordreModeles.test.ts` et `frequences.test.ts` :
 * `src/brain/modele/raccourcis.ts` entre au périmètre du score de mutation
 * (`stryker.config.json`) et `enableFindRelatedTests` ne relie un mutant à ses
 * tests que par le graphe d'imports.
 *
 * Chaque assertion porte sur une **liste exacte** — les noms, leur graphie et
 * leur position — jamais sur « il y a des raccourcis ». Trois noms plausibles ont
 * l'air justes quels que soient les trois noms, et c'est précisément ce qu'un
 * test de forme laisse passer. Les jeux de données sont bâtis pour que l'ordre du
 * catalogue, celui du classement et l'ordre attendu soient **trois ordres
 * distincts** : un filtre qui ne filtrerait pas, ou qui rendrait l'ordre du
 * catalogue, ne peut pas passer par chance.
 */

/** Le catalogue actif, tel que `ModeleService.lister()` le rend — archivés déjà exclus. */
function catalogue(...libelles: readonly string[]): readonly Pick<Modele, 'libelle'>[] {
	return libelles.map((libelle) => ({ libelle }))
}

/**
 * Le classement, tel que `SeanceService.referencesClassees()` le rend : **déjà
 * ordonné** par fréquence décroissante, et sa `cle` **déjà normalisée** par
 * `cleReference` — la fonction sous test ne trie rien et ne renormalise rien.
 *
 * Les graphies passées ici sont celles des SÉANCES, jamais du catalogue : c'est
 * ce qui rend la jointure et le choix de graphie éprouvables. L'ordre d'appel est
 * l'ordre du classement, il n'est pas recalculé — la règle « quelle référence
 * passe devant » appartient à `frequences.test.ts` et y est assertée.
 */
function classement(
	...libellesDeSeance: readonly string[]
): readonly Pick<ReferenceClasseeSeance, 'cle'>[] {
	return libellesDeSeance.map((libelle) => ({ cle: cleReference(libelle) }))
}

/**
 * Contrat de `composerCandidats` — le **vivier** de la saisie assistée
 * (itération 9 de `catalogue` : CA-CAT-4, moitié « saisie assistée »).
 *
 * Même discipline que les describes ci-dessus : chaque assertion porte sur une
 * **liste exacte**, noms, graphie et position compris. Les jeux de données sont
 * bâtis pour que l'ordre du catalogue, celui du classement et l'ordre attendu
 * soient **trois ordres distincts** — une union qui rendrait l'un des deux ordres
 * d'entrée ne peut pas passer par chance.
 */
describe('composerCandidats — union ordonnee catalogue actif x frequence (CA-CAT-4)', () => {
	it('composerCandidats ajoute les jamais fabriquees en queue', () => {
		// Trois créations au catalogue, une seule déjà fabriquée (« Vache »).
		// Attendu : les trois, la fabriquée EN TÊTE, les deux autres derrière dans
		// l'ordre de `lister()` — donc ni l'ordre du catalogue (Girafe d'abord), ni
		// celui du classement (une seule entrée).
		const catalogueActif = catalogue('Girafe', 'Vache', 'Lapin')
		const classees = classement('VACHE')

		expect(composerCandidats(catalogueActif, classees)).toEqual(['Vache', 'Girafe', 'Lapin'])
	})

	it('jointure historique catalogue reste par cle exacte pas par sous-chaine', () => {
		// KR-012 : « VACHE » ne rejoint QUE « Vache », jamais « Vache 2 ». Le
		// catalogue est écrit « Vache 2 » PUIS « Vache » exprès — une jointure par
		// `includes()` retiendrait les deux dès la première passe et rendrait
		// ['Vache 2', 'Vache'], l'ordre de la table. La forme attendue n'est
		// atteignable que par une jointure exacte sur la clé.
		const candidats = composerCandidats(catalogue('Vache 2', 'Vache'), classement('VACHE'))

		expect(candidats).toEqual(['Vache', 'Vache 2'])
	})

	it('ne rend chaque creation qu une fois, jamais en double', () => {
		// Toutes les créations du catalogue sont classées : la queue est vide, et
		// aucune ne repasse. Une seconde passe qui ne retirerait pas ce qu'elle a
		// servi rendrait six entrées pour trois créations.
		const candidats = composerCandidats(
			catalogue('Vache', 'Mobile forêt', 'Poupée'),
			classement('Poupée', 'Vache', 'Mobile forêt'),
		)

		expect(candidats).toEqual(['Poupée', 'Vache', 'Mobile forêt'])
	})

	it('un classement vide rend tout le catalogue actif dans l ordre de lister', () => {
		// Le catalogue jeune : rien n'a encore été fabriqué, et la saisie assistée
		// doit malgré tout proposer quelque chose. C'est le cas que l'intersection
		// stricte laissait vide — et le trou qui a rouvert la feature.
		expect(composerCandidats(catalogue('Girafe', 'Vache', 'Lapin'), classement())).toEqual([
			'Girafe',
			'Vache',
			'Lapin',
		])
	})

	it('un catalogue vide ne rend aucun candidat, quel que soit l historique', () => {
		// CA-CAT-4 lu strictement, comme pour les raccourcis : « tant qu'il est
		// vide, aucun raccourci n'est affiché et le champ reste libre ».
		expect(composerCandidats(catalogue(), classement('Vache', 'Mobile forêt'))).toEqual([])
	})

	it('ne tronque JAMAIS, quel que soit le plafond d un ecran', () => {
		// Six créations rendues alors que l'écran n'en affichera que quatre : le
		// plafond est une décision d'écran, et il ne s'applique qu'APRÈS le filtre
		// de saisie. Tronquer ici rendrait introuvable une création dont l’artisane
		// tape le nom exact.
		const candidats = composerCandidats(
			catalogue('Chat', 'Girafe', 'Lapin', 'Mobile forêt', 'Ourson', 'Vache'),
			classement('Vache'),
		)

		expect(candidats).toEqual(['Vache', 'Chat', 'Girafe', 'Lapin', 'Mobile forêt', 'Ourson'])
	})

	it('le libelle rendu est celui du catalogue, y compris pour une classee', () => {
		// Le catalogue décide de la graphie, jamais la séance.
		expect(
			composerCandidats(catalogue('Mobile forêt'), classement('  MOBILE FORÊT  ')),
		).toEqual(['Mobile forêt'])
	})
})

/**
 * Contrat de `resserrerParSaisie` — le **filtre d'affichage** de la saisie
 * assistée (itération 9 : CA-CAT-4, moitié « saisie assistée »).
 *
 * Source de la règle, relue dans le document d'autorité produit et jamais dans le
 * code : `docs/Atelier - critères d'acceptance.md` CA-CAT-4 (l.118), méthode de
 * QA — « resserre les propositions à celles qui contiennent la saisie, casse
 * ignorée ; une saisie sans correspondance n'en laisse aucune ».
 *
 * Le vivier de référence porte **six** libellés dont **cinq** contiennent « a »,
 * et le seul qui n'en contient pas est en TÊTE : c'est ce qui sépare « les 4
 * premières correspondances » de « les 4 premiers du vivier ». Les deux listes
 * ont la même longueur et un contenu différent — un plafond appliqué avant le
 * filtre ne peut pas passer par chance.
 */
describe('resserrerParSaisie — la frappe resserre la rangee (CA-CAT-4)', () => {
	const VIVIER = ['Mobile forêt', 'Vache', 'Lapin', 'Panda', 'Chat', 'Ourson à bascule']

	it('resserre par sous-chaine casse ignoree', () => {
		// Le cas nominal du critère : les premières lettres tapées en majuscules.
		expect(resserrerParSaisie(['Vache à bascule', 'Mouton'], 'VACH', 4)).toEqual([
			'Vache à bascule',
		])
	})

	it('tronque apres le filtre jamais avant', () => {
		// Cinq correspondances, plafond de quatre : les QUATRE PREMIÈRES
		// CORRESPONDANCES, dans l'ordre du vivier. « Mobile forêt » (sans « a ») est
		// tombé bien qu'il soit le premier du vivier, et « Ourson à bascule »
		// (5e correspondance) est tombé par la troncature.
		const resserres = resserrerParSaisie(VIVIER, 'a', 4)

		expect(resserres).toEqual(['Vache', 'Lapin', 'Panda', 'Chat'])
		// Un plafond appliqué AVANT le filtre rendrait ceci — quatre noms
		// plausibles, dans le bon ordre, et une rangée fausse.
		expect(resserres).not.toEqual(['Mobile forêt', 'Vache', 'Lapin', 'Panda'])
	})

	it('saisie vide rend les premiers du vivier sans filtre', () => {
		// Une saisie qui se réduit à des espaces EST une saisie vide (`cleReference`
		// rogne) : aucun filtre, et le MÊME plafond qu'ailleurs — un seul site de
		// troncature (§ 8 désaccord 3).
		const attendu = ['Mobile forêt', 'Vache', 'Lapin', 'Panda']

		expect(resserrerParSaisie(VIVIER, '   ', 4)).toEqual(attendu)
		expect(resserrerParSaisie(VIVIER, '', 4)).toEqual(attendu)
	})

	it('une saisie sans correspondance ne laisse aucune proposition', () => {
		// L'état que l'écran rend par un message dans une rangée qui reste montée,
		// jamais par une erreur ni par un repli sur le vivier entier.
		expect(resserrerParSaisie(VIVIER, 'zébu', 4)).toEqual([])
	})

	it('resserre sur une sous-chaine interieure, pas seulement sur un prefixe', () => {
		// CA-CAT-4 dit « contiennent », pas « commencent par » : un `startsWith`
		// satisferait l'exemple du critère (« les premières lettres ») et pas le
		// critère lui-même.
		expect(resserrerParSaisie(VIVIER, 'bascule', 4)).toEqual(['Ourson à bascule'])
	})

	it('ne deplie pas les accents, la cle est rognee et minusculee', () => {
		// Même normalisation que partout ailleurs dans ce produit (`cleReference`) :
		// ni `normalize()`, ni dépliage d'accents. « poupée » et « poupee » sont deux
		// créations que l’artisane a écrites différemment, et rien dans la spec produit
		// ne dit de les confondre.
		expect(resserrerParSaisie(['Poupée', 'Poupee'], 'poupee', 4)).toEqual(['Poupee'])
		expect(resserrerParSaisie(['Poupée', 'Poupee'], '  POUPÉE ', 4)).toEqual(['Poupée'])
	})

	it('une limite nulle ou negative ne rend rien, jamais une liste amputee par la fin', () => {
		// `slice(0, -2)` couperait les deux DERNIÈRES correspondances et rendrait les
		// premières : une limite négative doit rendre la liste vide, comme le fait
		// déjà `composerRaccourcis`.
		expect(resserrerParSaisie(VIVIER, 'a', 0)).toEqual([])
		expect(resserrerParSaisie(VIVIER, 'a', -1)).toEqual([])
		expect(resserrerParSaisie(VIVIER, '', -3)).toEqual([])
	})

	it('une limite plus large que le nombre de correspondances les rend toutes', () => {
		expect(resserrerParSaisie(VIVIER, 'a', 99)).toEqual([
			'Vache',
			'Lapin',
			'Panda',
			'Chat',
			'Ourson à bascule',
		])
	})

	it('un vivier vide ne rend rien, quelle que soit la saisie', () => {
		expect(resserrerParSaisie([], 'vache', 4)).toEqual([])
		expect(resserrerParSaisie([], '', 4)).toEqual([])
	})

	it('ne modifie jamais le vivier recu', () => {
		// Le vivier est détenu par le hook et relu à CHAQUE frappe : une fonction qui
		// trierait ou viderait son entrée ferait fondre la rangée lettre après
		// lettre, sans qu'aucune assertion de forme ne le voie.
		const vivier = [...VIVIER]

		resserrerParSaisie(vivier, 'a', 2)

		expect(vivier).toEqual(VIVIER)
	})
})
