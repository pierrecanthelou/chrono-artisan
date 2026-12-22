/**
 * API publique de la feature `statistiques` -- seule porte d'entrée pour la
 * racine de composition (`src/CompositionEcrans.tsx`). Aucune autre feature
 * n'importe ce module : toute communication inter-feature passe par `brain/`.
 */
export { EcranStatistiques } from './components/EcranStatistiques'
export type { ProprietesEcranStatistiques } from './components/EcranStatistiques'
