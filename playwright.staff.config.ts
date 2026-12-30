import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_STAFF_PORT ?? 3124)

/**
 * Staff E2E: the production build against an embedded PostgreSQL and a local
 * stand-in for the Supabase Auth key endpoint (tests/e2e-staff/stack.ts).
 * Build first: `pnpm build && pnpm test:e2e:staff`.
 */
export default defineConfig({
  testDir: 'tests/e2e-staff',
  outputDir: 'test-results/e2e-staff',
  // Tests share one seeded database; serial keeps their effects predictable.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      'pnpm exec tsx --conditions=react-server --env-file-if-exists=.env.local tests/e2e-staff/stack.ts',
    url: `http://127.0.0.1:${PORT}/admin/entrar`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
  },
})
