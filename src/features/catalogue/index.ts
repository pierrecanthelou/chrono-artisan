/**
 * API publique de la feature `catalogue` — seule porte d'entrée pour la
 * racine de composition (`src/App.tsx`). Aucune autre feature n'importe ce
 * module : toute communication inter-feature passe par `brain/`.
 */
export { EcranCatalogue } from './components/EcranCatalogue'
export type { ProprietesEcranCatalogue } from './components/EcranCatalogue'

export { EcranModele } from './components/EcranModele'
export type { ProprietesEcranModele } from './components/EcranModele'
