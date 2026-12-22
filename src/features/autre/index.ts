/**
 * API publique de la feature `autre` — seule porte d'entrée pour la racine de
 * composition (`src/CompositionEcrans.tsx`). Aucune autre feature n'importe ce
 * module : toute communication inter-feature passe par `brain/`.
 */
export { EcranTempsAutre } from './components/EcranTempsAutre'
export type { ProprietesEcranTempsAutre } from './components/EcranTempsAutre'
