import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const secret = () =>
  (JSON.parse(readFileSync('test-results/staff-state.json', 'utf8')) as { jobSecret: string })
    .jobSecret

test('the series job refuses without the secret and is idempotent with it', async ({ request }) => {
  expect((await request.post('/api/internal/jobs/extend-series')).status()).toBe(401)
  expect(
    (
      await request.post('/api/internal/jobs/extend-series', {
        headers: { authorization: 'Bearer wrong' },
      })
    ).status(),
  ).toBe(401)
  const auth = { authorization: `Bearer ${secret()}` }
  const first = await request.post('/api/internal/jobs/extend-series', { headers: auth })
  expect(first.status()).toBe(200)
  const report = await first.json()
  expect(report).toMatchObject({ series: 1, failed: 0 })
  // The seeded series ends within the horizon: nothing new the second time.
  const again = await (
    await request.post('/api/internal/jobs/extend-series', { headers: auth })
  ).json()
  expect(again).toMatchObject({ series: 1, created: 0, failed: 0 })
})
