/**
 * API publique de la feature `vacances` -- seule porte d'entrée pour la
 * racine de composition (`src/CompositionEcrans.tsx`, lot câblage). Aucune
 * autre feature n'importe ce module : toute communication inter-feature
 * passe par `brain/`.
 */
export { EcranVacances } from './components/EcranVacances'
export type { ProprietesEcranVacances } from './components/EcranVacances'

export { EcranPeriodeVacances } from './components/EcranPeriodeVacances'
export type { ProprietesEcranPeriodeVacances } from './components/EcranPeriodeVacances'
