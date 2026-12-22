import fs from 'node:fs'
import path from 'node:path'

/**
 * LES JOURNAUX SE TIENNENT PAR UN TEST, PAS PAR LA DISCIPLINE.
 *
 * `bug_history*.json` et `features_history*.json` n'ont que des écrivains : aucun
 * code ne les charge, donc une scission qui casse un JSON, un identifiant réemployé
 * ou une date impossible restent verts jusqu'à ce qu'un humain relise. Ce test est
 * la porte de commit de ces fichiers (motif porté d'un projet frère, réécrit sur la
 * forme réelle de CE dépôt — docs/WORKFLOW.md § JSON Schemas).
 *
 * Périmètre dérivé du disque : une liste écrite à la main exempterait en silence
 * tout fichier de scission neuf. D'où aussi les PLANCHERS DE NON-VACUITÉ — un glob
 * qui cesse de matcher laisserait l'instrument vert sur une liste vide.
 *
 * Aucune horloge ambiante ici (KR-002 vaut aussi pour les tests) : une date est
 * jugée sur sa forme et son calendrier, jamais par rapport à « aujourd'hui ».
 */

const RACINE = path.resolve(__dirname, '..', '..')
const JOURNAUX = path.join(RACINE, 'docs', 'journaux')

/** Mesures du 2026-10-17. Les planchers gardent la mesure, pas le chiffre exact. */
const PLANCHER_FICHIERS_BUGS = 21
const PLANCHER_FICHIERS_FEATURES = 6
const PLANCHER_BUGS = 139
const PLANCHER_FEATURES = 12

/**
 * Trace de la garde humaine (docs/WORKFLOW.md § features_history.json) : exigée sur
 * toute feature achevée à partir de cette date. Les entrées antérieures n'en
 * portent pas — on ne réécrit pas l'histoire, et on n'invente pas une validation.
 */
const DEBUT_VALIDATION_HUMAINE = '2026-10-17'

const CHAMPS_BUG = [
	'id',
	'date',
	'feature',
	'discovered_at',
	'symptom',
	'root_cause',
	'fix',
	'mitigation',
	'regression_test',
	'severity',
] as const

const CHAMPS_FEATURE = [
	'feature',
	'completed_at',
	'goal',
	'key_architecture_choices',
	'brain_contracts_added',
	'lessons_learned',
	'bugs_encountered',
] as const

const SEVERITES = ['critical', 'major', 'minor']
const DISCOVERED_AT = /^(walking-skeleton|iteration-\d+|regression)$/
const ID_BUG = /^BUG-(\d{3})$/
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/

type Bug = Record<(typeof CHAMPS_BUG)[number], unknown>
type Feature = Record<(typeof CHAMPS_FEATURE)[number], unknown> & {
	validation_humaine?: unknown
}

function lireJson(chemin: string): unknown {
	const texte = fs.readFileSync(chemin, 'utf8')
	return JSON.parse(texte.charCodeAt(0) === 0xfeff ? texte.slice(1) : texte)
}

function fichiersDesJournaux(motif: RegExp): string[] {
	return fs
		.readdirSync(JOURNAUX)
		.filter((nom) => motif.test(nom))
		.sort()
		.map((nom) => path.join(JOURNAUX, nom))
}

const FICHIERS_BUGS = fichiersDesJournaux(/^bug_history.*\.json$/)
const FICHIERS_FEATURES = fichiersDesJournaux(/^features_history.*\.json$/)

function bugs(): { bug: Bug; fichier: string }[] {
	return FICHIERS_BUGS.flatMap((chemin) => {
		const doc = lireJson(chemin) as { bugs?: Bug[] }
		return (doc.bugs ?? []).map((bug) => ({ bug, fichier: path.basename(chemin) }))
	})
}

function features(): { feature: Feature; fichier: string }[] {
	return FICHIERS_FEATURES.flatMap((chemin) => {
		const doc = lireJson(chemin) as { features?: Feature[] }
		return (doc.features ?? []).map((feature) => ({ feature, fichier: path.basename(chemin) }))
	})
}

/** Une date est valide si elle a la forme ISO ET existe au calendrier (pas de 31 février). */
function dateValide(valeur: unknown): boolean {
	if (typeof valeur !== 'string' || !DATE_ISO.test(valeur)) return false
	return new Date(`${valeur}T00:00:00Z`).toISOString().slice(0, 10) === valeur
}

function chaineNonVide(valeur: unknown): boolean {
	return typeof valeur === 'string' && valeur.trim().length > 0
}

function doublons(valeurs: string[]): string[] {
	const vus = new Set<string>()
	const doubles = new Set<string>()
	for (const valeur of valeurs) {
		if (vus.has(valeur)) doubles.add(valeur)
		vus.add(valeur)
	}
	return [...doubles].sort()
}

describe('journaux — bug_history*.json et features_history*.json', () => {
	it('balaie un perimetre non vide, derive du disque', () => {
		expect(FICHIERS_BUGS.length).toBeGreaterThanOrEqual(PLANCHER_FICHIERS_BUGS)
		expect(FICHIERS_FEATURES.length).toBeGreaterThanOrEqual(PLANCHER_FICHIERS_FEATURES)
		expect(bugs().length).toBeGreaterThanOrEqual(PLANCHER_BUGS)
		expect(features().length).toBeGreaterThanOrEqual(PLANCHER_FEATURES)
	})

	it('garde chaque journal analysable en JSON, avec son tableau racine', () => {
		for (const chemin of FICHIERS_BUGS) {
			const doc = lireJson(chemin) as { bugs?: unknown }
			expect(Array.isArray(doc.bugs)).toBe(true)
		}
		for (const chemin of FICHIERS_FEATURES) {
			const doc = lireJson(chemin) as { features?: unknown }
			expect(Array.isArray(doc.features)).toBe(true)
		}
	})

	it('garde le journal courant non vide : le fichier en lecture obligatoire porte des entrees', () => {
		expect(
			bugs().filter(({ fichier }) => fichier === 'bug_history.json').length,
		).toBeGreaterThan(0)
		expect(
			features().filter(({ fichier }) => fichier === 'features_history.json').length,
		).toBeGreaterThan(0)
	})
})

describe('bug_history — chaque defaut est complet, date, severe et unique', () => {
	it('porte tous les champs obligatoires, aucun vide', () => {
		const manquants = bugs().flatMap(({ bug, fichier }) =>
			CHAMPS_BUG.filter((champ) => !chaineNonVide(bug[champ])).map(
				(champ) => `${fichier} ${String(bug.id)} : ${champ}`,
			),
		)
		expect(manquants).toEqual([])
	})

	it('a un id BUG-NNN, une date au calendrier, une severite et un discovered_at du schema', () => {
		const fautes = bugs().flatMap(({ bug, fichier }) => {
			const ou = `${fichier} ${String(bug.id)}`
			const liste: string[] = []
			if (!ID_BUG.test(String(bug.id))) liste.push(`${ou} : id`)
			if (!dateValide(bug.date)) liste.push(`${ou} : date ${String(bug.date)}`)
			if (!SEVERITES.includes(String(bug.severity))) liste.push(`${ou} : severity`)
			if (!DISCOVERED_AT.test(String(bug.discovered_at))) liste.push(`${ou} : discovered_at`)
			return liste
		})
		expect(fautes).toEqual([])
	})

	it('nemploie jamais deux fois le meme id sur l union des journaux, sans trou de numerotation', () => {
		const ids = bugs().map(({ bug }) => String(bug.id))
		expect(doublons(ids)).toEqual([])
		// Le prochain id se prend au max de TOUS les fichiers, jamais du seul fichier
		// courant : une suite contiguë 1..N est la preuve que la règle a été tenue.
		const numeros = ids.map((id) => Number(ID_BUG.exec(id)?.[1])).sort((a, b) => a - b)
		expect(numeros).toEqual(numeros.map((_, i) => i + 1))
	})
})

describe('features_history — chaque feature achevee est complete et tracee', () => {
	it('porte tous les champs obligatoires : textes non vides, listes presentes', () => {
		const fautes = features().flatMap(({ feature, fichier }) => {
			const ou = `${fichier} ${String(feature.feature)}`
			const liste: string[] = CHAMPS_FEATURE.filter((champ) => !(champ in feature)).map(
				(champ) => `${ou} : ${champ} absent`,
			)
			for (const champ of ['feature', 'goal'] as const) {
				if (!chaineNonVide(feature[champ])) liste.push(`${ou} : ${champ}`)
			}
			if (!dateValide(feature.completed_at)) liste.push(`${ou} : completed_at`)
			for (const champ of [
				'key_architecture_choices',
				'brain_contracts_added',
				'lessons_learned',
				'bugs_encountered',
			] as const) {
				if (!Array.isArray(feature[champ])) liste.push(`${ou} : ${champ}`)
			}
			return liste
		})
		expect(fautes).toEqual([])
	})

	it('nomme chaque contrat brain ajoute par un type et un nom', () => {
		const fautes = features().flatMap(({ feature }) =>
			(feature.brain_contracts_added as { type?: unknown; name?: unknown }[]).filter(
				(contrat) => !chaineNonVide(contrat.type) || !chaineNonVide(contrat.name),
			),
		)
		expect(fautes).toEqual([])
	})

	it('ne cite que des BUG-NNN qui existent dans les journaux', () => {
		const connus = new Set(bugs().map(({ bug }) => String(bug.id)))
		const inconnus = features().flatMap(({ feature }) =>
			(feature.bugs_encountered as string[])
				.flatMap((texte) => texte.match(/BUG-\d{3}/g) ?? [])
				.filter((id) => !connus.has(id))
				.map((id) => `${String(feature.feature)} cite ${id}`),
		)
		expect(inconnus).toEqual([])
	})

	it('nenregistre pas deux fois la meme feature a la meme date', () => {
		const cles = features().map(
			({ feature }) => `${String(feature.feature)}@${String(feature.completed_at)}`,
		)
		expect(doublons(cles)).toEqual([])
	})

	/**
	 * GARDE HUMAINE TRACÉE. La méthode (docs/WORKFLOW.md, flux de commit) dit qu'un
	 * humain valide la tranche avant qu'elle soit commitée ; jusqu'ici rien ne
	 * l'écrivait. Toute feature achevée à partir du 2026-10-17 porte
	 * `validation_humaine: { date, objet }` — la date de la validation et ce qui a
	 * été montré. Pas de nom : le dépôt est solo, et le champ trace un acte, pas une
	 * personne.
	 */
	it('porte la trace de la validation humaine sur toute feature achevee depuis la pose du champ', () => {
		const fautes = features()
			.filter(({ feature }) => String(feature.completed_at) >= DEBUT_VALIDATION_HUMAINE)
			.flatMap(({ feature, fichier }) => {
				const ou = `${fichier} ${String(feature.feature)}`
				const trace = feature.validation_humaine as
					{ date?: unknown; objet?: unknown } | undefined
				if (trace === undefined || trace === null)
					return [`${ou} : validation_humaine absente`]
				const liste: string[] = []
				if (!dateValide(trace.date)) liste.push(`${ou} : validation_humaine.date`)
				if (!chaineNonVide(trace.objet)) liste.push(`${ou} : validation_humaine.objet`)
				return liste
			})
		expect(fautes).toEqual([])
	})
})
