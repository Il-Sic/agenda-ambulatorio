import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const DEMO = 'http://localhost:4173/agenda-ambulatorio/';

/**
 * The same journeys on the demo that runs in the browser alone (docs/adr/0009), built as it is
 * published. Tests tagged @server need the real backend and stay out.
 */
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: ['tests/*.spec.ts', 'demo/*.spec.ts'],
  grepInvert: /@server/,
  use: { ...base.use, baseURL: DEMO },
  webServer: {
    command: 'npm run demo:build && npm run demo:preview',
    cwd: '../frontend',
    url: DEMO,
    reuseExistingServer: !process.env.CI,
  },
});
