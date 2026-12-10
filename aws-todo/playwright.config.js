import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e', fullyParallel: false, workers: 1, timeout: 30000,
  reporter: 'list', use: { baseURL: process.env.APP_URL || 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: process.env.APP_URL ? undefined : { command: 'uv run python scripts/local_server.py', url: 'http://127.0.0.1:4173/config.json', reuseExistingServer: !process.env.CI, timeout: 30000 },
});
