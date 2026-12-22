/**
 * Registre des exceptions à `max-lines` (docs/WORKFLOW.md § Architecture Principles :
 * « 800 lines is wired »). Il ne peut que rétrécir.
 *
 * Chaque entrée fige le plafond d'UN fichier déjà au-dessus de la limite au moment
 * où la règle a été câblée : le fichier ne peut plus grossir (ESLint rougit dès la
 * ligne suivante), et il sort du registre dès qu'il repasse sous 800. Ajouter une
 * entrée exige d'éditer AUSSI `src/tests/max-lines.garde.test.ts`, qui fixe la liste
 * maximale admise et le plafond maximal par fichier : c'est le cliquet.
 *
 * Mesure de pose (2026-10-17, `wc -l`) : un seul fichier au-dessus de 800.
 */
export const LIMITE_LIGNES = 800

/** @type {ReadonlyArray<{ fichier: string, plafond: number, motif: string }>} */
export const EXCEPTIONS_MAX_LIGNES = [
	{
		fichier: 'src/brain/ModeleService.ts',
		plafond: 815,
		motif: 'Service I/O du catalogue, 815 lignes à la pose de la règle — à scinder (lectures / écritures) au prochain lot qui le touche, jamais à rallonger.',
	},
]
