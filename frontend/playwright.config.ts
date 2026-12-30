import { defineConfig } from '@playwright/test'

const testPort = Number(process.env.SOCCERLS_TEST_PORT ?? 8011)
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  outputDir: `${process.env.TEMP}/soccerls-playwright-${Date.now()}`,
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${testPort}`,
    viewport: { width: 1440, height: 1080 },
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: `..\\.venv\\Scripts\\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port ${testPort} --app-dir ..`,
    url: `http://127.0.0.1:${testPort}/api/health`,
    reuseExistingServer: false,
    env: { SOCCERLS_DB: process.env.TEMP + '/soccerls-e2e-' + Date.now() + '.db' },
  },
})
