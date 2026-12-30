import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT ?? 3123)

/**
 * E2E against the production build (`next start`), as in deployment, on the
 * local stack of tests/e2e-staff/stack.ts (embedded PostgreSQL, auth stand-in).
 * Build first: `pnpm build && pnpm test:e2e`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Same local stack as the staff suite: /agendar reads the database.
  webServer: {
    command:
      'pnpm exec tsx --conditions=react-server --env-file-if-exists=.env.local tests/e2e-staff/stack.ts',
    url: `http://127.0.0.1:${PORT}/admin/entrar`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
    env: { E2E_STAFF_PORT: String(PORT) },
  },
})
