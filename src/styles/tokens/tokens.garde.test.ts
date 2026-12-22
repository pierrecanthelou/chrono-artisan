import fs from 'node:fs'
import path from 'node:path'

/**
 * CA-TEC-1 — garde de la couche de tokens.
 *
 * Deux instruments, un par langage :
 *  · côté `.ts`/`.tsx`, la règle ESLint `no-restricted-syntax` (voir
 *    `src/brain/tests/eslint-rules.test.ts`) ;
 *  · côté `.css`, ce fichier — il balaie tout le CSS du produit **hors**
 *    `src/styles/tokens/` et échoue sur le moindre littéral de couleur.
 *
 * Le critère visait Tailwind ; Tailwind est écarté (`docs/ROADMAP.md` décision 6),
 * et l'instrument a été reformulé au cadrage de `chronometre`. Ce sont donc ces deux
 * gardes-là qui mesurent CA-TEC-1 ici, et rien d'autre.
 *
 * Le balayage échoue aussi quand le glob est **vide** : un balayage qui ne trouve
 * aucun fichier passe au vert en ne mesurant rien, et c'est exactement le moment où
 * personne ne s'en aperçoit.
 */

const RACINE_SRC = path.resolve(__dirname, '..', '..')
const REPERTOIRE_TOKENS = path.join(RACINE_SRC, 'styles', 'tokens')

/**
 * Détecteurs de couleur littérale. Les notations modernes (`oklch`, `oklab`, `lab`,
 * `lch`, `hwb`, `color-mix`) comptent autant que les anciennes : une couleur écrite
 * en dur reste une couleur écrite en dur, quel que soit l'espace colorimétrique.
 */
const HEX = /#[0-9a-fA-F]{3,8}\b/g
/**
 * `color-mix` volontairement absent d'ici — BUG-049 : compter l'ouverture de
 * `color-mix(` sans lire son contenu refusait aussi `color-mix(in oklch,
 * var(--a) 50%, var(--b))`, deux jetons de token, aucune couleur en dur. Un
 * littéral genuinement écrit en dur À L'INTÉRIEUR d'un `color-mix()` (hex,
 * rgb()/hsl()/oklch() etc.) reste attrapé : ce balayage lit tout le texte CSS
 * sans se soucier de l'imbrication, `HEX`/`FONCTIONNEL` matchent donc encore ce
 * cas-là, sans ligne de plus. Écart assumé, pas fermé : ce détecteur ne connaît
 * aucune couleur NOMMÉE (`white`, `red`…) nulle part, pas seulement dans
 * `color-mix()` — même famille de trou que KR-007 (`CA-TEC-1 : detecteurs hex
 * .ts/.tsx et CSS ont des trous`), assumé pour la même raison : le fermer
 * demanderait de porter le masquage `var(...)` de
 * `eslint-rules/couleur-color-mix.js` dans ce balayage texte, hors périmètre
 * de ce correctif.
 */
const FONCTIONNEL = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/g

/** Les commentaires ne peignent rien : on les retire avant de mesurer. */
function sansCommentaires(css: string): string {
	return css.replace(/\/\*[\s\S]*?\*\//g, '')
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

const cssHorsTokens = fichiersCss(RACINE_SRC).filter(
	(chemin) => !chemin.startsWith(REPERTOIRE_TOKENS + path.sep),
)

function couleursLitterales(css: string): string[] {
	const nu = sansCommentaires(css)
	return [...(nu.match(HEX) ?? []), ...(nu.match(FONCTIONNEL) ?? [])]
}

describe('tokens — aucune couleur litterale hors tokens, glob non vide', () => {
	it('le balayage trouve au moins un fichier CSS hors de src/styles/tokens/', () => {
		// Sans cette assertion, le test ci-dessous passerait au vert sur une liste
		// vide — c'est-à-dire sans rien mesurer.
		expect(cssHorsTokens.length).toBeGreaterThan(0)
	})

	it.each(cssHorsTokens.map((chemin) => [path.relative(RACINE_SRC, chemin), chemin]))(
		'%s ne contient aucun hex ni fonction de couleur',
		(_relatif, chemin) => {
			expect(couleursLitterales(fs.readFileSync(chemin, 'utf8'))).toEqual([])
		},
	)

	it('le detecteur mord vraiment — sinon le vert ci-dessus ne prouve rien', () => {
		expect(couleursLitterales('.a { color: #123456 }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: #abc }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: #12345678 }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: rgba(1, 2, 3, 0.4) }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: hsl(10 20% 30%) }')).toHaveLength(1)
		// Notations modernes : le même défaut, écrit autrement.
		expect(couleursLitterales('.a { color: oklch(0.72 0.12 128) }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: lch(52% 70 40) }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: oklab(0.72 0.1 -0.05) }')).toHaveLength(1)
		expect(couleursLitterales('.a { color: hwb(120 30% 50%) }')).toHaveLength(1)
		// BUG-049 : color-mix() n'est plus compté sur sa seule ouverture -- deux
		// jetons de token, aucune couleur en dur, reste permis.
		expect(
			couleursLitterales('.a { color: color-mix(in oklch, var(--a) 50%, var(--b)) }'),
		).toEqual([])
		// Une vraie couleur en dur A L'INTERIEUR d'un color-mix() reste attrapee --
		// HEX/FONCTIONNEL balaient tout le texte sans se soucier de l'imbrication.
		expect(
			couleursLitterales('.a { color: color-mix(in oklch, var(--a) 50%, #fff) }'),
		).toHaveLength(1)
		expect(
			couleursLitterales('.a { background: #123456; border-color: rgb(1,2,3) }'),
		).toHaveLength(2)
		// La forme attendue passe, et une couleur en commentaire ne peint rien.
		expect(couleursLitterales('.a { color: var(--color-ink) }')).toEqual([])
		expect(couleursLitterales('/* lin #ECEBE4 */\n.a { color: var(--color-ground) }')).toEqual(
			[],
		)
	})
})

/**
 * CA-A11Y-1 sur le couple du bouton atténué.
 *
 * Les deux teintes sont lues **dans le fichier de tokens**, jamais recopiées ici :
 * une valeur recopiée ferait de ce test une tautologie. L'assertion porte sur le
 * rapport de contraste mesuré, et la valeur attendue vient du document de critères
 * — § 14, point ouvert nº 6 : « Nouvelle teinte #5C5844 sur #DCDACB, mesurée à
 * 5,09:1 — au-dessus du plancher 4,5:1 ». Éclaircir le libellé fait donc rougir ce
 * test, ce qui est le seul but.
 */
function valeurToken(nom: string): string {
	const css = fs.readFileSync(path.join(REPERTOIRE_TOKENS, 'couleurs.css'), 'utf8')
	const trouve = new RegExp(`${nom}\\s*:\\s*([^;]+);`).exec(sansCommentaires(css))
	if (trouve?.[1] === undefined) {
		throw new Error(`token ${nom} absent de src/styles/tokens/couleurs.css`)
	}
	return trouve[1].trim()
}

type Canaux = readonly [number, number, number]

/** Découpe un `#rgb` ou `#rrggbb` en ses trois octets. */
function canaux(hex: string): Canaux {
	const brut = hex.replace('#', '')
	const complet =
		brut.length === 3
			? brut
					.split('')
					.map((chiffre) => chiffre + chiffre)
					.join('')
			: brut
	return [
		Number.parseInt(complet.slice(0, 2), 16),
		Number.parseInt(complet.slice(2, 4), 16),
		Number.parseInt(complet.slice(4, 6), 16),
	]
}

/** Luminance relative WCAG 2.1. */
function luminance([rouge, vert, bleu]: Canaux): number {
	const lineaire = (octet: number) => {
		const c = octet / 255
		return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
	}
	return 0.2126 * lineaire(rouge) + 0.7152 * lineaire(vert) + 0.0722 * lineaire(bleu)
}

/**
 * Rapport de contraste WCAG. Prend des canaux et non des hexadécimaux : c'est ce qui
 * permet d'éprouver la formule sur du noir et du blanc sans écrire une seule couleur
 * littérale dans un `.ts` — la règle ESLint de CA-TEC-1 vaut aussi ici.
 */
function contraste(premier: Canaux, second: Canaux): number {
	const a = luminance(premier)
	const b = luminance(second)
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function contrasteTokens(nomTexte: string, nomFond: string): number {
	return contraste(canaux(valeurToken(nomTexte)), canaux(valeurToken(nomFond)))
}

const NOIR: Canaux = [0, 0, 0]
const BLANC: Canaux = [255, 255, 255]

describe('tokens — contraste du bouton attenue (doc de criteres § 14, point 6)', () => {
	it('le libelle du garde-fou tient le plancher 4,5:1 de CA-A11Y-1', () => {
		const rapport = contrasteTokens('--color-text-attenuated', '--color-attenuated-surface')
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		// Valeur tranchée au cadrage : 5,09:1. Elle vient du document de critères,
		// pas du code — éclaircir le libellé fait rougir cette ligne.
		expect(Number(rapport.toFixed(2))).toBe(5.09)
	})

	it('le libelle du garde-fou reste plus pale que le texte courant', () => {
		// § 14 point 6 : le bouton atténué doit rester visuellement plus pâle qu'une
		// surface active, sans descendre sous le plancher. Les deux à la fois.
		const courant = contrasteTokens('--color-ink', '--color-ground')
		const attenue = contrasteTokens('--color-text-attenuated', '--color-attenuated-surface')
		expect(courant).toBeGreaterThanOrEqual(4.5)
		expect(attenue).toBeLessThan(courant)
	})

	// La paire atténuée porte du TEXTE depuis it10 (`--text-15` de
	// `.carteAttenteAutre`, puis `.carteCompactePause` à it12), et l'anneau de
	// focus de la croix de fermeture depuis it14 (BUG-090) : elle tient donc le
	// plancher de CA-A11Y-1, pas seulement celui d'un élément non textuel.
	//
	// Posée à la revue de PR d'it14, 2e tour : la parade de BUG-090 s'appuyait
	// sur « les deux contrastes sont déjà épinglés » — l'un l'était (le blanc sur
	// primaire, juste en dessous), l'autre pas. Une mitigation qui cite une garde
	// inexistante est une mitigation qui n'existe pas.
	it('l encre sur la surface attenuee tient le plancher — texte et anneau de focus', () => {
		const rapport = contrasteTokens('--color-ink', '--color-attenuated-surface')
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		// Épinglée à la valeur, comme les autres ratios de ce fichier : assombrir
		// la surface ou éclaircir l'encre fait rougir cette ligne.
		expect(Number(rapport.toFixed(2))).toBe(6.77)
	})

	it('le texte porte par les aplats d action tient aussi le plancher', () => {
		// § 9 : « Primaire — Blanc — 4,6:1 » et « Secondaire — Kaki très foncé — 6,1:1 ».
		expect(
			contrasteTokens('--color-text-on-primary', '--color-primary'),
		).toBeGreaterThanOrEqual(4.5)
		expect(
			contrasteTokens('--color-text-on-secondary', '--color-secondary'),
		).toBeGreaterThanOrEqual(4.5)
	})

	it('le calcul de contraste est juste — noir sur blanc vaut 21:1', () => {
		expect(Number(contraste(NOIR, BLANC).toFixed(2))).toBe(21)
		expect(Number(contraste(BLANC, BLANC).toFixed(2))).toBe(1)
	})
})

/**
 * `rgba()` n'est pas un `#rrggbb` : `canaux()` ne le parse pas, d'où le petit
 * alpha-blend ci-dessous — utilisé par les compositions de voile translucide
 * du fichier (`--color-pill-on-primary`, `--color-scrim`, `--color-scrim-menu`).
 */
function canauxRgba(valeur: string): { readonly canaux: Canaux; readonly alpha: number } {
	const trouve = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
		valeur,
	)
	if (trouve === null) {
		throw new Error(`valeur rgba illisible : ${valeur}`)
	}
	const [, r, v, b, a] = trouve
	if (r === undefined || v === undefined || b === undefined) {
		throw new Error(`valeur rgba illisible : ${valeur}`)
	}
	return {
		canaux: [Number(r), Number(v), Number(b)],
		alpha: a === undefined ? 1 : Number(a),
	}
}

/** Compose une couche translucide (rgba) sur un fond opaque — alpha blending simple. */
function composite(
	dessus: { readonly canaux: Canaux; readonly alpha: number },
	dessous: Canaux,
): Canaux {
	const [r1, v1, b1] = dessus.canaux
	const [r2, v2, b2] = dessous
	const a = dessus.alpha
	return [r1 * a + r2 * (1 - a), v1 * a + v2 * (1 - a), b1 * a + b2 * (1 - a)]
}

describe('tokens — contraste de la pilule autreActif sur --color-secondary (it10, retour utilisateur 2026-08-18)', () => {
	it('--color-text-on-secondary sur --color-pill-on-primary composee sur --color-secondary tient 4,5:1', () => {
		// HeroEmptyAction.module.css (.pilule, gabarit autreActif) réemploie
		// --color-pill-on-primary (voile déjà existant, jamais un nouveau token)
		// sur le fond --color-secondary (gold) au lieu de --color-primary : sa
		// propre composition, jamais une hypothèse recopiée de l'aplat lime.
		const fondPille = composite(
			canauxRgba(valeurToken('--color-pill-on-primary')),
			canaux(valeurToken('--color-secondary')),
		)
		const rapport = contraste(canaux(valeurToken('--color-text-on-secondary')), fondPille)
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		// Épinglé à la valeur mesurée (même discipline que les autres ratios de ce
		// fichier, ex. 5,09/4,93/4,72) — un `>=4.5` seul ne rougirait pas si le
		// token dérivait vers le plancher.
		expect(Number(rapport.toFixed(2))).toBe(4.86)
	})

	it('le voile coute du contraste ici, contrairement au cas CA-FIN-6 — mesure, pas supposition', () => {
		// Sur --color-ink (sombre), le voile de --color-pill-on-primary assombrit
		// un fond déjà sombre et REMONTE le contraste (voir plus haut, « la
		// pastille de pourcentage… »). Sur --color-secondary (clair), c'est
		// l'inverse : le voile sombre un fond clair et COÛTE du contraste — l'or
		// nu tient 6,09:1, la pilule 4,86:1. Le plancher 4,5:1 tient quand même,
		// mais avec une marge nettement plus étroite (0,36 point) : à surveiller
		// si --color-secondary ou --color-pill-on-primary bouge un jour.
		const or = canaux(valeurToken('--color-secondary'))
		const texte = canaux(valeurToken('--color-text-on-secondary'))
		const fondPille = composite(canauxRgba(valeurToken('--color-pill-on-primary')), or)
		const contrasteOrNu = contraste(texte, or)
		const contrastePille = contraste(texte, fondPille)
		expect(contrastePille).toBeGreaterThanOrEqual(4.5)
		expect(contrastePille).toBeLessThan(contrasteOrNu)
		expect(Number(contrasteOrNu.toFixed(2))).toBe(6.09)
	})
})

/**
 * CA-FIN-6 — bandeau de taux horaire, ses deux états, ses trois compositions.
 *
 * Le bandeau bascule d'aplat selon que le taux est au-dessus ou en dessous du SMIC
 * de référence (spec consolidée § 1.5, l.77 : « vert si Rentabilité ≥ SMIC de
 * référence, rouge sinon »), et porte le MÊME texte dans les deux cas
 * (`--color-text-on-ink`). Trois textes s'y posent : le chiffre (44 px), le
 * micro-libellé en capitales (10 px) et la pastille de pourcentage (13 px, sur un
 * voile `--color-pill-on-primary`). Les trois sont porteurs d'information, donc
 * les trois sont soumis au plancher 4,5:1 de CA-A11Y-1 — le seuil « grand texte »
 * de 3:1 n'est pas invoqué, y compris pour le chiffre de 44 px : il ne coûte rien
 * de le tenir, et un seul plancher pour tout le bandeau ne peut pas se
 * désaccorder.
 *
 * Aucune valeur hexadécimale n'est recopiée ici : tout est relu dans le fichier de
 * tokens, et la valeur d'`--color-alert-strong` est vérifiée comme **dérivée** de
 * `--color-alert` (assombrissement de 20 % par canal), pas comme une teinte tombée
 * du ciel. Décision et ratio : doc de critères § 14, point ouvert nº 7.
 */
describe('tokens — contraste du bandeau de taux horaire (CA-FIN-6, doc de criteres § 14, point 7)', () => {
	const FACTEUR_ASSOMBRISSEMENT = 0.8

	it('--color-alert-strong est --color-alert assombri de 20 pour cent par canal', () => {
		// La teinte n'est pas choisie au jugé : c'est l'orange flamme de la § 9,
		// assombri juste assez pour tenir le plancher. Reteindre l'alerte de base
		// sans reteindre celle-ci fait rougir cette ligne.
		const flamme = canaux(valeurToken('--color-alert'))
		const forte = canaux(valeurToken('--color-alert-strong'))
		expect(forte).toEqual(flamme.map((canal) => Math.round(canal * FACTEUR_ASSOMBRISSEMENT)))
	})

	it('le texte du bandeau tient 4,5:1 sur les DEUX aplats, au-dessus comme en dessous du SMIC', () => {
		// Au-dessus du SMIC : aplat de donnée neutre (§ 9, ligne « Texte »).
		const auDessus = contrasteTokens('--color-text-on-ink', '--color-ink')
		expect(auDessus).toBeGreaterThanOrEqual(4.5)

		// En dessous : l'alerte forte. 4,72:1 — au-dessus du plancher, et c'est la
		// valeur tranchée au point ouvert nº 7.
		const enDessous = contrasteTokens('--color-text-on-ink', '--color-alert-strong')
		expect(enDessous).toBeGreaterThanOrEqual(4.5)
		expect(Number(enDessous.toFixed(2))).toBe(4.72)
	})

	it('la pastille de pourcentage tient 4,5:1 sur les deux aplats, voile compose', () => {
		// La pastille pose `--color-pill-on-primary` (voile sombre) sur l'aplat du
		// bandeau : c'est la surface COMPOSÉE qui compte, jamais l'aplat nu. Le voile
		// assombrit dans les deux cas (§ 9, ligne « Voiles ») — donc il ne peut que
		// remonter le contraste d'un texte clair, mais on le calcule quand même
		// plutôt que de le supposer.
		const voile = canauxRgba(valeurToken('--color-pill-on-primary'))
		const texte = canaux(valeurToken('--color-text-on-ink'))

		for (const nomAplat of ['--color-ink', '--color-alert-strong'] as const) {
			const aplat = canaux(valeurToken(nomAplat))
			const fondPastille = composite(voile, aplat)
			expect(contraste(texte, fondPastille)).toBeGreaterThanOrEqual(4.5)
			// Le voile assombrit, il n'éclaircit pas : sans ça, il dégraderait le
			// contraste du texte qu'il porte au lieu de l'améliorer.
			expect(contraste(texte, fondPastille)).toBeGreaterThanOrEqual(contraste(texte, aplat))
		}
	})

	it('l alerte brute ne tient PAS le plancher — c est la raison d etre du token fort', () => {
		// Sans cette assertion, rien ne dirait pourquoi `--color-alert-strong`
		// existe, et quelqu'un rebrancherait le bandeau sur `--color-alert` en toute
		// bonne foi. 3,17:1, mesuré : sous le plancher, et sous le seuil « grand
		// texte » de 3:1 il ne passerait que de justesse, pour le seul chiffre.
		const brute = contrasteTokens('--color-text-on-ink', '--color-alert')
		expect(brute).toBeLessThan(4.5)
		expect(Number(brute.toFixed(2))).toBe(3.17)
		// Et l'alerte forte fait bien mieux que l'alerte brute : la dérivation va
		// dans le bon sens.
		expect(contrasteTokens('--color-text-on-ink', '--color-alert-strong')).toBeGreaterThan(
			brute,
		)
	})
})

/**
 * CA-A11Y-1 sur le CTA destructif de `DialogueConfirmation` (cloture it5, KR-020).
 *
 * L'itération 2 a posé `ton='destructif'` et son CSS sans qu'aucun écran ne le
 * rende : le couple texte/aplat n'avait donc jamais été mesuré pour de bon, et il
 * ne tenait pas. Le point ouvert nº 7 du doc de critères § 14 avait explicitement
 * réservé cette mesure « à l'itération qui en pose un » ; le point nº 8 l'a
 * constatée (3,31:1) et renvoyée au raffinage de l'itération 5, qui a tranché pour
 * l'alerte forte sous le CTA plutôt qu'un texte foncé sur l'alerte brute.
 *
 * Deux surfaces distinctes, deux planchers distincts, et c'est tout l'objet de ce
 * bloc : le **CTA** porte un libellé de 15 px sur un aplat plein — texte courant,
 * plancher 4,5:1 ; le **titre** est du 26 px semibold — grand texte, plancher 3:1,
 * qu'il tenait déjà. Les fusionner ferait reteindre un titre sans raison, ou
 * relâcher un bouton avec.
 *
 * Aucun ratio n'est recopié depuis le CSS : les deux se calculent sur les tokens
 * relus dans `couleurs.css`.
 */
describe('tokens — contraste du CTA destructif du dialogue (KR-020, doc de criteres § 14, point 8)', () => {
	it('le CTA destructif tient le plancher 4,5:1 sur --color-alert-strong', () => {
		const rapport = contrasteTokens('--color-text-on-alert', '--color-alert-strong')
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		// 4,93:1 — la valeur tranchée au raffinage it5 (plan §3). Éclaircir l'aplat
		// fort, ou rebrancher le CTA sur l'alerte brute, fait rougir cette ligne.
		expect(Number(rapport.toFixed(2))).toBe(4.93)
	})

	it('l alerte brute ne tient PAS le plancher sous ce texte — la raison du changement', () => {
		// Sans cette assertion, rien ne dirait pourquoi le CTA a quitté
		// `--color-alert`, et quelqu'un l'y remettrait en toute bonne foi pour
		// « harmoniser » avec le titre. 3,31:1, mesuré — exactement le chiffre du
		// point ouvert nº 8.
		const brute = contrasteTokens('--color-text-on-alert', '--color-alert')
		expect(brute).toBeLessThan(4.5)
		expect(Number(brute.toFixed(2))).toBe(3.31)
		expect(contrasteTokens('--color-text-on-alert', '--color-alert-strong')).toBeGreaterThan(
			brute,
		)
	})

	it('le titre destructif reste sur l alerte brute et tient son plancher de grand texte', () => {
		// Le titre se pose sur le panneau du dialogue, `--color-surface` — jamais sur
		// le fond d'écran. 26 px semibold : plancher 3:1 (CA-A11Y-1, « 3:1 pour le
		// grand texte »), tenu à 3,31:1. C'est ce qui justifie de ne PAS l'avoir
		// reteint avec le CTA ; si la teinte d'alerte s'éclaircissait, cette ligne
		// rougirait la première.
		const titre = contrasteTokens('--color-alert', '--color-surface')
		expect(titre).toBeGreaterThanOrEqual(3)
		expect(titre).toBeLessThan(4.5)
	})

	/**
	 * Bouton de ligne Supprimer (`brain/components/BoutonActionDangereuse.module.css`,
	 * `.tonDestructif` sur fond `.bouton` — texte ET bordure `--color-alert-strong` sur
	 * `--color-surface`) — même token, même décision que le CTA ci-dessus
	 * (cloture-it5.plan.md §3/§8 désaccord 6). Sans cette assertion, le ratio du
	 * bouton de ligne ne tient QUE parce que `--color-text-on-alert` et
	 * `--color-surface` valent toutes deux #ffffff par coïncidence non épinglée :
	 * l'un des deux tokens dérive (thème sombre à venir, CLAUDE.md) et ce bouton
	 * romprait CA-A11Y-1 en silence, sans qu'aucun test ne le voie.
	 */
	it('le bouton de ligne Supprimer tient le plancher 4,5:1 sur --color-surface', () => {
		const rapport = contrasteTokens('--color-alert-strong', '--color-surface')
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		expect(Number(rapport.toFixed(2))).toBe(4.93)
	})
})

/**
 * CTA secondaire vert (Reprendre/Archiver, retour utilisateur 2026-08-16) —
 * `BoutonActionDangereuse.tonPrimaire` et le dessin dupliqué de
 * `BlocReprendreSeance.module.css` posent désormais texte ET bordure en
 * `--color-primary` sur `--color-surface`, remplaçant le contour neutre du
 * canonique (écart assumé, pas une lecture erronée du rendu). Sans cette
 * assertion, le ratio ne tiendrait que par coïncidence non épinglée entre ces
 * deux tokens — même raison d'être que le test Supprimer ci-dessus.
 */
describe('tokens — contraste du CTA secondaire vert (retour utilisateur 2026-08-16)', () => {
	it('le CTA secondaire vert tient le plancher 4,5:1 sur --color-surface', () => {
		const rapport = contrasteTokens('--color-primary', '--color-surface')
		expect(rapport).toBeGreaterThanOrEqual(4.5)
		expect(Number(rapport.toFixed(2))).toBe(4.64)
	})
})

/**
 * `--color-ink-placeholder` (retour utilisateur, 2026-08-12, quatrième et
 * dernière teinte retenue) — placeholder de `ReferenceField` et de
 * `.saisiePrix` (cloture), tous deux posés sur `--color-surface`. Les trois
 * essais précédents (deux tons de `--color-ink`, puis `--color-attenuated-
 * surface` assombri de 50 %) sont écartés : l'utilisatrice a demandé
 * `--color-attenuated-surface` **tel quel**, en connaissance de cause du
 * coût — 1,41:1, sous le plancher 4,5:1 de CA-A11Y-1 — après qu'on lui a
 * chiffré ce coût explicitement. C'est la SEULE paire texte/fond du dépôt qui
 * ne tient pas CA-A11Y-1 : les assertions ci-dessous n'en cachent rien —
 * elles pincent le ratio réel (sous le plancher) plutôt que de supprimer le
 * bloc, pour qu'un futur lecteur trouve un refus assumé, jamais un défaut
 * oublié.
 */
describe('tokens — placeholder des champs de saisie, exception assumee (retour utilisateur 2026-08-12)', () => {
	it('--color-ink-placeholder reprend --color-attenuated-surface a l identique', () => {
		// Pas une dérivation : la même valeur. Reteindre l'un sans l'autre fait
		// rougir cette ligne — c'est la seule garde qui reste possible ici, vu que
		// le plancher de contraste est délibérément hors jeu (voir ci-dessous).
		expect(valeurToken('--color-ink-placeholder')).toBe(
			valeurToken('--color-attenuated-surface'),
		)
	})

	it('le placeholder NE TIENT PAS le plancher 4,5:1 — exception assumee, pas un defaut', () => {
		// Chiffré et présenté à l'utilisatrice avant qu'elle ne tranche : « je me
		// fiche des aspects d'accessibilité ». Si ce ratio remonte un jour au-dessus
		// de 4,5, quelqu'un a réintroduit de l'accessibilité par accident — pas la
		// direction dans laquelle cette ligne doit jamais rougir.
		const rapport = contrasteTokens('--color-ink-placeholder', '--color-surface')
		expect(rapport).toBeLessThan(4.5)
		expect(Number(rapport.toFixed(2))).toBe(1.41)
	})

	it('le placeholder reste plus pale que le texte reellement saisi — c est le seul motif qui demeure', () => {
		// Même garde que le bloc « atténué » plus haut, seule propriété qui survit
		// à l'abandon du plancher : un exemple ne doit jamais redevenir aussi
		// visible que ce que l'utilisatrice tape, même hors de CA-A11Y-1.
		const placeholder = contrasteTokens('--color-ink-placeholder', '--color-surface')
		const texteReel = contrasteTokens('--color-ink', '--color-surface')
		expect(placeholder).toBeLessThan(texteReel)
	})
})

/**
 * `--color-scrim` (cloture it2) — voile du dialogue de confirmation
 * (`brain/components/DialogueConfirmation`).
 *
 * Épinglé comme **dérivation** de `--color-ink`, exactement comme
 * `--color-alert-strong` l'est de `--color-alert` : une `rgba()` recopiée à la
 * main dans le fichier de tokens a l'air sourcée et ne l'est pas — elle cesse
 * silencieusement de suivre la teinte d'encre le jour où celle-ci change. Ici,
 * reteindre `--color-ink` sans reteindre le voile fait rougir la première
 * assertion.
 *
 * Source de la valeur : `project/Atelier Artisan.dc.html` l.594,
 * `background:rgba(73,70,50,.5)` — c'est-à-dire les canaux de `--color-ink`
 * (#494632) à 50 % d'opacité. Le prototype fait foi sur le rendu, jamais sur un
 * nombre métier ; une opacité de voile n'est pas une valeur métier, et elle est
 * de toute façon vérifiée ici comme dérivée, pas recopiée.
 */
describe('tokens — voile du dialogue de confirmation (--color-scrim, cloture it2)', () => {
	const OPACITE_VOILE = 0.5

	it('--color-scrim est --color-ink a 50 pour cent d opacite', () => {
		const voile = canauxRgba(valeurToken('--color-scrim'))
		expect(voile.canaux).toEqual(canaux(valeurToken('--color-ink')))
		expect(voile.alpha).toBe(OPACITE_VOILE)
	})

	it('le voile assombrit le fond qu il couvre — jamais l inverse (§ 9, ligne Voiles)', () => {
		// « Un voile posé sur une surface teintée doit l'assombrir, jamais
		// l'éclaircir » : c'est LA propriété d'un scrim, et elle se calcule sur la
		// couleur composée plutôt qu'elle ne se suppose. Le fond d'écran est la
		// surface la plus claire du produit — si le voile l'assombrit, il assombrit
		// tout le reste.
		const fond = canaux(valeurToken('--color-ground'))
		const voile = composite(canauxRgba(valeurToken('--color-scrim')), fond)
		expect(luminance(voile)).toBeLessThan(luminance(fond))
	})

	it('le voile est distinct du filet de bordure — deux roles, deux opacites', () => {
		// Même teinte de base, trois opacités : .14 le séparateur, .22 la bordure,
		// .5 le voile. Les fusionner ferait d'un filet un voile le jour où l'un
		// des deux bouge.
		expect(canauxRgba(valeurToken('--color-scrim')).alpha).toBeGreaterThan(
			canauxRgba(valeurToken('--color-border')).alpha,
		)
	})
})

/**
 * `--color-scrim-menu` (production it1) — voile du tiroir de menu
 * (`brain/components/MenuPrincipal`).
 *
 * Même garde que `--color-scrim`, et pour la même raison : une `rgba()` recopiée à
 * la main a l'air sourcée et ne l'est pas — elle cesse silencieusement de suivre la
 * teinte d'encre le jour où celle-ci change.
 *
 * Source de la valeur : `project/Atelier Artisan.dc.html` l.572,
 * `background:rgba(73,70,50,.45)` — les canaux de `--color-ink` (#494632) à 45 %
 * d'opacité. Le prototype fait foi sur le rendu, jamais sur un nombre métier.
 */
describe('tokens — voile du tiroir de menu (--color-scrim-menu, production it1)', () => {
	const OPACITE_VOILE_MENU = 0.45

	it('--color-scrim-menu est --color-ink a 45 pour cent d opacite', () => {
		const voile = canauxRgba(valeurToken('--color-scrim-menu'))
		expect(voile.canaux).toEqual(canaux(valeurToken('--color-ink')))
		expect(voile.alpha).toBe(OPACITE_VOILE_MENU)
	})

	it('le voile de menu assombrit le fond qu il couvre — jamais l inverse (§ 9, ligne Voiles)', () => {
		// LA propriété d'un scrim, calculée sur la couleur composée plutôt que
		// supposée. Le fond d'écran est la surface la plus claire du produit : si le
		// voile l'assombrit, il assombrit tout le reste.
		const fond = canaux(valeurToken('--color-ground'))
		const voile = composite(canauxRgba(valeurToken('--color-scrim-menu')), fond)
		expect(luminance(voile)).toBeLessThan(luminance(fond))
	})

	it('il est DISTINCT du voile de dialogue — deux profondeurs, jamais un alias', () => {
		// Le menu se pose plus bas dans la pile que le dialogue de confirmation
		// (canonique l.572 contre l.594-595), et le canonique leur donne deux
		// opacités. Les aliaser ferait bouger la profondeur du dialogue le jour où
		// celle du menu change — et rien ne le dirait, les deux étant la même teinte.
		const menu = canauxRgba(valeurToken('--color-scrim-menu'))
		const dialogue = canauxRgba(valeurToken('--color-scrim'))
		expect(menu.canaux).toEqual(dialogue.canaux)
		expect(menu.alpha).toBeLessThan(dialogue.alpha)
		// Et il reste bien un voile, pas un filet : plus opaque que la bordure.
		expect(menu.alpha).toBeGreaterThan(canauxRgba(valeurToken('--color-border')).alpha)
	})
})

/**
 * `--color-segment-selected-surface` (creneaux it1) — aplat du segment
 * sélectionné de `brain/components/ControleSegmente`.
 *
 * Décision : doc de critères § 14, point ouvert nº 2, l.294-296 — « Décision :
 * utiliser la teinte #33202A pour les contrôles segmentés », répercutée § 9 l.176.
 * Le design canonique pose l'orange doré (l.866) ; l'écart est **assumé**, le
 * prototype ne fait jamais foi contre un arbitrage écrit en amont.
 *
 * DEUX couples de contraste, distincts et tous deux mesurés — l'aplat porte un
 * texte ET reçoit un anneau de focus, et avec `appearance` masqué l'anneau naît
 * sur un frère plutôt que sur l'entrée : sa lisibilité SUR CET APLAT est un second
 * appariement, jamais une conséquence du premier.
 */
describe('tokens — segment selectionne du controle segmente (doc de criteres § 14, point 2)', () => {
	/** CA-A11Y-1 : 4,5:1 pour le texte courant, 3:1 pour un composant d'interface. */
	const PLANCHER_TEXTE_COURANT = 4.5
	const PLANCHER_COMPOSANT_UI = 3

	it('le libelle du segment selectionne tient largement le plancher 4,5:1', () => {
		const rapport = contrasteTokens('--color-text-on-ink', '--color-segment-selected-surface')
		expect(rapport).toBeGreaterThanOrEqual(PLANCHER_TEXTE_COURANT)
		// 14,55:1 — épinglé à la valeur mesurée, comme les autres ratios du fichier :
		// un `>=4,5` seul ne rougirait pas si l'aplat dérivait vers le plancher.
		expect(Number(rapport.toFixed(2))).toBe(14.55)
	})

	it('l anneau de focus tient le plancher 3:1 sur ce meme aplat — marge faible, epinglee', () => {
		// L'anneau est reporté sur le `<span>` frère (`input:focus-visible + span`),
		// donc il se compose sur l'aplat SÉLECTIONNÉ, pas sur le fond d'écran. C'est
		// un composant d'interface : plancher 3:1, tenu à 3,27:1 — 0,27 point de
		// marge, la plus étroite du dépôt. Reteindre `--color-primary` d'un cran
		// suffirait à la perdre, et rien d'autre ne le verrait.
		const rapport = contrasteTokens('--color-primary', '--color-segment-selected-surface')
		expect(rapport).toBeGreaterThanOrEqual(PLANCHER_COMPOSANT_UI)
		expect(Number(rapport.toFixed(2))).toBe(3.27)
	})

	it('reste un token PROPRE, jamais un alias de --color-data-autre', () => {
		// Les deux valent les mêmes octets, et c'est exactement le piège : rôle de
		// chrome interactif ici, palette de données là-bas — la coexistence même que
		// le point ouvert nº 2 a tranchée. Écrire l'un en `var(--color-data-autre)`
		// ferait reteindre les graphiques le jour où le contrôle change, sans une
		// ligne pour le dire. Même précédent que `--color-scrim-menu`.
		const segment = valeurToken('--color-segment-selected-surface')
		expect(segment).not.toMatch(/var\(/)
		expect(segment).toBe(valeurToken('--color-data-autre'))
	})

	it('le segment selectionne se distingue franchement du segment au repos', () => {
		// « Un seul actif » (CA-FRM-4) doit se voir sans lire le texte : l'aplat
		// sélectionné et l'aplat au repos (--color-surface) sont deux surfaces, pas
		// deux nuances. Mesuré, pas supposé.
		const ecart = contrasteTokens('--color-segment-selected-surface', '--color-surface')
		expect(ecart).toBeGreaterThanOrEqual(PLANCHER_TEXTE_COURANT)
	})
})

/**
 * `--color-tag-surface` (creneaux it1) — aplat de la pastille de type sur une
 * ligne de créneau (`features/creneaux/components/LigneCreneau`, lot écrans).
 *
 * Source de la valeur : `project/Atelier Artisan.dc.html` l.913, où le ternaire est
 * littéralement identique pour Marché et Boutique — donc UN seul token. Valeur de
 * rendu, jamais valeur métier.
 *
 * Le texte de la pastille est UNIQUE — `--color-ink` pour les deux types.
 *
 * Le canonique peint pourtant Marché en `#5F6E03` (l.914). Écarté sur arbitrage de
 * l'utilisatrice (2026-08-20, `creneaux` it1) : cette teinte n'y encode pas une
 * catégorie mais un ÉTAT. Le canonique emploie la MÊME paire `#5F6E03`/`#494632`,
 * dans la MÊME forme de ternaire, pour le jour courant du calendrier (l.1083,
 * `d.today ? '#5F6E03' : '#494632'`) ; et `--color-primary-strong` est documenté
 * ici même comme une teinte de micro-libellé posé SUR LE FOND, pas sur un aplat.
 * Elle valait en prime 4,26:1 sur cet aplat, sous le plancher de CA-A11Y-1, pour
 * un texte de 10 px en capitales — donc du texte courant au sens du critère.
 *
 * La distinction Marché / Boutique est portée par le MOT. Ce bloc garde qu'aucune
 * reteinte de la pastille ne repasse sous le plancher sans être re-mesurée.
 */
describe('tokens — aplat de la pastille de type (canonique l.913, CA-LST-1)', () => {
	const PLANCHER_TEXTE_COURANT = 4.5

	it('le texte de pastille tient le plancher 4,5:1 sur son aplat, pour les DEUX types', () => {
		const rapport = contrasteTokens('--color-ink', '--color-tag-surface')
		expect(rapport).toBeGreaterThanOrEqual(PLANCHER_TEXTE_COURANT)
		expect(Number(rapport.toFixed(2))).toBe(7.18)
	})

	it('la teinte d etat du canonique reste sous le plancher — motif de son ecartement', () => {
		// Épinglé pour que le motif de l'arbitrage reste mesurable, et non pour
		// garder la teinte : si quelqu'un remettait `--color-primary-strong` sur la
		// pastille, il rouvrirait un écart d'accessibilité que ce chiffre nomme.
		const teinteEtat = contrasteTokens('--color-primary-strong', '--color-tag-surface')
		expect(Number(teinteEtat.toFixed(2))).toBe(4.26)
		expect(teinteEtat).toBeLessThan(PLANCHER_TEXTE_COURANT)
		expect(teinteEtat).toBeLessThan(contrasteTokens('--color-ink', '--color-tag-surface'))
	})

	it('l aplat de pastille se distingue de la surface de la ligne qui le porte', () => {
		// Une pastille qui ne se détache pas de la carte blanche n'est plus une
		// pastille : le type ne se lirait qu'au mot, jamais à la forme. Ce n'est pas
		// un couple texte/fond — aucun plancher de CA-A11Y-1 ne s'y applique — mais
		// une dérive vers 1:1 doit rougir.
		const surCarte = contrasteTokens('--color-tag-surface', '--color-surface')
		expect(surCarte).toBeGreaterThan(1.2)
		expect(Number(surCarte.toFixed(2))).toBe(1.33)
	})
})

/**
 * Une `<meta name="theme-color">` et `theme_color`/`background_color` du
 * manifeste ne peuvent pas consommer une variable CSS (contrainte de format,
 * documentée dans `index.html` et `public/manifest.webmanifest`) : leur valeur
 * y est donc recopiée en littéral. Sans garde, cette copie peut diverger en
 * silence le jour où un token change — ce test compare les deux littéraux aux
 * tokens dont ils sont censés être la copie.
 */
describe('tokens — la couleur de theme dupliquee dans index.html et le manifeste reste alignee sur les tokens', () => {
	const RACINE_DEPOT = path.resolve(__dirname, '..', '..', '..')

	it('index.html porte la meme valeur que --color-primary pour theme-color', () => {
		const html = fs.readFileSync(path.join(RACINE_DEPOT, 'index.html'), 'utf8')
		const trouve = /<meta\s+name="theme-color"\s+content="([^"]+)"/.exec(html)
		expect(trouve?.[1]).toBe(valeurToken('--color-primary'))
	})

	it('le manifeste porte les memes valeurs que les tokens pour theme_color et background_color', () => {
		const manifeste = JSON.parse(
			fs.readFileSync(path.join(RACINE_DEPOT, 'public', 'manifest.webmanifest'), 'utf8'),
		) as { theme_color: string; background_color: string }
		expect(manifeste.theme_color).toBe(valeurToken('--color-primary'))
		expect(manifeste.background_color).toBe(valeurToken('--color-ground'))
	})
})

/**
 * Échelle d'empilement (`--z-popover`, `--z-dialogue`) et ombre du panneau ancré
 * (`--shadow-popover`) — autocompletion-reference it1, KR-060.
 *
 * Ce qui s'asserte ici est **un ordre**, jamais trois chiffres : le dialogue de
 * confirmation passe devant le panneau ancré, qui passe devant le tiroir de menu.
 * Épingler `50` et `60` en dur ferait de ces tests une recopie du fichier de
 * tokens — verte quoi qu'il arrive, y compris le jour où quelqu'un intervertit les
 * deux. Les valeurs de `MenuPrincipal` sont lues dans son module CSS pour la même
 * raison.
 *
 * jsdom ne calcule aucune mise en page et ne compose aucun contexte d'empilement :
 * l'empilement RÉEL (le dialogue passe-t-il devant le panneau ?) et le clip réel
 * (le panneau sort-il de l'`overflow: hidden` de `CoquilleEcran` ?) restent une
 * porte humaine sur téléphone. Ce fichier vérifie l'arithmétique des tokens, ce qui
 * est tout ce qui est vérifiable ici — et il ne faut jamais lire son vert comme la
 * preuve du reste.
 */
const CHEMIN_DIMENSIONS = path.join(REPERTOIRE_TOKENS, 'dimensions.css')

function valeurTokenDimension(nom: string): string {
	const css = sansCommentaires(fs.readFileSync(CHEMIN_DIMENSIONS, 'utf8'))
	const trouve = new RegExp(`${nom}\\s*:\\s*([^;]+);`).exec(css)
	if (trouve?.[1] === undefined) {
		throw new Error(`token ${nom} absent de src/styles/tokens/dimensions.css`)
	}
	return trouve[1].trim()
}

function lireModuleCss(...segments: readonly string[]): string {
	return sansCommentaires(fs.readFileSync(path.join(RACINE_SRC, ...segments), 'utf8'))
}

/** Corps de la règle d'une classe de module CSS, commentaires déjà retirés. */
function corpsRegle(css: string, classe: string): string {
	const trouve = new RegExp(`\\.${classe}\\s*\\{([^}]*)\\}`).exec(css)
	if (trouve?.[1] === undefined) {
		throw new Error(`règle .${classe} introuvable`)
	}
	return trouve[1]
}

/** Un `z-index` dont la valeur commence par un chiffre — donc pas un `var(--…)`. */
const Z_INDEX_EN_DUR = /z-index\s*:\s*\d/

describe('tokens — echelle d empilement (--z-popover / --z-dialogue, autocompletion-reference it1)', () => {
	const zPopover = Number(valeurTokenDimension('--z-popover'))
	const zDialogue = Number(valeurTokenDimension('--z-dialogue'))

	it('le dialogue de confirmation passe TOUJOURS devant le panneau ancre (BUG-048)', () => {
		// Le seul invariant maintenu du § 8 désaccord 13 du plan d'itération. Un
		// panneau ancré qui recouvrirait « veux-tu vraiment supprimer » est le défaut
		// que ce couple de tokens existe pour empêcher.
		expect(Number.isFinite(zPopover)).toBe(true)
		expect(Number.isFinite(zDialogue)).toBe(true)
		expect(zDialogue).toBeGreaterThan(zPopover)
	})

	it('le panneau ancre passe devant le tiroir de menu et son voile', () => {
		// Les deux valeurs de MenuPrincipal sont LUES, jamais recopiées : le jour où
		// le tiroir monte dans la pile, c'est ici que ça rougit.
		const menu = lireModuleCss('brain', 'components', 'MenuPrincipal.module.css')
		const empilementsMenu = [...menu.matchAll(/z-index\s*:\s*(\d+)/g)].map((trouve) =>
			Number(trouve[1]),
		)
		expect(empilementsMenu.length).toBeGreaterThan(0)
		expect(zPopover).toBeGreaterThan(Math.max(...empilementsMenu))
	})

	it('le voile ET le panneau du dialogue portent le token, aucun ne reste sans z-index', () => {
		// Les deux surfaces sont en `position: fixed` : poser le token sur une seule
		// laisserait l'autre au bon vouloir de l'ordre d'insertion dans `body`.
		const dialogue = lireModuleCss('brain', 'components', 'DialogueConfirmation.module.css')
		expect(corpsRegle(dialogue, 'voile')).toMatch(/z-index:\s*var\(--z-dialogue\)/)
		expect(corpsRegle(dialogue, 'panneau')).toMatch(/z-index:\s*var\(--z-dialogue\)/)
	})

	it('les deux modules du lot consomment les tokens, aucune valeur d empilement en dur (CA-TEC-1)', () => {
		for (const fichier of ['ReferenceField.module.css', 'DialogueConfirmation.module.css']) {
			expect(lireModuleCss('brain', 'components', fichier)).not.toMatch(Z_INDEX_EN_DUR)
		}
		// Le détecteur mord vraiment — sinon le vert ci-dessus ne prouve rien.
		expect(Z_INDEX_EN_DUR.test('.a { z-index: 50 }')).toBe(true)
		expect(Z_INDEX_EN_DUR.test('.a { z-index: var(--z-popover) }')).toBe(false)
	})

	it('le panneau ancre consomme les deux tokens du lot, et aucune max-height ne le borne', () => {
		const panneau = corpsRegle(
			lireModuleCss('brain', 'components', 'ReferenceField.module.css'),
			'panneau',
		)
		expect(panneau).toMatch(/z-index:\s*var\(--z-popover\)/)
		expect(panneau).toMatch(/box-shadow:\s*var\(--shadow-popover\)/)
		// § 8 désaccord 7 : une `max-height` recopierait le plafond de l'appelant et
		// ouvrirait un SECOND site de troncature, dans un fichier que le score de
		// mutation ne sonde pas (KR-043). La hauteur du panneau EST le nombre
		// d'options rendues, et rien ne défile dedans.
		expect(panneau).not.toMatch(/max-height/)
		expect(panneau).not.toMatch(/overflow-y/)
		expect(panneau).not.toMatch(/overflow\s*:\s*(?:auto|scroll)/)
	})
})

describe('tokens — ombre du panneau ancre (--shadow-popover, autocompletion-reference it1)', () => {
	it('--shadow-popover porte les canaux de --color-ink, jamais du noir', () => {
		// Un noir pur grise le lin du fond au lieu de l'assombrir dans sa propre
		// famille. Et comme pour les voiles, la teinte est épinglée comme DÉRIVÉE :
		// reteindre --color-ink sans reteindre l'ombre fait rougir cette ligne.
		const ombre = canauxRgba(valeurToken('--shadow-popover'))
		expect(ombre.canaux).toEqual(canaux(valeurToken('--color-ink')))
		expect(ombre.canaux).not.toEqual(NOIR)
	})

	it('son alpha est celui du separateur — une valeur d echelle reutilisee, pas un alpha invente', () => {
		// Trois opacités d'encre existent au dépôt : .14 le séparateur, .22 la
		// bordure, .45/.50 les voiles. L'ombre reprend la plus légère (§ 8 désaccord
		// 3 du plan d'itération, unanime au tour 2) plutôt que d'en ajouter une
		// quatrième.
		const ombre = canauxRgba(valeurToken('--shadow-popover'))
		expect(ombre.alpha).toBe(canauxRgba(valeurToken('--color-divider')).alpha)
		expect(ombre.alpha).toBeLessThan(canauxRgba(valeurToken('--color-border')).alpha)
	})

	it('elle assombrit la surface qu elle borde — c est une ombre, jamais un halo', () => {
		const surface = canaux(valeurToken('--color-surface'))
		const ombre = canauxRgba(valeurToken('--shadow-popover'))
		expect(luminance(composite(ombre, surface))).toBeLessThan(luminance(surface))
	})
})

describe('tokens — barre de repartition du rapport (--size-barre-rapport, statistiques it2)', () => {
	it('declare litteralement 5px, la valeur du canonique l.338 et l.378', () => {
		// Même motif que --size-dot-categorie juste en dessous : une dimension posée
		// dans un module CSS n'a pas de `tsc` derrière elle, et rien d'autre que
		// cette ligne ne dirait qu'elle a changé de valeur ou disparu. Épinglé au
		// LITTÉRAL du canonique, jamais « un nombre positif ».
		expect(valeurTokenDimension('--size-barre-rapport')).toBe('5px')
	})
})

describe('tokens — pastille de categorie (--size-dot-categorie, vacances it1)', () => {
	it('declare litteralement 9px, la valeur du canonique l.472', () => {
		// Épinglé au LITTÉRAL, et non « un nombre positif » : c'est un token posé par
		// le lot contrat pour un lot AVAL, et un `var(--size-dot-categorie)` écrit
		// dans un module CSS n'a pas de `tsc` derrière lui — rien d'autre que cette
		// ligne ne dirait qu'il a changé de valeur ou disparu.
		expect(valeurTokenDimension('--size-dot-categorie')).toBe('9px')
	})

	it('reste DISTINCT de --size-status-dot, qui code un etat et non une categorie', () => {
		// 9px sur la ligne de vacances et sur les légendes de graphique (canonique
		// l.472, l.337, l.366) ; 7px sur la carte de séance active (l.185), où la
		// pastille suit `currentColor` pour dire un ÉTAT. Deux échelles qui se
		// ressemblent et qui ne bougeront pas ensemble — les fondre en un seul token
		// est exactement la faute que KR-054 décrit sur les teintes, dans sa forme de
		// dimension.
		expect(valeurTokenDimension('--size-status-dot')).toBe('7px')
		expect(valeurTokenDimension('--size-dot-categorie')).not.toBe(
			valeurTokenDimension('--size-status-dot'),
		)
	})
})
