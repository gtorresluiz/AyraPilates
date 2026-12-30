import { expect, test } from '@playwright/test'

test.describe('admin without a session (denied paths)', () => {
  for (const path of [
    '/admin',
    '/admin/equipe',
    '/admin/pacientes',
    '/admin/agenda',
    '/admin/agenda/novo',
    '/admin/agenda/turmas',
    '/admin/agenda/bloqueios',
    '/admin/configuracoes',
  ]) {
    test(`${path} sends to sign-in and keeps the destination`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(new RegExp(`/admin/entrar\\?next=${encodeURIComponent(path)}$`))
      await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
    })
  }

  test('/admin/verificacao requires a session', async ({ page }) => {
    await page.goto('/admin/verificacao')
    await expect(page).toHaveURL(/\/admin\/entrar/)
  })

  test('/admin/nova-senha without the e-mailed link explains the link expired', async ({
    page,
  }) => {
    await page.goto('/admin/nova-senha')
    await expect(page).toHaveURL(/\/admin\/entrar\?erro=link/)
    await expect(page.getByText('O link expirou ou já foi usado.')).toBeVisible()
  })

  test('confirm route without a valid token never opens a session', async ({ page }) => {
    await page.goto('/admin/auth/confirm?type=recovery&token_hash=forjado&next=/admin')
    await expect(page).toHaveURL(/\/admin\/entrar\?erro=link/)
  })
})

test.describe('sign-in form', () => {
  test('rejects external and non-admin redirect targets', async ({ page }) => {
    for (const next of ['https://evil.test/admin', '//evil.test', '/conta', '/admin/../conta']) {
      await page.goto(`/admin/entrar?next=${encodeURIComponent(next)}`)
      await expect(page.locator('input[name="next"]')).toHaveValue('/admin')
    }
  })

  test('is keyboard operable and shows field errors next to the fields', async ({ page }) => {
    await page.goto('/admin/entrar')
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('E-mail')).toBeFocused()
    await page.keyboard.type('nao-e-email')
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Senha')).toBeFocused()
    await page.keyboard.press('Enter')
    const email = page.getByLabel('E-mail')
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('Informe um e-mail válido')).toBeVisible()
    await expect(page.getByText('Informe a senha.')).toBeVisible()
    await expect(email).toHaveValue('nao-e-email')
    await expect(page.getByRole('alert').first()).toContainText('Alguns campos precisam de ajuste')
  })
})
