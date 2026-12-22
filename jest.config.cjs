/**
 * Porte de commit : `tsc --noEmit` + `eslint .` + `jest` (.claude/hooks/pre-commit-gate.sh).
 * Le score de mutation ne passe pas par ici — il se lance en fin d'itération.
 *
 * `testMatch` est ancré sur `<rootDir>/src/**` : c'est le réglage que le futur
 * Stryker suppose (docs/WORKFLOW.md § Score de mutation — `tempDirName` sans point,
 * sinon jest ne traverse pas le segment et voit zéro test).
 *
 * @type {import('jest').Config}
 */
module.exports = {
	testEnvironment: 'jsdom',
	testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
	testPathIgnorePatterns: ['/node_modules/', '/dist/', '/coverage/', '/project/'],
	setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
	transform: {
		'^.+\\.tsx?$': [
			'ts-jest',
			{
				// Jest tourne en CommonJS ; le tsconfig du dépôt vise le bundler.
				tsconfig: {
					module: 'CommonJS',
					moduleResolution: 'Node',
					isolatedModules: false,
					verbatimModuleSyntax: false,
				},
			},
		],
	},
	moduleNameMapper: {
		// Les modules CSS n'ont pas de sens sous jsdom : la fidélité visuelle se
		// vérifie par `tokens.garde.test.ts` et par la revue de design, pas ici.
		'\\.css$': 'identity-obj-proxy',
	},
	collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}'],
	coveragePathIgnorePatterns: [
		'/node_modules/',
		// Barils de réexport : aucune logique à tester.
		'/index\\.ts$',
		// Fausse persistance : outillage de test, pas du code livré.
		'<rootDir>/src/brain/tests/persistanceFactice\\.ts$',
	],
	clearMocks: true,
	restoreMocks: true,
	// docs/WORKFLOW.md § Stack : "Coverage > 80% overall". Sans ce seuil, le
	// pourcentage n'est qu'un relevé manuel que rien ne tient.
	coverageThreshold: {
		global: {
			statements: 80,
			branches: 80,
			functions: 80,
			lines: 80,
		},
	},
}
