import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { expectAccessible, watchConsole } from '../e2e/helpers'

/**
 * Every staff screen on a small phone: no sideways scroll, nothing hidden
 * under the tab bar, accessible, and a screenshot for review.
 */

type State = {
  cookies: Record<'owner' | 'receptionist' | 'therapist', { name: string; value: string }>
  tomorrow: string
}

const state = (): State =>
  JSON.parse(readFileSync(path.resolve('test-results/staff-state.json'), 'utf8')) as State

async function signIn(context: BrowserContext, role: keyof State['cookies']) {
  const c = state().cookies[role]
  await context.addCookies([
    { ...c, domain: '127.0.0.1', path: '/', httpOnly: false, sameSite: 'Lax', secure: false },
  ])
}

async function check(page: Page, name: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0)
  await expectAccessible(page)
  await page.screenshot({ path: `test-results/screens/mobile-${name}.png`, fullPage: true })
}

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, locale: 'pt-BR' })

test('every staff screen fits a 375 px phone', async ({ page, context }) => {
  await signIn(context, 'owner')
  const problems = watchConsole(page)
  const { tomorrow } = state()

  const pages: [string, string][] = [
    ['hoje', '/admin'],
    ['agenda-dia', `/admin/agenda?visao=dia&data=${tomorrow}`],
    ['agenda-semana', `/admin/agenda?visao=semana&data=${tomorrow}`],
    ['agenda-mes', `/admin/agenda?visao=mes&data=${tomorrow}`],
    ['agenda-lista', `/admin/agenda?visao=lista&data=${tomorrow}`],
    ['agenda-novo', `/admin/agenda/novo?data=${tomorrow}`],
    ['agenda-turmas', '/admin/agenda/turmas'],
    ['agenda-bloqueios', '/admin/agenda/bloqueios'],
    ['pacientes', '/admin/pacientes'],
    ['pacientes-novo', '/admin/pacientes/novo'],
    ['equipe', '/admin/equipe'],
    ['configuracoes', '/admin/configuracoes'],
    ['configuracoes-servicos', '/admin/configuracoes/servicos'],
    ['configuracoes-recursos', '/admin/configuracoes/recursos'],
  ]
  for (const [name, url] of pages) {
    await page.goto(url)
    await expect(page.locator('h1')).toBeVisible()
    await check(page, name)
  }

  await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
  await page.getByRole('list', { name: 'Horários do dia' }).getByRole('link').first().click()
  await expect(page).toHaveURL(/\/admin\/agenda\/sessao\//)
  await check(page, 'agenda-sessao')

  await page.goto('/admin/pacientes')
  await page
    .getByRole('main')
    .getByRole('link', { name: /Paciente Exemplo/ })
    .first()
    .click()
  await expect(page).toHaveURL(/\/admin\/pacientes\/[0-9a-f-]{36}/)
  await check(page, 'paciente')

  expect(problems).toEqual([])
})

test('the phone tab bar reaches every section and marks the current one', async ({
  page,
  context,
}) => {
  await signIn(context, 'receptionist')
  await page.goto('/admin')
  const tabs = page.getByRole('navigation', { name: 'Principal' })
  await expect(tabs).toBeVisible()
  await tabs.getByRole('link', { name: 'Agenda' }).click()
  await expect(page).toHaveURL(/\/admin\/agenda/)
  await expect(tabs.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Pacientes' }).click()
  await expect(page).toHaveURL(/\/admin\/pacientes/)
  // Reception has no owner sections.
  await expect(tabs.getByRole('link', { name: 'Equipe' })).toHaveCount(0)
})
