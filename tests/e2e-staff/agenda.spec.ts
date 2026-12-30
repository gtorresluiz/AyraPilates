import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { expectAccessible, VIEWPORTS, watchConsole } from '../e2e/helpers'

type State = {
  cookies: Record<'owner' | 'receptionist' | 'therapist', { name: string; value: string }>
  tomorrow: string
  patients: string[]
}

const state = (): State =>
  JSON.parse(readFileSync(path.resolve('test-results/staff-state.json'), 'utf8')) as State

async function signIn(context: BrowserContext, role: keyof State['cookies']) {
  const c = state().cookies[role]
  await context.addCookies([
    { ...c, domain: '127.0.0.1', path: '/', httpOnly: false, sameSite: 'Lax', secure: false },
  ])
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true })

test.describe('agenda views', () => {
  test('every view renders for the front desk, is accessible, and logs no errors', async ({
    page,
    context,
  }) => {
    await signIn(context, 'receptionist')
    const problems = watchConsole(page)
    const { tomorrow } = state()
    for (const view of ['dia', 'semana', 'mes', 'lista'] as const) {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        await page.goto(`/admin/agenda?visao=${view}&data=${tomorrow}`)
        await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible()
        await shot(page, `admin-agenda-${view}-${vp.name}`)
      }
      await expectAccessible(page)
    }
    expect(problems).toEqual([])
  })

  test('day view lists the bookings with people and states', async ({ page, context }) => {
    await signIn(context, 'receptionist')
    const { tomorrow, patients } = state()
    await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
    const list = page.getByRole('list', { name: 'Horários do dia' })
    await expect(list.getByText(patients[0]!)).toBeVisible()
    await expect(list.getByText('Pilates em grupo')).toBeVisible()
    await expect(list.getByText('Confirmado').first()).toBeVisible()
  })

  test('a therapist sees only their own agenda and no settings', async ({ page, context }) => {
    await signIn(context, 'therapist')
    const { tomorrow } = state()
    await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
    const list = page.getByRole('list', { name: 'Horários do dia' })
    await expect(list.getByText('Fisioterapia').first()).toBeVisible()
    await expect(list.getByText('Pilates em grupo')).toHaveCount(0)
    await page.goto('/admin/configuracoes')
    await expect(page).toHaveURL(/\/admin\/sem-permissao/)
  })
})

test.describe('booking and conflicts', () => {
  test('front desk books by keyboard-friendly form and lands on the session', async ({
    page,
    context,
  }) => {
    await signIn(context, 'receptionist')
    const { tomorrow, patients } = state()
    await page.goto(`/admin/agenda/novo?data=${tomorrow}`)
    await page.getByLabel('Serviço').selectOption({ label: 'Fisioterapia (50 min)' })
    await page.getByLabel('Profissional').selectOption({ label: 'Fisio Teste' })
    await page.getByRole('button', { name: 'Ver horários' }).click()
    await page.getByLabel('Buscar paciente por nome ou celular').fill('Quatro')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page.getByLabel(new RegExp(patients[3]!))).toBeChecked()
    // 09:00 and 10:00 are taken by the seed: they are not offered.
    const slots = page.getByRole('group', { name: 'Horário' })
    await expect(slots.getByText('09:00', { exact: true })).toHaveCount(0)
    await slots.getByText('11:00', { exact: true }).click()
    await shot(page, 'admin-agenda-novo-desktop')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Agendar' }).click()
    await expect(page).toHaveURL(/\/admin\/agenda\/sessao\/[0-9a-f-]+\?agendado=1/)
    await expect(page.getByText('Agendado.')).toBeVisible()
    await expect(page.getByRole('link', { name: patients[3]! })).toBeVisible()
  })

  test('moving onto a taken time explains and offers the nearest free times', async ({
    page,
    context,
  }) => {
    await signIn(context, 'receptionist')
    const { tomorrow, patients } = state()
    await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
    await page.getByRole('link', { name: new RegExp(patients[1]!) }).click()
    await expect(page.getByRole('heading', { name: 'Fisioterapia', level: 1 })).toBeVisible()
    await page.getByLabel('Novo horário').fill('09:00')
    await page.getByRole('button', { name: 'Mover', exact: true }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'Horários livres próximos' }),
    ).toBeVisible()
    const choices = page.getByRole('group', { name: 'Usar um horário livre próximo' })
    await expect(choices.getByRole('button').first()).toBeVisible()
    // Its own current time (10:00) is not offered as an alternative.
    await expect(choices.getByRole('button', { name: /10:00/ })).toHaveCount(0)
    await expect(page.getByText('Esse horário não está livre.', { exact: false })).toBeVisible()
    await shot(page, 'admin-agenda-conflito-desktop')
    await expectAccessible(page)
    await choices.getByRole('button').first().click()
    await expect(page.getByText(/Movido para/)).toBeVisible()
  })

  test('the day flow: arrival is refused before check-in opens, cancel records a reason', async ({
    page,
    context,
  }) => {
    await signIn(context, 'receptionist')
    const { tomorrow, patients } = state()
    await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
    await page.getByRole('link', { name: new RegExp(patients[2]!) }).click()
    const actions = page.getByRole('group', { name: new RegExp(`Ações para ${patients[2]}`) })
    await actions.getByRole('button', { name: 'Registrar chegada' }).click()
    await expect(page.getByText('O check-in abre uma hora antes do horário.')).toBeVisible()
    await page.getByText('Cancelar ou registrar falta').click()
    await page.getByLabel(`Motivo, ${patients[2]}`).fill('Paciente pediu para remarcar')
    await page
      .getByRole('group', { name: `Cancelar ou registrar falta, ${patients[2]}` })
      .getByRole('button', { name: 'Cancelar inscrição' })
      .click()
    await expect(page.getByText('Cancelado', { exact: true })).toBeVisible()
  })

  test('a group class takes students until the devices run out', async ({ page, context }) => {
    await signIn(context, 'receptionist')
    const { tomorrow, patients } = state()
    await page.goto(`/admin/agenda?visao=dia&data=${tomorrow}`)
    await page.getByRole('link', { name: /Pilates em grupo/ }).click()
    for (const p of patients.slice(0, 3)) {
      await page.getByLabel('Buscar paciente por nome ou celular').fill(p.split(' ').at(-1)!)
      await page.getByRole('button', { name: 'Buscar', exact: true }).click()
      await page.getByRole('button', { name: 'Incluir' }).click()
      await expect(page.getByRole('link', { name: p })).toBeVisible()
    }
    await expect(page.getByText('3 de 3 vagas ocupadas')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Incluir aluno nesta aula' })).toHaveCount(0)
  })

  test('dragging in the week view moves through the same rules', async ({ page, context }) => {
    await signIn(context, 'owner')
    const { tomorrow, patients } = state()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/admin/agenda?visao=semana&data=${tomorrow}`)
    const block = page.getByRole('link', { name: new RegExp(patients[0]!) })
    const box = (await block.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + 8 + 60 * 3, { steps: 8 })
    await page.mouse.up()
    await expect(page.getByText(/Movido para/)).toBeVisible()
  })

  test('a block over booked time lists who is affected instead of hiding them', async ({
    page,
    context,
  }) => {
    await signIn(context, 'owner')
    const { tomorrow } = state()
    await page.goto('/admin/agenda/bloqueios')
    await page.getByLabel('Recurso').selectOption({ label: 'Sala: Sala 1' })
    await page.getByLabel('De (data)').fill(tomorrow)
    await page.getByLabel('Até (data)').fill(tomorrow)
    await page.getByRole('button', { name: 'Bloquear' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'Cancele ou mova antes de bloquear' }),
    ).toBeVisible()
    await shot(page, 'admin-agenda-bloqueios-desktop')
    await expectAccessible(page)
  })

  test('series page lists the recurring class and its generated dates', async ({
    page,
    context,
  }) => {
    await signIn(context, 'receptionist')
    await page.goto('/admin/agenda/turmas')
    await expect(page.getByRole('heading', { name: /Pilates em grupo, Dom, Seg/ })).toBeVisible()
    await shot(page, 'admin-agenda-turmas-desktop')
    await expectAccessible(page)
  })
})
