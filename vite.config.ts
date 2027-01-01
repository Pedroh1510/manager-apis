import { configDefaults, defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import react from '@vitejs/plugin-react';

// The only .test.ts files that need a DOM; every other one runs in plain Node, without paying for jsdom.
const DOM_TS_TESTS = ['src/lib/theme.test.ts', 'src/test/setup.test.ts'];

const waitsOnRealTime = ({ moduleId }: TestSpecification) => moduleId.includes('/server/telemetry/');

// The telemetry tests wait up to 35 s for real export intervals. Started first, they wait while the other files
// run; Vitest alone orders by file size and leaves them for the end.
class LongWaitsFirst extends BaseSequencer {
	async sort(files: TestSpecification[]) {
		const sorted = await super.sort(files);
		return [...sorted.filter(waitsOnRealTime), ...sorted.filter((file) => !waitsOnRealTime(file))];
	}
}

export default defineConfig({
	plugins: [react()],
	// The Express server in server/ owns /api; same path in dev and in the container.
	server: {
		proxy: { '/api': 'http://localhost:3002' }
	},
	test: {
		globals: true,
		// Node 25+ has its own global localStorage, undefined without a file, and Vitest keeps it over the jsdom one.
		execArgv: ['--no-webstorage'],
		// e2e/ holds Playwright specs, run with `npm run test:visual`.
		exclude: [...configDefaults.exclude, 'e2e/**'],
		sequence: { sequencer: LongWaitsFirst },
		projects: [
			{
				extends: true,
				test: {
					name: 'node',
					environment: 'node',
					setupFiles: './src/test/timezone.ts',
					include: ['{server,src}/**/*.test.ts'],
					exclude: DOM_TS_TESTS
				}
			},
			{
				extends: true,
				test: {
					name: 'dom',
					environment: 'jsdom',
					// Each file still gets its own context, but the worker loads jsdom once instead of once per file.
					pool: 'vmForks',
					setupFiles: './src/test/setup.ts',
					include: ['src/**/*.test.tsx', ...DOM_TS_TESTS]
				}
			}
		],
		env: {
			VITE_RSS_API_URL: 'https://rss.phtecnology.dev.br',
			VITE_MANGAS_API_URL: 'https://mangas.phtecnology.dev.br'
		},
		coverage: {
			provider: 'v8',
			reporter: ['text', 'lcov'],
			exclude: ['src/main.tsx', 'src/test/**'],
			// Floor at the line coverage measured on 2026-10-12 (96.62%), rounded down: CI fails on regression, not below the 80% target.
			thresholds: { lines: 96 }
		}
	}
});
