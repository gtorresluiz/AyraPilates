import { expect, test } from '@playwright/test'
import { expectAccessible, VIEWPORTS, watchConsole } from './helpers'

const PAGES = [
  { path: '/', name: 'home' },
  { path: '/pilates', name: 'pilates' },
  { path: '/fisioterapia', name: 'fisioterapia' },
  { path: '/espaco', name: 'espaco' },
  { path: '/sobre', name: 'sobre' },
  { path: '/duvidas', name: 'duvidas' },
  { path: '/materiais', name: 'materiais' },
  { path: '/agendar', name: 'agendar' },
  { path: '/privacidade', name: 'privacidade' },
  { path: '/termos', name: 'termos' },
  { path: '/dev/ui', name: 'dev-ui' },
  { path: '/admin/entrar', name: 'admin-entrar' },
  { path: '/admin/recuperar', name: 'admin-recuperar' },
  { path: '/admin/sem-acesso', name: 'admin-sem-acesso' },
  { path: '/admin/sem-permissao', name: 'admin-sem-permissao' },
]

for (const p of PAGES) {
  test(`${p.path} renders, hydrates without CSP errors and passes axe`, async ({ page }) => {
    // The logo intro has its own tests; skip it here so screenshots show the page.
    await page.addInitScript(() => sessionStorage.setItem('ayra:intro-seen', '1'))
    const problems = watchConsole(page)
    const res = await page.goto(p.path)
    expect(res?.status()).toBe(200)
    await expect(page.locator('h1').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(problems).toEqual([])
    await expectAccessible(page)
    // Scroll through so the arches open (they reveal on entering the viewport).
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) {
        window.scrollTo(0, y)
        await new Promise((r) => setTimeout(r, 60))
      }
      window.scrollTo(0, 0)
    })
    await expect(page.locator('[data-reveal="pending"]')).toHaveCount(0)
    await page.waitForTimeout(1200)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.screenshot({
        path: `test-results/screens/${p.name}-${vp.width}.png`,
        fullPage: true,
      })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(overflow, `horizontal overflow at ${vp.width}px`).toBe(false)
    }
  })
}

test('security headers and a per-request nonce CSP', async ({ request }) => {
  const a = await request.get('/admin/entrar')
  const b = await request.get('/admin/entrar')
  const csp = a.headers()['content-security-policy'] ?? ''
  expect(csp).toContain("frame-ancestors 'none'")
  expect(csp).toMatch(/'nonce-[A-Za-z0-9+/=]+'/)
  expect(csp).not.toContain('unsafe-eval')
  expect(b.headers()['content-security-policy']).not.toBe(csp)
  expect(a.headers()['x-content-type-options']).toBe('nosniff')
  expect(a.headers()['x-frame-options']).toBe('DENY')
  expect(a.headers()['x-powered-by']).toBeUndefined()
  expect(a.headers()['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/)
})
