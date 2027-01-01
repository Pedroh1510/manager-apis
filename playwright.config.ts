import { defineConfig, devices } from '@playwright/test';
import { MANGAS_API, RSS_API } from './e2e/apiMocks';

const LOCAL_URL = 'http://localhost:5173';
const isCI = Boolean(process.env.CI);

// The specs run against the dev server with every API call mocked inside the spec, so
// they do not depend on what is in the local database. Whatever already answers on :5173
// (`npm run dev` or the compose `frontend` service) is reused; otherwise Vite is started
// here. The CI serves the production bundle instead: the dev server sends some 200 modules
// per page load, which took half of the run. VISUAL_BASE_URL points at another server and starts nothing.
export default defineConfig({
	testDir: './e2e',
	outputDir: './test-results/playwright',
	fullyParallel: true,
	forbidOnly: isCI,
	// Playwright uses half of the cores by default; the CI runner does nothing else meanwhile.
	workers: isCI ? '100%' : undefined,
	reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: process.env.VISUAL_BASE_URL ?? LOCAL_URL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		viewport: { width: 1440, height: 900 }
	},
	webServer: process.env.VISUAL_BASE_URL
		? undefined
		: {
				command: isCI ? 'npx vite build && npx vite preview --port 5173 --strictPort' : 'npx vite --port 5173 --strictPort',
				url: LOCAL_URL,
				reuseExistingServer: !isCI,
				// The app must call the same hosts the specs intercept.
				env: { VITE_MANGAS_API_URL: MANGAS_API, VITE_RSS_API_URL: RSS_API }
			},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }]
});
