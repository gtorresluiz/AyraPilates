import { expect, test } from '@playwright/test'

test.describe('logo intro', () => {
  test('plays once per session, never blocks the page, then lands on the header logo', async ({
    page,
  }) => {
    await page.goto('/')
    const veil = page.locator('div[aria-hidden="true"].fixed.inset-0')
    await expect(veil).toBeVisible()
    // The real content is rendered underneath from the first frame.
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
    await expect(veil).toBeHidden({ timeout: 4000 })
    await expect(page.locator('[data-intro-target]')).toHaveCSS('opacity', '1')
    await page.reload()
    await page.waitForTimeout(300)
    await expect(veil).toHaveCount(0)
  })

  test('any key skips it', async ({ page }) => {
    await page.goto('/')
    const veil = page.locator('div[aria-hidden="true"].fixed.inset-0')
    await expect(veil).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(veil).toBeHidden({ timeout: 500 })
  })

  test('does not play with reduced motion', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto('/')
    await page.waitForTimeout(400)
    await expect(page.locator('div[aria-hidden="true"].fixed.inset-0')).toHaveCount(0)
    await context.close()
  })
})

test.describe('public site', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('ayra:intro-seen', '1'))
  })

  test('mobile menu: keyboard opens, Escape closes and returns focus', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')
    const button = page.getByRole('button', { name: 'Menu' })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('link', { name: 'Fisioterapia' }).first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(button).toBeFocused()
  })

  test('booking links go to WhatsApp with a neutral message', async ({ page }) => {
    await page.goto('/')
    const href = await page
      .getByRole('link', { name: 'Agendar avaliação' })
      .first()
      .getAttribute('href')
    expect(href).toMatch(/^https:\/\/wa\.me\/5511983047688\?text=/)
    expect(decodeURIComponent(href ?? '')).toContain('Gostaria de agendar uma avaliação')
  })

  test('structured data describes the clinic with confirmed contact data', async ({ page }) => {
    await page.goto('/')
    const raw = await page.locator('script[type="application/ld+json"]').textContent()
    const data = JSON.parse(raw ?? '{}') as Record<string, unknown>
    expect(data['@type']).toBe('Physiotherapy')
    expect(data.telephone).toBe('+5511983047688')
    expect(JSON.stringify(data.address)).toContain('Travessa Daré, 74')
  })

  test('photos ship as AVIF/WebP with explicit size (no layout shift)', async ({ page }) => {
    await page.goto('/espaco')
    const img = page.locator('picture img').first()
    await expect(img).toHaveAttribute('width', /\d+/)
    await expect(img).toHaveAttribute('height', /\d+/)
    await expect(page.locator('picture source[type="image/avif"]').first()).toHaveAttribute(
      'srcset',
      /\.avif/,
    )
  })

  test('non-production builds are not indexable', async ({ request, page }) => {
    const robots = await (await request.get('/robots.txt')).text()
    expect(robots).toMatch(/Disallow: \/\s*$/m)
    await page.goto('/')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })

  test('sitemap lists public pages only', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    expect(xml).toContain('/pilates')
    expect(xml).not.toMatch(/\/admin|\/dev|\/conta/)
  })
})
