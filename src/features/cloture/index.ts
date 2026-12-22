/**
 * API publique de la feature `cloture` — seule porte d'entrée pour la racine
 * de composition (`src/App.tsx`). Aucune autre feature n'importe ce module :
 * toute communication inter-feature passe par `brain/`.
 */
export { EcranCloture } from './components/EcranCloture'
export type { ProprietesEcranCloture } from './components/EcranCloture'
