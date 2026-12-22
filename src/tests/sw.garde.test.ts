import fs from 'node:fs'
import path from 'node:path'

/**
 * CA-TEC-7 (partiel) — garde structurelle du service worker.
 *
 * jsdom n'implémente pas de cycle de vie de service worker : ce test ne simule
 * rien, il lit `public/sw.js` comme du texte et vérifie les deux invariants que
 * le plan d'itération exige (.claude/raffinage/chronometre-it1.plan.md § 7) :
 *  · une constante de version de cache ;
 *  · une purge à `activate` de tout cache dont le nom diffère de la version
 *    courante — jamais un cache-first intégral qui figerait la coque (§ 8,
 *    désaccord #7) ;
 *  · le document en network-first, les assets hashés en cache-first.
 *
 * L'installation réelle sur appareil Android/iOS reste vérifiée manuellement,
 * hors jest (plan § 6, CA-TEC-7).
 */

const CHEMIN_SW = path.resolve(__dirname, '..', '..', 'public', 'sw.js')
const SOURCE = fs.readFileSync(CHEMIN_SW, 'utf8')

describe('sw.garde', () => {
	it('le fichier existe et n a pas ete oublie', () => {
		expect(SOURCE.length).toBeGreaterThan(0)
	})

	// Nom exact du test du plan d'itération (§ 7) : constante de version présente,
	// et `activate` supprime tout cache dont le nom diffère de la version courante.
	it('le service worker porte une version et purge les caches perimes', () => {
		expect(SOURCE).toMatch(/const\s+VERSION_CACHE\s*=\s*['"][^'"]+['"]/)

		const blocActivate = /addEventListener\(\s*['"]activate['"][\s\S]*?\}\)/.exec(SOURCE)
		expect(blocActivate).not.toBeNull()
		const corps = blocActivate?.[0] ?? ''
		// `caches\s*.keys()` plutôt que `caches\.keys\(\)` : Prettier peut renvoyer
		// l'appel chaîné à la ligne (`caches\n\t.keys()`), le test lit la source
		// formatée, pas une version imaginaire d'avant formatage.
		expect(corps).toMatch(/caches\s*\.\s*keys\(\)/)
		expect(corps).toMatch(/VERSION_CACHE/)
		expect(corps).toMatch(/caches\.delete\(/)
	})

	/**
	 * Ajout du 2026-08-28 (revue tech-lead, constat majeur M1). L'en-tete de
	 * `sw.js` pose la regle « `VERSION_CACHE` change a chaque livraison qui
	 * touche ce fichier OU LES RESSOURCES PRECACHEES », et rien ne la tenait :
	 * la sortie de Cormorant Garamond a retire une police de `RESSOURCES_PRECACHE`
	 * sans que la version bouge. Sur un appareil deja installe, `activate` ne
	 * purge alors rien (meme nom de cache) et l'entree morte y reste.
	 *
	 * La synchronisation version <-> contenu n'est pas assertable ici. Ce qui
	 * l'est, et qui attrape la meme famille de defauts : **chaque ressource
	 * precachee existe reellement sur le disque**. Une entree retiree du dossier
	 * mais laissee dans la liste ferait echouer `cache.addAll` EN ENTIER a
	 * l'installation -- l'app deviendrait non installable, en silence, sur un
	 * appareil neuf.
	 */
	it('chaque ressource precachee existe reellement dans public/', () => {
		const bloc = /const\s+RESSOURCES_PRECACHE\s*=\s*\[([\s\S]*?)\]/.exec(SOURCE)
		expect(bloc).not.toBeNull()

		const chemins = [...(bloc?.[1] ?? '').matchAll(/'([^']+)'/g)].map(
			(trouve) => trouve[1] ?? '',
		)
		// La liste n'est jamais vide : un regex qui cesserait de mordre rendrait
		// ce test vert sans rien verifier.
		expect(chemins.length).toBeGreaterThan(3)

		const racinePublic = path.resolve(__dirname, '..', '..', 'public')
		const manquants = chemins
			// '/' est le document, servi par Vite depuis src/index.html : il n'a
			// aucun fichier correspondant dans public/.
			.filter((chemin) => chemin !== '/')
			.filter((chemin) => !fs.existsSync(path.join(racinePublic, chemin)))

		expect(manquants).toEqual([])
	})

	it('le document reste network-first — jamais de cache-first integral', () => {
		const blocFetch = /addEventListener\(\s*['"]fetch['"][\s\S]*$/.exec(SOURCE)
		expect(blocFetch).not.toBeNull()
		const corps = blocFetch?.[0] ?? ''

		const indexNavigate = corps.indexOf('navigate')
		expect(indexNavigate).toBeGreaterThan(-1)

		const indexFetchApresNavigate = corps.indexOf('fetch(', indexNavigate)
		const indexCacheApresNavigate = corps.indexOf('caches.match', indexNavigate)
		expect(indexFetchApresNavigate).toBeGreaterThan(-1)
		expect(indexCacheApresNavigate).toBeGreaterThan(-1)
		// Le réseau est tenté avant tout repli sur le cache pour une navigation.
		expect(indexFetchApresNavigate).toBeLessThan(indexCacheApresNavigate)
	})

	it('les assets passent par un cache-first explicite et documente', () => {
		expect(SOURCE).toMatch(/\/assets\//)
		expect(SOURCE).toMatch(/cache-first/i)
		expect(SOURCE).toMatch(/network-first/i)
	})

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		const factice = "self.addEventListener('activate', () => {})"
		expect(factice).not.toMatch(/caches\.delete\(/)
		expect(factice).not.toMatch(/const\s+VERSION_CACHE\s*=\s*['"][^'"]+['"]/)
	})
})
