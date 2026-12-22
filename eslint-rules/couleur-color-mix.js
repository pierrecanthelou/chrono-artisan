/**
 * CA-TEC-1, cas `color-mix()` — un `no-restricted-syntax` en pur motif regex ne
 * peut pas distinguer `color-mix(in oklch, var(--a) 50%, var(--b))` (deux jetons
 * de token, aucune couleur en dur) de `color-mix(in oklch, var(--a) 50%, #fff)`
 * (une vraie couleur littérale mêlée à un token) : les deux commencent par
 * « color-mix(in » et l'ancien sélecteur les refusait tous les deux — faux
 * positif sur le premier (comparaison entre projets : logique
 * portée d’un projet antérieur, `eslint-local-rules.js`
 * `no-literal-color-in-style`/`maskVarCalls`, qui masque les appels `var(...)`
 * avant de juger). La sévérité reste `error`, déjà correcte ici — seule la
 * logique de masquage manquait.
 *
 * Règle dédiée plutôt qu'un ajout à `REGLES_COULEUR_LITTERALE`
 * (`eslint.config.js`) : `no-restricted-syntax` ne peut exécuter qu'un motif
 * regex par sélecteur, jamais une fonction de masquage. Les deux autres formes
 * (hex, rgb()/hsl()/oklch() nus) restent des sélecteurs regex inchangés — une
 * couleur littérale simple ne peut pas contenir un `var(...)` imbriqué à
 * masquer, seul `color-mix()` a ce problème.
 */

/** `^color-mix\(\s*in\s` — même ancre que l'ancien sélecteur, périmètre inchangé. */
const PREFIXE_COLOR_MIX = /^color-mix\(\s*in\s/

/**
 * Masquage à parenthèses équilibrées : un repli imbriqué
 * (`var(--x, color-mix(...))`) ne casse pas le comptage. Ce qui reste après ce
 * passage n'est plus jamais un jeton de token, seulement de l'écrit en dur.
 *
 * **Portée assumée, héritée d’un projet antérieur telle quelle** (revue tech-lead PR
 * comparaison entre projets) : un repli littéral de `var()` — `var(--x, #fff)` — est
 * masqué EN ENTIER, replis compris, pas seulement le nom du token. Un tel
 * repli ne déclenche donc jamais cette règle, même si `#fff` y est écrit en
 * dur : c'est le choix documenté de la source portée
 * (`eslint-local-rules.js` d’un projet antérieur, « var() fallbacks … never trip this
 * rule »), pas un oubli de ce portage. Fermer ce trou demanderait de masquer
 * seulement le nom du jeton (`var(--x` sans son repli), hors périmètre de ce
 * correctif (BUG-049 visait le seul faux positif sur un color-mix entièrement
 * tokenisé).
 */
function masquerAppelsVar(texte) {
	let sortie = ''
	let i = 0
	while (i < texte.length) {
		if (texte.startsWith('var(', i)) {
			let profondeur = 1
			let j = i + 4
			while (j < texte.length && profondeur > 0) {
				if (texte[j] === '(') profondeur++
				else if (texte[j] === ')') profondeur--
				j++
			}
			i = j
			continue
		}
		sortie += texte[i]
		i++
	}
	return sortie
}

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/
const FONCTION_COULEUR_RE = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]/
/** Même liste que un projet antérieur (`eslint-local-rules.js`) — `transparent` en est exclu à dessein. */
const COULEUR_NOMMEE_RE =
	/\b(?:white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|cyan|magenta|brown|navy|teal|silver|maroon|olive|lime|aqua|fuchsia|indigo|violet|crimson|gold|coral|salmon|khaki|beige|ivory|azure|lavender|turquoise)\b/i

function porteUneCouleurLitterale(masque) {
	return HEX_RE.test(masque) || FONCTION_COULEUR_RE.test(masque) || COULEUR_NOMMEE_RE.test(masque)
}

export default {
	meta: {
		type: 'problem',
		docs: {
			description:
				'Interdit color-mix() avec une couleur littérale non masquée par var() (CA-TEC-1).',
		},
		messages: {
			litterale:
				'CA-TEC-1 — couleur littérale color-mix() interdite hors de src/styles/tokens/*.css. Consomme le token via var(--color-…) dans un module CSS.',
		},
		schema: [],
	},

	create(context) {
		function verifier(noeud, valeur) {
			if (typeof valeur !== 'string' || !PREFIXE_COLOR_MIX.test(valeur)) {
				return
			}
			if (porteUneCouleurLitterale(masquerAppelsVar(valeur))) {
				context.report({ node: noeud, messageId: 'litterale' })
			}
		}

		return {
			Literal(noeud) {
				verifier(noeud, noeud.value)
			},
			// Un gabarit sans expression (`` `color-mix(in oklch, var(--a) 50%, #fff)` ``)
			// reste un seul quasi — la même logique de masquage s'y applique telle quelle.
			TemplateLiteral(noeud) {
				verifier(noeud, noeud.quasis.map((quasi) => quasi.value.raw).join(''))
			},
		}
	},
}
