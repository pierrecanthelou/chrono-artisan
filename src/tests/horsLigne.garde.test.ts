import fs from 'node:fs'
import path from 'node:path'

/**
 * CA-TEC-5 / CA-TEC-9 — garde hors ligne.
 *
 * L'artefact est statique et n'appelle aucune origine réseau externe : ni police
 * CDN, ni script tiers, ni image distante. Ce test balaie les fichiers texte
 * réellement livrés — `index.html`, tout `public/**`, tout le CSS de `src/**` —
 * et échoue sur la moindre origine `http://`/`https://`.
 *
 * Comme `src/styles/tokens/tokens.garde.test.ts`, un glob vide est un échec : un
 * balayage qui ne trouve aucun fichier passe au vert en ne mesurant rien.
 */

const RACINE = path.resolve(__dirname, '..', '..')

/** Extensions dont le contenu est du texte inspectable — jamais les binaires. */
const EXTENSIONS_TEXTE = new Set(['.html', '.js', '.css', '.json', '.webmanifest'])

function fichiersTexte(repertoire: string): string[] {
	if (!fs.existsSync(repertoire)) {
		return []
	}
	const trouves: string[] = []
	for (const entree of fs.readdirSync(repertoire, { withFileTypes: true })) {
		const chemin = path.join(repertoire, entree.name)
		if (entree.isDirectory()) {
			trouves.push(...fichiersTexte(chemin))
		} else if (EXTENSIONS_TEXTE.has(path.extname(entree.name))) {
			trouves.push(chemin)
		}
	}
	return trouves
}

function fichiersCss(repertoire: string): string[] {
	const trouves: string[] = []
	for (const entree of fs.readdirSync(repertoire, { withFileTypes: true })) {
		const chemin = path.join(repertoire, entree.name)
		if (entree.isDirectory()) {
			trouves.push(...fichiersCss(chemin))
		} else if (entree.name.endsWith('.css')) {
			trouves.push(chemin)
		}
	}
	return trouves
}

const fichiersSurveilles = [
	path.join(RACINE, 'index.html'),
	...fichiersTexte(path.join(RACINE, 'public')),
	...fichiersCss(path.join(RACINE, 'src')),
]

const ORIGINE_EXTERNE = /\bhttps?:\/\/[^\s"'`)]+/g

describe('horsLigne — aucune origine reseau externe, glob non vide', () => {
	it('le balayage trouve au moins un fichier a inspecter', () => {
		expect(fichiersSurveilles.length).toBeGreaterThan(0)
	})

	it.each(fichiersSurveilles.map((chemin) => [path.relative(RACINE, chemin), chemin]))(
		'%s ne reference aucune origine reseau externe',
		(_relatif, chemin) => {
			const contenu = fs.readFileSync(chemin, 'utf8')
			expect(contenu.match(ORIGINE_EXTERNE)).toBeNull()
		},
	)

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect('src="https://fonts.gstatic.com/x.woff2"'.match(ORIGINE_EXTERNE)).not.toBeNull()
		expect('fetch("http://example.com/api")'.match(ORIGINE_EXTERNE)).not.toBeNull()
		expect('href="/icones/icone-192.png"'.match(ORIGINE_EXTERNE)).toBeNull()
	})
})

/** Tout moyen d'appeler le réseau depuis le code livré, origine relative comprise. */
const APPEL_RESEAU =
	/\bfetch\s*\(|\bXMLHttpRequest\b|\bsendBeacon\b|new\s+(WebSocket|EventSource)\b/

function sourcesLivrees(repertoire: string): string[] {
	return fs.readdirSync(repertoire, { withFileTypes: true }).flatMap((entree) => {
		const chemin = path.join(repertoire, entree.name)
		if (entree.isDirectory()) return entree.name === 'tests' ? [] : sourcesLivrees(chemin)
		return /\.tsx?$/.test(entree.name) && !/\.test\.tsx?$/.test(entree.name) ? [chemin] : []
	})
}

describe('horsLigne — le code livre n appelle jamais le reseau', () => {
	const sources = sourcesLivrees(path.join(RACINE, 'src'))

	it('aucun fichier livre de src/ ne contient d appel reseau', () => {
		expect(sources.length).toBeGreaterThan(10)
		const appelants = sources
			.filter((chemin) => APPEL_RESEAU.test(fs.readFileSync(chemin, 'utf8')))
			.map((chemin) => path.relative(RACINE, chemin))
		expect(appelants).toEqual([])
	})

	it('le detecteur voit un appel relatif', () => {
		expect(APPEL_RESEAU.test("fetch('/api/notes')")).toBe(true)
		expect(APPEL_RESEAU.test('refetch()')).toBe(false)
	})
})
