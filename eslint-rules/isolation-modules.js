import path from 'node:path'

/**
 * Isolation des modules — l'invariant d'architecture de `CLAUDE.md` § Architecture
 * et de `docs/WORKFLOW.md` § Architecture Principles, câblé en lint plutôt que
 * laissé à la revue. Deux clauses, une par sens de la dépendance :
 *
 *  · une feature n'importe jamais une autre feature (elle ne parle au reste que
 *    par `src/brain/` : service, événement, registre) ;
 *  · `src/brain/` n'importe jamais une feature — le cœur est agnostique, sinon la
 *    dépendance s'inverse.
 *
 * **Pourquoi une règle locale** et non `no-restricted-imports` ou un filtre
 * textuel : le dépôt n'a aucun alias de chemin (aucun `paths` dans
 * `tsconfig.json`), donc un import inter-features s'écrit `'../../production/index'`
 * — une chaîne où le mot « features » n'apparaît pas. Un filtre sur le texte de la
 * source serait vert sur la violation même qu'il prétend interdire. Ici le chemin
 * est **résolu** avant d'être jugé, par calcul pur sur les chaînes et sans aucun
 * accès disque : la règle est donc exacte, et testable sur des fichiers virtuels.
 *
 * Aucune liste de noms de features à tenir à jour : tout se déduit du chemin, donc
 * une feature nouvelle est couverte dès l'instant où son dossier existe.
 */

/** `src/features/<nom>` avec ou sans suite — un import peut viser le dossier nu. */
const FEATURE = /^src\/features\/([^/]+)(?:\/|$)/
const COEUR = /^src\/brain(?:\/|$)/

/**
 * Ramène un chemin absolu (séparateurs Windows compris) à sa portion à partir de
 * `src/`. Le dépôt tourne sous Windows : sauter cette normalisation ferait taire la
 * règle sur la machine de développement tout en la gardant verte en intégration.
 */
function versDepot(chemin) {
	const normalise = chemin.replace(/\\/g, '/')
	const marque = normalise.lastIndexOf('/src/')
	if (marque !== -1) {
		return normalise.slice(marque + 1)
	}
	if (normalise === 'src' || normalise.startsWith('src/')) {
		return normalise
	}
	return null
}

function nomFeature(cheminDepot) {
	return FEATURE.exec(cheminDepot)?.[1] ?? null
}

export default {
	meta: {
		type: 'problem',
		docs: {
			description:
				'Interdit les imports inter-features et les imports de src/brain/ vers une feature.',
		},
		messages: {
			croise: 'Import inter-features interdit : « {{source}} » ne peut pas importer « {{cible}} ». Une feature ne parle au reste que par src/brain/ (service, événement, registre). Déplace le contrat partagé : un utilitaire dans src/brain/utils/, un composant dans src/brain/components/.',
			coeurVersFeature:
				"src/brain/ ne peut pas importer une feature (« {{cible}} ») : le cœur est agnostique des features, sinon la dépendance s'inverse. Fais remonter le besoin en contrat brain/, ou injecte-le depuis src/main.tsx.",
		},
		schema: [],
	},

	create(context) {
		const brut =
			context.filename ??
			(typeof context.getFilename === 'function' ? context.getFilename() : '')
		const fichier = versDepot(brut)
		if (fichier === null) {
			return {}
		}

		const featureCourante = nomFeature(fichier)
		const dansCoeur = COEUR.test(fichier)
		// Ni feature ni cœur : `src/App.tsx` est la racine de composition, elle a le
		// droit de câbler plusieurs features — `src/main.tsx` fabrique l'horloge
		// réelle et construit `App`, `src/routes.ts` nomme leurs écrans.
		if (featureCourante === null && !dansCoeur) {
			return {}
		}

		const dossier = path.posix.dirname(fichier)

		/** @param {import('estree').Node} noeud @param {unknown} valeur */
		function verifier(noeud, valeur) {
			// Un import nu (`react`, `dexie`) ne vise aucun fichier du dépôt.
			if (typeof valeur !== 'string' || !valeur.startsWith('.')) {
				return
			}
			const cible = path.posix.join(dossier, valeur)
			const featureCible = nomFeature(cible)
			if (featureCible === null) {
				return
			}
			if (dansCoeur) {
				context.report({ node: noeud, messageId: 'coeurVersFeature', data: { cible } })
				return
			}
			if (featureCible !== featureCourante) {
				context.report({
					node: noeud,
					messageId: 'croise',
					data: { source: fichier, cible },
				})
			}
		}

		return {
			ImportDeclaration: (noeud) => verifier(noeud.source, noeud.source.value),
			ExportNamedDeclaration: (noeud) => {
				if (noeud.source) {
					verifier(noeud.source, noeud.source.value)
				}
			},
			ExportAllDeclaration: (noeud) => {
				if (noeud.source) {
					verifier(noeud.source, noeud.source.value)
				}
			},
			// `import()` dynamique : seule la forme littérale est jugeable.
			ImportExpression: (noeud) => {
				if (noeud.source?.type === 'Literal') {
					verifier(noeud.source, noeud.source.value)
				}
			},
			// `type X = import('…').Y` — un import de type est un import : sans cette
			// branche, une feature atteindrait les types d'une voisine par une forme
			// que la règle laisserait passer sans rien dire.
			TSImportType: (noeud) => {
				if (noeud.source?.type === 'Literal') {
					verifier(noeud.source, noeud.source.value)
				}
			},
		}
	},
}
