import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  outputDir: `${process.env.TEMP}/soccerls-playwright-${Date.now()}`,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:8011',
    viewport: { width: 1440, height: 1080 },
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: {
    command:
      '..\\.venv\\Scripts\\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8011 --app-dir ..',
    url: 'http://127.0.0.1:8011/api/health',
    reuseExistingServer: false,
    env: { SOCCERLS_DB: process.env.TEMP + '/soccerls-e2e-' + Date.now() + '.db' },
  },
})
