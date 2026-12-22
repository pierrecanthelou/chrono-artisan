/**
 * API publique de la feature `reglages` — seule porte d'entrée pour la racine
 * de composition (`src/App.tsx`). Aucune autre feature n'importe ce module :
 * toute communication inter-feature passe par `brain/`.
 */
export { EcranReglages } from './components/EcranReglages'
export type { ProprietesEcranReglages } from './components/EcranReglages'
