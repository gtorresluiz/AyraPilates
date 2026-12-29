# ADR-0007: Jobs periódicos com pg_cron (+ pg_net para os que chamam a aplicação)

- Status: proposto
- Data: 2026-12-28

## Contexto
Precisamos expirar pedidos (minutos), processar o outbox (minuto), enviar lembretes e estender as séries (diário). O cron da Vercel Hobby roda no máximo uma vez por dia (conferir nas páginas oficiais na Fase 1).

## Decisão
- `pg_cron` no próprio Postgres.
- Jobs puramente SQL (expirar pedidos, expirar créditos, limpar idempotência e rate limit) rodam como funções SQL.
- Jobs que precisam da aplicação (outbox com Resend, lembretes) chamam `POST /api/internal/jobs/<nome>` via `pg_net`, com `Authorization: Bearer <JOB_SECRET>` guardado no Vault do Supabase. O endpoint usa `serviceDb`, é idempotente, processa lotes com `for update skip locked` e devolve rápido.
- Confirmar na Fase 1 que `pg_cron` e `pg_net` estão disponíveis no plano gratuito do Supabase.

## Alternativas consideradas
- **Vercel Cron**: limitado no Hobby; no Pro serve como plano B.
- **Serviço de fila externo (QStash, Inngest)**: mais um fornecedor e mais um custo.

## Consequências
- O agendamento dos jobs fica numa migration versionada.
- Se o Supabase pausar por inatividade (plano gratuito), os jobs param junto: aceitável só na demonstração.
