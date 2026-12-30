import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { expectAccessible, VIEWPORTS, watchConsole } from '../e2e/helpers'

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true })

/** Walks the steps up to the contact form; returns the chosen time label. */
async function chooseTime(page: Page, dayIndex = 1) {
  await page.goto('/agendar')
  await expect(page.getByRole('heading', { name: 'Agende sua avaliação', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Fisio Teste', exact: true }).click()
  const days = page.locator('#dias a')
  await days.nth(dayIndex).click()
  const times = page.locator('#horarios a')
  const label = (await times.first().textContent())!.trim()
  await times.first().click()
  await expect(page.getByRole('heading', { name: /Seus dados/ })).toBeVisible()
  return label
}

test.describe('online booking on the site', () => {
  test('a visitor books, keeps the link, downloads the .ics, reschedules and cancels', async ({
    page,
  }) => {
    const problems = watchConsole(page)
    await chooseTime(page)
    await page.getByLabel('Nome completo').fill('Visitante Exemplo')
    await page.getByLabel('Celular com DDD').fill('(11) 91234-0001')
    // Without accepting the terms: the error is next to the box and the typed values stay.
    await page.getByRole('button', { name: 'Pedir este horário' }).click()
    await expect(
      page.getByText('É preciso aceitar os termos e a política de privacidade.'),
    ).toBeVisible()
    await expect(page.getByLabel('Nome completo')).toHaveValue('Visitante Exemplo')
    await expectAccessible(page)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await shot(page, `agendar-dados-${vp.name}`)
    }
    await page.getByRole('checkbox', { name: /Li e aceito/ }).check()
    await page.getByRole('button', { name: 'Pedir este horário' }).click()

    await expect(page).toHaveURL(/\/agendar\/gerenciar\/[A-Za-z0-9_-]{43}\?novo=1$/)
    await expect(page.getByText(/Pedido enviado/)).toBeVisible()
    await expect(page.getByText('Aguardando confirmação', { exact: false })).toBeVisible()
    await expectAccessible(page)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await shot(page, `agendar-gerenciar-${vp.name}`)
    }

    const ics = await page.request.get(
      (await page.getByRole('link', { name: /Adicionar à minha agenda/ }).getAttribute('href'))!,
    )
    expect(ics.status()).toBe(200)
    expect(ics.headers()['content-type']).toContain('text/calendar')
    const body = await ics.text()
    expect(body).toContain('BEGIN:VEVENT')
    expect(body).not.toContain('Visitante Exemplo')

    // Reschedule to another day.
    const manage = page.url().split('?')[0]!
    await page.locator('#remarcar').scrollIntoViewIfNeeded()
    await page.getByRole('region', { name: 'Remarcar' }).getByRole('link').nth(2).click()
    await page.getByRole('group', { name: 'Novo horário' }).locator('label').first().click()
    await page.getByRole('button', { name: 'Remarcar para este horário' }).click()
    await expect(page).toHaveURL(/\?remarcado=1$/)
    await expect(page.getByText('Horário remarcado.')).toBeVisible()

    await page.getByRole('button', { name: 'Cancelar este horário' }).click()
    await expect(page.getByText('Horário cancelado.', { exact: false })).toBeVisible()
    await page.goto(manage)
    await expect(page.getByRole('heading', { name: 'Link inválido ou expirado' })).toBeVisible()
    expect(problems).toEqual([])
  })

  test('the booked time is no longer offered and the clinic sees the request', async ({
    page,
    context,
  }) => {
    const label = await chooseTime(page, 2)
    await page.getByLabel('Nome completo').fill('Visitante Dois')
    await page.getByLabel('Celular com DDD').fill('(11) 91234-0002')
    await page.getByRole('checkbox', { name: /Li e aceito/ }).check()
    await page.getByRole('button', { name: 'Pedir este horário' }).click()
    await expect(page).toHaveURL(/novo=1/)

    await page.goto('/agendar')
    await page.getByRole('link', { name: 'Fisio Teste', exact: true }).click()
    await page.locator('#dias a').nth(2).click()
    await expect(page.locator('#horarios a').first()).not.toHaveText(label)

    const { readFileSync } = await import('node:fs')
    const state = JSON.parse(readFileSync('test-results/staff-state.json', 'utf8')) as {
      cookies: { receptionist: { name: string; value: string } }
    }
    await context.addCookies([{ ...state.cookies.receptionist, domain: '127.0.0.1', path: '/' }])
    await page.goto('/admin/agenda')
    await expect(page.getByRole('heading', { name: /aguardando confirmação/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Visitante Dois/ })).toBeVisible()
  })
})

test.describe('api/v1', () => {
  test('services, availability, booking with idempotency, token lifecycle and OpenAPI', async ({
    request,
  }) => {
    const services = await (await request.get('/api/v1/services')).json()
    const evaluation = services.services.find((s: { name: string }) => s.name === 'Avaliação')
    expect(evaluation).toBeTruthy()

    const from = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    const avail = await request.get(
      `/api/v1/availability?service=${evaluation.id}&from=${from}&days=2`,
    )
    expect(avail.status()).toBe(200)
    const { slots, timeZone } = await avail.json()
    expect(timeZone).toBe('America/Sao_Paulo')
    expect(slots.length).toBeGreaterThan(0)

    const body = {
      serviceId: evaluation.id,
      startsAt: slots[0].startsAt,
      fullName: 'Cliente da API',
      phone: '(11) 91234-0003',
      acceptTerms: true,
    }
    const noKey = await request.post('/api/v1/bookings', { data: body })
    expect(noKey.status()).toBe(422)
    expect((await noKey.json()).reason).toBe('idempotency_key')

    const foreign = await request.post('/api/v1/bookings', {
      data: body,
      headers: { 'idempotency-key': randomUUID(), origin: 'https://evil.test' },
    })
    expect(foreign.status()).toBe(403)

    const key = randomUUID()
    const created = await request.post('/api/v1/bookings', {
      data: body,
      headers: { 'idempotency-key': key },
    })
    expect(created.status()).toBe(201)
    const booking = await created.json()
    expect(booking.status).toBe('pending')
    expect(booking.manageToken).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const replay = await request.post('/api/v1/bookings', {
      data: body,
      headers: { 'idempotency-key': key },
    })
    expect(replay.status()).toBe(200)
    expect((await replay.json()).replayed).toBe(true)

    const conflict = await request.post('/api/v1/bookings', {
      data: { ...body, fullName: 'Outra Pessoa' },
      headers: { 'idempotency-key': key },
    })
    expect(conflict.status()).toBe(409)
    expect((await conflict.json()).code).toBe('IDEMPOTENCY_CONFLICT')

    const view = await (await request.get(`/api/v1/bookings/${booking.manageToken}`)).json()
    expect(view).toMatchObject({ serviceName: 'Avaliação', status: 'pending', canCancel: true })
    expect(view).not.toHaveProperty('sessionId')
    expect(view).not.toHaveProperty('resourceIds')

    const gone = await request.delete(`/api/v1/bookings/${booking.manageToken}`)
    expect((await gone.json()).status).toBe('cancelled')
    expect((await request.get(`/api/v1/bookings/${booking.manageToken}`)).status()).toBe(404)

    const spec = await (await request.get('/api/v1/openapi.json')).json()
    expect(spec.openapi).toBe('3.1.0')
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(['/services', '/availability', '/bookings', '/bookings/{token}']),
    )
    expect(
      spec.paths['/bookings'].post.requestBody.content['application/json'].schema.properties,
    ).toHaveProperty('acceptTerms')
  })
})
