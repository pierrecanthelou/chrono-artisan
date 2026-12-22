import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'
import { creerCreneauService } from './brain/CreneauService'
import { creerEventBus } from './brain/EventBus'
import { brancherCatalogueSurCloture } from './brain/modele/brancherCatalogueSurCloture'
import { creerModeleService } from './brain/ModeleService'
import { creerPersistanceDexie } from './brain/persistance/baseDexie'
import { creerReglagesService } from './brain/ReglagesService'
import { creerRouter } from './brain/Router'
import { creerSeanceService } from './brain/SeanceService'
import { creerVacancesService } from './brain/VacancesService'
import { ECRAN_RACINE, routes } from './routes'
import './style.css'

/**
 * Racine de composition — le **seul** fichier du dépôt qui construit l'horloge
 * réelle (KR-002, docs/WORKFLOW.md § Timer Safety). Partout ailleurs, l'horloge
 * est un paramètre injecté sans valeur par défaut, et la règle ESLint
 * `no-restricted-syntax` refuse `Date.now()`/`new Date()` dans tout le reste de
 * `src/`.
 *
 * Monte `App` (lot `cloture-ecran`, cloture-it1.plan.md §5) plutôt qu'un écran
 * rendu à même ce fichier : `App` est désormais la seule racine qui compose
 * `chronometre` et `cloture`, abonnée à `router.souscrire`. Ce fichier ne fait
 * plus que fabriquer les services et le routeur, puis les injecter.
 */
const maintenant = () => Date.now()

const persistance = creerPersistanceDexie()
const bus = creerEventBus()
const seanceService = creerSeanceService({ persistance, bus, maintenant })
// Itérations 1 et 2 de `catalogue` — même `persistance`/`maintenant` que
// `seanceService`, et toujours aucun `EventBus` : le service expose un verbe, il
// ne s'abonne à rien (ModeleService.ts). `seances` est le port de lecture de
// l'itération 2, réduit à `detailSeance` — c'est ICI, et nulle part ailleurs, que
// la flèche `ModeleService → SeanceService` existe au runtime.
const modeleService = creerModeleService({ persistance, maintenant, seances: seanceService })
// Itération 1 de `reglages` — même `persistance` que les deux services
// ci-dessus, sans `Horloge` ni `EventBus` (ReglagesService.ts) : une
// préférence n'a rien à faire d'un horodatage.
const reglagesService = creerReglagesService({ persistance })
// Itération 1 de `creneaux` — même `persistance`/`maintenant` que
// `seanceService`/`modeleService` ci-dessus, aucun `EventBus` (CreneauService.ts
// n'a aucun abonné). `maintenant` reste le SEUL point du dépôt qui lit l'horloge
// réelle (KR-002) : `creerCreneauService` ne porte aucune valeur par défaut.
const creneauService = creerCreneauService({ persistance, maintenant })
// Itération 1 de `vacances` (lot 2) — même `persistance`/`maintenant` que les
// services ci-dessus, aucun `EventBus` (`VacancesService.ts` n'a aucun
// abonné). `maintenant` reste le SEUL point du dépôt qui lit l'horloge réelle
// (KR-002) : `creerVacancesService` ne porte aucune valeur par défaut.
const vacancesService = creerVacancesService({ persistance, maintenant })
const router = creerRouter(routes, ECRAN_RACINE)

// Itération 2 de `catalogue` (CA-CAT-3, source « clôture d'une séance ») : clôturer
// une séance inscrit ou met à jour sa création au catalogue. Le filtre
// `apres === 'termine'` et l'absorption des échecs vivent dans le fichier de
// câblage, testé — ce point de composition ne fait que le brancher.
//
// Ni `arreter` ni `enAttente` n'ont d'appelant en production : le branchement vit
// aussi longtemps que l'application, et personne n'attend le catalogue pour
// afficher quoi que ce soit. Les deux existent pour que le branchement soit
// observable en test sans horloge murale.
//
// Aucun `signalerEchec` : il n'existe aucun contrat de journalisation dans ce
// dépôt, et une clôture reste une clôture même si le catalogue n'a pas suivi —
// même échec silencieux assumé que l'enregistrement du service worker ci-dessous.
brancherCatalogueSurCloture({ bus, modeleService })

// Itération 4 de `catalogue` (KR-032/KR-040) : un appareil dont l'historique de
// séances est déjà riche retrouve un catalogue pré-rempli dès sa première
// ouverture. Une seule fois dans la vie de l'appareil — le marqueur
// `catalogue/amorcage` est lu avant tout balayage et n'est jamais effacé.
//
// ICI, et pas ailleurs, pour deux raisons d'ordonnancement :
//  · APRÈS `brancherCatalogueSurCloture` — une clôture concurrente est ainsi
//    enfilée derrière l'amorçage plutôt que devant, et les deux passent par la
//    même file du service ;
//  · AVANT `createRoot().render()`, la dernière ligne du fichier — aucun écran ne
//    peut donc être monté avant que la promesse ne soit posée, et
//    `ModeleService.lister()` l'attend avant de rendre la liste : l’artisane ne voit
//    jamais l'état vide clignoter avant le catalogue amorcé.
//
// `void` + rejet absorbé : personne n'attend l'amorçage pour afficher quoi que ce
// soit, et un amorçage qui échoue laisse le catalogue tel qu'il est — même échec
// silencieux assumé que le branchement ci-dessus et que le service worker.
void modeleService.amorcerDepuisHistorique().catch(() => {
	// Aucun contrat de journalisation dans ce dépôt (cf. `signalerEchec`).
})

// Artefact statique, entièrement hors ligne (CA-TEC-5/-9) : le service worker vit
// dans public/sw.js et n'est enregistré qu'une fois la page chargée.
if ('serviceWorker' in navigator) {
	window.addEventListener('load', () => {
		navigator.serviceWorker.register('/sw.js').catch(() => {
			// Échec silencieux assumé : l'app reste utilisable sans hors-ligne tant que
			// l'enregistrement n'a pas abouti, elle ne bloque jamais sur ça.
		})
	})
}

const conteneur = document.getElementById('racine')
if (conteneur === null) {
	throw new Error('main.tsx — élément #racine introuvable dans index.html')
}

createRoot(conteneur).render(
	<StrictMode>
		<App
			router={router}
			seanceService={seanceService}
			modeleService={modeleService}
			reglagesService={reglagesService}
			creneauService={creneauService}
			vacancesService={vacancesService}
		/>
	</StrictMode>,
)
