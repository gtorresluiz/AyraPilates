import { z } from 'zod'
import {
  availabilityQuerySchema,
  publicBookingSchema,
  rescheduleSchema,
} from '@/modules/scheduling'
import { publicEnv } from '@/shared/config/env.public'
import { APP_ERROR_CODES } from '@/shared/errors'

/**
 * OpenAPI 3.1, generated from the same Zod schemas the handlers validate with
 * (Zod 4 `toJSONSchema`, draft 2020-12, which OpenAPI 3.1 adopts). Request
 * bodies use the input side of the schemas.
 */

const input = (s: z.ZodType) =>
  z.toJSONSchema(s, { io: 'input', unrepresentable: 'any', target: 'draft-2020-12' })

const iso = { type: 'string', format: 'date-time' }

const BookingView = {
  type: 'object',
  required: [
    'serviceName',
    'professionalName',
    'status',
    'startsAt',
    'endsAt',
    'canCancel',
    'canReschedule',
  ],
  properties: {
    serviceName: { type: 'string' },
    professionalName: { type: 'string' },
    status: {
      type: 'string',
      enum: ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'expired', 'no_show'],
    },
    startsAt: iso,
    endsAt: iso,
    holdExpiresAt: { ...iso, type: ['string', 'null'] },
    cancelDeadline: iso,
    canCancel: { type: 'boolean' },
    canReschedule: { type: 'boolean' },
  },
}

const Problem = {
  type: 'object',
  description: 'RFC 9457. `code` is stable; `detail` is a message in pt-BR.',
  required: ['type', 'title', 'status', 'code', 'detail'],
  properties: {
    type: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'integer' },
    code: { type: 'string', enum: [...APP_ERROR_CODES] },
    detail: { type: 'string' },
    reason: { type: 'string' },
    suggestions: { type: 'array', items: iso, description: 'Nearest free starts.' },
    fields: { type: 'object', additionalProperties: { type: 'string' } },
  },
}

const problems = (...codes: number[]) =>
  Object.fromEntries(
    codes.map((c) => [
      String(c),
      {
        description: 'Problem',
        content: {
          'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } },
        },
      },
    ]),
  )

const ok = (description: string, schema: unknown) => ({
  description,
  content: { 'application/json': { schema } },
})

const tokenParam = {
  name: 'token',
  in: 'path',
  required: true,
  description: 'Secret token from the booking answer (43 base64url characters).',
  schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
}

function document() {
  const query = input(availabilityQuerySchema) as {
    properties: Record<string, object>
    required?: string[]
  }
  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    info: {
      title: 'Ayra: agendamento público',
      version: '1.0.0',
      description:
        'Disponibilidade e agendamento online. Sem conta: remarcar e cancelar usam o token secreto devolvido ao agendar. Horários em UTC (ISO 8601); `timeZone` indica o fuso da clínica para exibição.',
    },
    servers: [{ url: new URL('/api/v1', publicEnv.NEXT_PUBLIC_SITE_URL).toString() }],
    paths: {
      '/services': {
        get: {
          summary: 'Serviços com agendamento online',
          responses: {
            '200': ok('Serviços', {
              type: 'object',
              properties: {
                services: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', format: 'uuid' },
                      name: { type: 'string' },
                      description: { type: ['string', 'null'] },
                      durationMinutes: { type: 'integer' },
                      confirmation: { type: 'string', enum: ['auto', 'manual'] },
                      professionals: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string', format: 'uuid' },
                            name: { type: 'string' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            }),
          },
        },
      },
      '/availability': {
        get: {
          summary: 'Horários livres',
          parameters: Object.entries(query.properties).map(([name, schema]) => ({
            name,
            in: 'query',
            required: (query.required ?? []).includes(name) && name !== 'days',
            schema,
          })),
          responses: {
            '200': ok('Horários', {
              type: 'object',
              properties: {
                timeZone: { type: 'string', examples: ['America/Sao_Paulo'] },
                slots: {
                  type: 'array',
                  items: { type: 'object', properties: { startsAt: iso, endsAt: iso } },
                },
              },
            }),
            ...problems(404, 422, 429),
          },
        },
      },
      '/bookings': {
        post: {
          summary: 'Agendar',
          parameters: [
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: true,
              schema: { type: 'string', minLength: 8, maxLength: 200 },
            },
          ],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: input(publicBookingSchema) } },
          },
          responses: {
            '201': ok('Agendado (ou pedido aguardando confirmação)', {
              type: 'object',
              properties: {
                status: { type: 'string', enum: ['pending', 'confirmed'] },
                startsAt: iso,
                endsAt: iso,
                holdExpiresAt: { ...iso, type: ['string', 'null'] },
                serviceName: { type: 'string' },
                manageToken: { type: 'string' },
                manageUrl: { type: 'string', format: 'uri' },
              },
            }),
            '200': ok('Repetição da mesma chave: a primeira resposta, sem o token', {
              type: 'object',
              properties: { replayed: { const: true } },
            }),
            ...problems(403, 404, 409, 422, 429),
          },
        },
      },
      '/bookings/{token}': {
        parameters: [tokenParam],
        get: {
          summary: 'Consultar o agendamento',
          responses: {
            '200': ok('Agendamento', { $ref: '#/components/schemas/BookingView' }),
            ...problems(404, 429),
          },
        },
        patch: {
          summary: 'Remarcar',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: input(rescheduleSchema) } },
          },
          responses: {
            '200': ok('Remarcado', { $ref: '#/components/schemas/BookingView' }),
            ...problems(403, 404, 409, 422, 429),
          },
        },
        delete: {
          summary: 'Cancelar',
          responses: {
            '200': ok('Cancelado', {
              type: 'object',
              properties: { status: { const: 'cancelled' } },
            }),
            ...problems(403, 404, 409, 429),
          },
        },
      },
      '/bookings/{token}/ics': {
        parameters: [tokenParam],
        get: {
          summary: 'Arquivo de calendário (.ics)',
          responses: {
            '200': {
              description: 'iCalendar',
              content: { 'text/calendar': { schema: { type: 'string' } } },
            },
            ...problems(404, 429),
          },
        },
      },
    },
    components: { schemas: { BookingView, Problem } },
  }
}

export function GET() {
  return Response.json(document(), { headers: { 'cache-control': 'public, max-age=300' } })
}
