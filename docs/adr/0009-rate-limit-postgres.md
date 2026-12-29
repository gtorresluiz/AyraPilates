# ADR-0009: Rate limiting em Postgres e antibot com Turnstile

- Status: proposto (depende da pergunta 6)
- Data: 2026-12-28

## Contexto
Em serverless, memória não serve. Precisamos limitar login, OTP e agendamento.

## Decisão
- Tabela `unlogged` `rate_limits(bucket, window_start, count)` e função `rate_limit_hit(bucket, limit, window)` com `insert … on conflict do update … returning count`. Uma ida ao banco que já usamos; sem novo fornecedor. Limpeza por `pg_cron`.
- Buckets por rota mais o IP (hash com sal diário) e por e-mail ou telefone (HMAC).
- Cloudflare Turnstile (gratuito) no agendamento público, no pedido de código do paciente e no login após falhas. Modo invisível ou gerenciado, para não incomodar.

## Alternativas consideradas
- **Upstash Redis**: mais rápido e tem biblioteca pronta, mas é mais um serviço (e mais um operador de dados).
- **Rate limit nativo do Supabase Auth**: cobre login e OTP, mas não o agendamento. Usamos os dois.

## Consequências
Volume de uma clínica: carga desprezível no Postgres. Se crescer, trocar a implementação atrás da porta `RateLimiter`.
