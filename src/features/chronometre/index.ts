/**
 * API publique de la feature `chronometre` — seule porte d'entrée pour la racine
 * de composition (`src/App.tsx`). Aucune autre feature n'importe ce module :
 * toute communication inter-feature passe par `brain/`.
 */
export { EcranAccueil } from './components/EcranAccueil'
export type { ProprietesEcranAccueil } from './components/EcranAccueil'
