# Ayra: plataforma da clínica

Site público, área do paciente e `/admin` de uma clínica de pilates e fisioterapia em São Bernardo do Campo. Monólito modular em Next.js com Supabase.

**Estado:** Fases 1 a 3 concluídas localmente (fundação, autenticação da equipe, site público com medalhão 3D, agenda com agendamento online e `api/v1`). Autenticação real e preview dependem de contas Supabase e Vercel.

## Documentos
- [docs/plan.md](docs/plan.md): fases e riscos
- [docs/references.md](docs/references.md): o que as imagens de referência mostram
- [docs/content-gaps.md](docs/content-gaps.md): o que falta e os padrões provisórios
- [docs/design-direction.md](docs/design-direction.md): conceito, tokens, movimento
- [docs/architecture.md](docs/architecture.md): camadas, fronteiras, RLS, jobs
- [docs/database.md](docs/database.md): ERD, invariantes da agenda, estados
- [docs/security.md](docs/security.md): permissões, LGPD, ameaças, COFFITO
- [docs/operations.md](docs/operations.md): ambientes, custos, backup, Supabase Auth
- [docs/adr/](docs/adr/): decisões
- [docs/hosting-checklist.md](docs/hosting-checklist.md): o que o responsável faz para o preview (contas e painéis)

## Convenções
- Interface e documentação em pt-BR; código, tabelas e commits (Conventional Commits) em inglês.
- Uma branch por fase: `phase-N/<nome>`.
- Não inventar fatos sobre a clínica. O que faltar vira `[PREENCHER: ...]`, e o build de produção falha se sobrar algum.
- Antes de usar uma API de Next, Supabase, Drizzle, Tailwind ou R3F, ler a documentação da versão instalada.
- `referencias/` tem os originais: nunca servir, nunca versionar.

## Fronteiras (impostas por lint)
- `modules/*/domain` é TypeScript puro: sem Next, React, Drizzle, Supabase ou Zod.
- Um módulo só importa outro pelo `index.ts` dele.
- `app/**` (pages, Server Actions, route handlers) é adaptador fino: contexto → Zod → caso de uso → traduz o `Result`.
- `serviceDb` (ignora o RLS) só em `app/api/internal/**`, `scripts/**` e `modules/*/infrastructure/jobs/**`.

## Invariantes da agenda (garantidas pelo banco)
1. Recurso exclusivo: `EXCLUDE USING gist` em `allocations`, `tstzrange [)`, intervalos já embutidos.
2. Recurso compartilhado: trigger com `FOR UPDATE` no recurso.
3. Capacidade da sessão: contador mais `CHECK`.
4. Paciente sem sobreposição: `EXCLUDE` em `enrollments.during`.
5. Agendar, debitar, auditar e enfileirar numa transação (`UnitOfWork`).
6. `Idempotency-Key` em toda criação.
7. `version` com concorrência otimista; `STALE_VERSION` em vez de sobrescrever.

Sob RLS, filtros de período usam comparações de `timestamptz` (leakproof, usam índice), não `&&` de intervalos; ver `docs/database.md` §9.

Datas: `timestamptz` no banco; cálculo e exibição em `America/Sao_Paulo` (configurável). Nunca o fuso do servidor.

## Comandos
- `pnpm dev` · `pnpm build` (falha com `[PREENCHER` se `APP_ENV=production`) · `pnpm start`
- `pnpm typecheck` · `pnpm lint` · `pnpm format`
- `pnpm test` (unitários e regras de lint) · `pnpm test:integration` (Postgres embutido, ou `TEST_DATABASE_URL`) · `pnpm test:e2e` e `pnpm test:e2e:staff` (depois do build; capturas em `test-results/screens`)
- Os E2E sobem `tests/e2e-staff/stack.ts`: Postgres embutido com seed fictício, um JWKS local no lugar do Supabase Auth e `next start` apontado para eles. Não precisa de Docker.
- `pnpm db:volume [saida.md]` (5 anos de agenda fictícia e `EXPLAIN` das consultas quentes; rodar ao mexer em consulta ou política da agenda)
- `pnpm db:start` / `pnpm db:reset` (Supabase CLI, precisa de Docker)
- `pnpm owner:create` (primeira responsável, lê o ambiente) · `pnpm demo:seed` (piloto: catálogo dos padrões provisórios e pacientes fictícios; recusa produção e clínica com dados)
- `pnpm media:build` (fotos de `referencias/` → `public/media`) · `pnpm brand:build` (ícones e OG) · `pnpm medallion:capture` (imagem estática do medalhão; precisa de servidor rodando)
- `pnpm dlx @lhci/cli@0.18 autorun` (Lighthouse com as metas; depois do build)

## Onde fica o quê
- DDL só em `supabase/migrations/*.sql`; `src/shared/db/schema` é espelho (teste de divergência).
- Toda página e Server Action do admin chama `requireStaff()`; layouts não autorizam.
- Cliente Auth admin (chave secreta) só em `modules/identity/infrastructure/admin-invitations.ts` (lint).
