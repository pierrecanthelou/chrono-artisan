/**
 * Service worker — coquille hors ligne (CA-TEC-5, CA-TEC-7, CA-TEC-9).
 *
 * Stratégie, par type de requête :
 *  · document (navigation HTML)      → réseau d'abord, repli sur le cache si hors
 *    ligne (« network-first ») : l’artisane doit voir la dernière version dès qu'elle
 *    a du réseau, jamais une coque figée qui masquerait une mise à jour.
 *  · assets hashés (Vite : /assets/*) → cache d'abord, réseau en repli
 *    (« cache-first ») : leur nom change à chaque contenu, donc rien à invalider.
 *
 * `VERSION_CACHE` change à chaque livraison qui touche ce fichier ou les
 * ressources précachées : `activate` purge alors tout cache dont le nom diffère
 * de la version courante — jamais un cache-first intégral qui figerait la coque
 * (plan d'itération chronometre-it1, § 8, désaccord #7).
 *
 * Fichier servi tel quel (pas de build Vite dessus, pas de dépendance) : ce
 * commentaire structurel est ce que `src/tests/sw.garde.test.ts` vérifie.
 */

const VERSION_CACHE = 'chrono-artisan-v1'

const RESSOURCES_PRECACHE = [
	'/',
	'/manifest.webmanifest',
	'/polices/jost-400.woff2',
	'/polices/jost-500.woff2',
	'/polices/jost-600.woff2',
	'/icones/icone-192.png',
	'/icones/icone-512.png',
	'/icones/icone-maskable-512.png',
]

self.addEventListener('install', (evenement) => {
	evenement.waitUntil(
		caches.open(VERSION_CACHE).then((cache) => cache.addAll(RESSOURCES_PRECACHE)),
	)
	self.skipWaiting()
})

self.addEventListener('activate', (evenement) => {
	evenement.waitUntil(
		caches
			.keys()
			.then((noms) =>
				Promise.all(
					noms.filter((nom) => nom !== VERSION_CACHE).map((nom) => caches.delete(nom)),
				),
			)
			.then(() => self.clients.claim()),
	)
})

self.addEventListener('fetch', (evenement) => {
	const requete = evenement.request
	if (requete.method !== 'GET') {
		return
	}

	if (requete.mode === 'navigate') {
		// Document : network-first, repli cache puis repli sur la coquille précachée.
		evenement.respondWith(
			fetch(requete)
				.then((reponse) => {
					const copie = reponse.clone()
					// Enveloppé dans waitUntil : sans lui, le worker peut être arrêté
					// avant la fin de l'écriture du cache.
					evenement.waitUntil(
						caches.open(VERSION_CACHE).then((cache) => cache.put(requete, copie)),
					)
					return reponse
				})
				.catch(() => caches.match(requete).then((reponse) => reponse || caches.match('/'))),
		)
		return
	}

	if (requete.url.indexOf('/assets/') !== -1) {
		// Assets hashés Vite : cache-first, réseau en repli si jamais absents.
		evenement.respondWith(
			caches.match(requete).then((reponse) => {
				if (reponse) {
					return reponse
				}
				return fetch(requete).then((reponseReseau) => {
					const copie = reponseReseau.clone()
					evenement.waitUntil(
						caches.open(VERSION_CACHE).then((cache) => cache.put(requete, copie)),
					)
					return reponseReseau
				})
			}),
		)
	}
})
