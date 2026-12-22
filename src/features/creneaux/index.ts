/**
 * API publique de la feature `creneaux` -- seule porte d'entrée pour la
 * racine de composition (`src/CompositionEcrans.tsx`, lot câblage). Aucune
 * autre feature n'importe ce module : toute communication inter-feature
 * passe par `brain/`.
 */
export { EcranCreneaux } from './components/EcranCreneaux'
export type { ProprietesEcranCreneaux } from './components/EcranCreneaux'

export { EcranFormulaireCreneau } from './components/EcranFormulaireCreneau'
export type { ProprietesEcranFormulaireCreneau } from './components/EcranFormulaireCreneau'
