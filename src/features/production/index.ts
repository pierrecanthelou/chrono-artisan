/**
 * API publique de la feature `production` — seule porte d'entrée pour la racine
 * de composition (`src/App.tsx`). Aucune autre feature n'importe ce module :
 * toute communication inter-feature passe par `brain/`.
 */
export { EcranProduction } from './components/EcranProduction'
export type { ProprietesEcranProduction } from './components/EcranProduction'

export { EcranNouvelleSeance } from './components/EcranNouvelleSeance'
export type { ProprietesEcranNouvelleSeance } from './components/EcranNouvelleSeance'
