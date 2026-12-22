import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Artefact statique (CA-TEC-9) : aucune brique serveur, aucune origine externe.
// Le service worker et le manifeste sont écrits à la main dans `public/` — pas de
// plugin PWA, qui serait une troisième dépendance hors des deux exceptions arbitrées
// (docs/WORKFLOW.md § Stack).
export default defineConfig({
	plugins: [react()],
	build: {
		target: 'es2020',
		outDir: 'dist',
		sourcemap: false,
		// Les polices vivent dans `public/polices/` et ne passent pas par le pipeline
		// d'assets ; ce plancher évite qu'un futur import de binaire soit inliné en
		// base64 et gonfle le budget de charge de CA-TEC-8.
		assetsInlineLimit: 0,
	},
})
