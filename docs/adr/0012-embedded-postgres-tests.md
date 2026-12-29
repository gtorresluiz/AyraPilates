# ADR-0012: Testes de integração locais com PostgreSQL embutido e shim do Supabase

- Status: aceito
- Data: 2026-12-29

## Contexto
O ambiente de desenvolvimento atual é Windows sem administrador, sem Docker e sem WSL, então `supabase start` não roda localmente. Os testes de RLS e de concorrência precisam de um Postgres real.

## Decisão
- Localmente, `tests/setup/db-global.ts` sobe o `embedded-postgres` (binários oficiais do PostgreSQL 17) numa porta aleatória, aplica `tests/setup/supabase-shim.sql` (papéis `anon`, `authenticated`, `service_role`, `supabase_auth_admin`; `auth.uid()`, `auth.jwt()`, `auth.role()`; `auth.users` e `auth.sessions` mínimos; grants padrão) e depois as migrations.
- No CI, `supabase start` sobe a pilha real e os mesmos testes rodam com `TEST_DATABASE_URL`.
- Extensões disponíveis no embutido: `btree_gist`, `pg_trgm`, `unaccent`, `pgcrypto`. `pg_cron` e `pg_net` não existem: as migrations que os usam checam `pg_available_extensions` antes.

## Alternativas consideradas
- **Só no CI**: ciclo de feedback lento demais para RLS.
- **PGlite**: sem `btree_gist` completo e sem conexões concorrentes reais.

## Consequências
- O shim precisa acompanhar a semântica do Supabase; divergências aparecem no CI.
- Autenticação real (Supabase Auth, MFA, e-mails) não é testável localmente: fica para o projeto de staging.
