import { deserialize, serialize } from 'node:v8'

import '@testing-library/jest-dom'

/**
 * jsdom n'expose pas `structuredClone`, dont `fake-indexeddb` a besoin pour cloner
 * une valeur à l'insertion — c'est exactement ce que fait un vrai IndexedDB.
 *
 * La sérialisation V8 est le substitut fidèle : elle traverse Date, Map, Set et
 * ArrayBuffer comme le clonage structuré, et surtout elle **échoue** sur ce qui
 * n'est pas clonable (une fonction, un nœud DOM). Un substitut à base de
 * JSON.parse(JSON.stringify(…)) accepterait silencieusement des valeurs qu'un vrai
 * navigateur refuse, et la persistance passerait au vert en test pour échouer sur
 * l'appareil de l’artisane.
 *
 * Rustine strictement d'environnement de test : aucun fichier de `src/` ne dépend
 * de `structuredClone`.
 */
if (typeof globalThis.structuredClone !== 'function') {
	globalThis.structuredClone = <T>(valeur: T): T => deserialize(serialize(valeur)) as T
}

/**
 * jsdom 20 n'expose pas `PointerEvent` (vérifié sur `jsdom@20.0.3` : `undefined`).
 *
 * Sans lui, `fireEvent.pointerDown/Move/Up` retombe sur `window.Event` — le
 * repli de `dom-testing-library` quand le constructeur nommé est absent — et un
 * `Event` nu **ignore silencieusement `clientX`**. Un test de balayage passerait
 * alors au vert sur des deltas tous nuls : il ne mesurerait plus le seuil, il
 * mesurerait l'absence de seuil. C'est exactement le genre de vert qu'on ne voit
 * pas.
 *
 * Le substitut fidèle est `MouseEvent`, et pas un objet fabriqué : c'est la classe
 * dont `PointerEvent` hérite dans la spec, donc `clientX`/`clientY`/`button`
 * traversent son `init` avec la sémantique réelle du navigateur. Seuls les deux
 * champs dont le geste a besoin s'y ajoutent — `pointerId` (identité du doigt, ce
 * qui permet d'ignorer un second contact) et `pointerType`. Les autres membres de
 * l'interface (`pressure`, `tiltX`, `getCoalescedEvents`…) ne sont pas simulés :
 * aucun fichier de `src/` ne les lit, et les inventer donnerait à ce bouchon
 * l'apparence d'un vrai `PointerEvent` sans en avoir la fidélité.
 *
 * Rustine strictement d'environnement de test, même doctrine que `structuredClone`
 * ci-dessus : aucun fichier de `src/` ne dépend de ce shim en production, où
 * `PointerEvent` est natif depuis longtemps sur la cible du produit (PWA mobile).
 *
 * Gardé par la présence de `MouseEvent` : les tests du worker
 * (`src/tests/worker/`) tournent en `@jest-environment node`, sans DOM du tout —
 * il n'y a alors aucun évènement de pointeur à simuler.
 */
if (typeof globalThis.MouseEvent === 'function' && typeof globalThis.PointerEvent !== 'function') {
	class PointerEventFactice extends MouseEvent {
		readonly pointerId: number
		readonly pointerType: string

		constructor(type: string, init: PointerEventInit = {}) {
			super(type, init)
			this.pointerId = init.pointerId ?? 0
			this.pointerType = init.pointerType ?? ''
		}
	}

	// Le bouchon ne couvre que deux membres de l'interface : la conversion dit à
	// voix haute qu'il n'est pas un `PointerEvent` complet, plutôt que de le
	// déguiser en implémentant des champs que personne ne lit.
	globalThis.PointerEvent = PointerEventFactice as unknown as typeof PointerEvent
}
