# Arquitetura

Monólito modular em Next.js com Clean Architecture por módulo. Um repositório, um deploy e um banco. Decisões registradas em `docs/adr/`.

## 1. Visão geral

```mermaid
flowchart LR
  subgraph Browser
    S[Site público]:::pub
    P[Área do paciente]
    A[/admin/]
  end
  subgraph Vercel gru1
    RSC[Server Components\ne Server Actions]
    API[api/v1\nroute handlers + OpenAPI]
    JOB[api/internal/jobs\nprotegido por segredo]
    UC[Casos de uso\nmodules/*/application]
  end
  subgraph Supabase sa-east-1
    PG[(Postgres\nRLS + constraints)]
    AUTH[Auth]
    ST[Storage privado]
    CRON[pg_cron]
  end
  RES[Resend]
  SEN[Sentry]

  S & P & A --> RSC
  S --> API
  RSC & API --> UC
  JOB --> UC
  UC -->|conexão do usuário, sujeita ao RLS| PG
  JOB -->|conexão privilegiada isolada| PG
  RSC --> AUTH
  UC --> ST
  CRON -->|pg_net, chamada com segredo| JOB
  UC -.outbox.-> RES
  RSC & API & JOB -.erros sem dados pessoais.-> SEN
  classDef pub fill:#F1F1E8,stroke:#11100E
```

## 2. Camadas e pastas

```
src/
  app/
    (site)/            site público: SSR/SSG, sem sessão obrigatória
    (patient)/conta/   área do paciente: sessão de paciente
    admin/             sessão de equipe + MFA
    api/v1/            disponibilidade e agendamento públicos, OpenAPI
    api/internal/      jobs e webhooks; nunca listados no OpenAPI público
    dev/ui/            catálogo do design system; 404 em produção
  modules/<módulo>/
    domain/            entidades, value objects, regras puras, erros de domínio
    application/       casos de uso, portas (interfaces), DTOs com Zod
    infrastructure/    repositórios Drizzle, adapters (Resend, Storage, crypto)
    ui/                componentes específicos do módulo
    index.ts           única superfície pública
  shared/
    ui/                design system (tokens, primitivos estilizados)
    db/                clientes Drizzle (usuário e privilegiado), schema, tx helpers
    auth/              sessão, papéis, MFA, contexto de requisição
    errors/            Result, AppError, códigos, tradução para pt-BR
    logger/            logs JSON com remoção de dados pessoais
    time/              fuso da clínica, conversões local ↔ UTC
    config/            env validado com Zod
```

Módulos: `identity`, `catalog`, `scheduling`, `patients`, `clinical`, `packages`, `billing`, `content`, `notifications`, `reporting`.

### Dependências permitidas

```mermaid
flowchart TB
  app --> mod_index[modules/*/index.ts]
  app --> shared
  mod_index --> application
  application --> domain
  infrastructure --> application
  infrastructure --> domain
  infrastructure --> shared_db[shared/db, shared/logger, ...]
  application --> shared_errors[shared/errors, shared/time]
  domain --> shared_errors
```

- `domain` não importa `next`, `react`, `drizzle-orm`, `@supabase/*`, `zod`, nem nada de `infrastructure` ou de outro módulo. Só TypeScript puro e `shared/errors` e `shared/time` (que também são puros).
- `application` depende de portas (interfaces) e não de implementações. A composição (injeção) acontece em `modules/<m>/index.ts`, que exporta casos de uso já montados para os adaptadores de `app/`.
- Um módulo usa outro só pelo `index.ts` dele. Exemplo: `scheduling` chama `packages.debitCredit(tx, ...)` exportado pelo `index.ts` de `packages`.
- **Fiscalização no CI:** `eslint-plugin-boundaries` (ou `dependency-cruiser`, escolha na Fase 1 conforme o suporte ao ESLint flat config da versão instalada), com regras por elemento (`domain`, `application`, `infrastructure`, `ui`, `index`, `app`, `shared`). Um teste de fumaça introduz uma violação proposital num fixture e confirma que o lint falha.

### Transações que atravessam módulos

Agendar debita crédito, grava auditoria e enfileira notificação **na mesma transação** (invariante 5). Para isso existe uma porta `UnitOfWork` em `shared/db`: o caso de uso de `scheduling` abre a transação e passa o `tx` às funções públicas de `packages`, `audit` e `notifications`. Os repositórios aceitam o `tx` como parâmetro. É a única forma de acoplamento transacional entre módulos e fica explícita na assinatura.

## 3. Adaptadores finos

Server Actions, route handlers e Server Components fazem só isto:

1. Obter o contexto (`RequestContext`: usuário, clínica, papel, correlação, fuso).
2. Validar a entrada com o schema Zod do caso de uso.
3. Chamar o caso de uso.
4. Traduzir o `Result`: sucesso para resposta ou estado; erro esperado para mensagem em pt-BR com código; erro inesperado para o handler único.

Nenhuma regra de negócio nesses arquivos. Um teste de arquitetura verifica que `app/**` não importa de `modules/*/domain` nem de `modules/*/infrastructure` diretamente.

## 4. Erros

```ts
type Result<T, E extends AppErrorCode = AppErrorCode> =
  | { ok: true; value: T }
  | { ok: false; error: { code: E; details?: Record<string, unknown> } };
```

- Códigos estáveis em inglês (`SLOT_TAKEN`, `CAPACITY_REACHED`, `PATIENT_OVERLAP`, `OUTSIDE_WORKING_HOURS`, `TOO_LATE_TO_CANCEL`, `INSUFFICIENT_CREDIT`, `STALE_VERSION`, `INVALID_TRANSITION`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `RATE_LIMITED`, `IDEMPOTENCY_CONFLICT`).
- Um dicionário único traduz cada código para pt-BR, com detalhes quando ajudam: "Esse horário acabou de ser reservado por outra pessoa. Os próximos livres são 9h30 e 10h30."
- Violações de constraint do Postgres (`23P01` exclusão, `23514` check, `23505` unique) são capturadas na infraestrutura e mapeadas para o código de domínio pelo nome da constraint. A checagem na aplicação dá a boa mensagem antes; a constraint é a garantia.
- Exceções: um `onRequestError` e `error.tsx` por segmento registram no Sentry (sem dados pessoais) e mostram "Algo deu errado do nosso lado. Código: `c-8f3a…`". O código é o ID de correlação propagado em `x-correlation-id`.

## 5. Acesso a dados e RLS

Detalhes em ADR-0003. Resumo:

- **`userDb`** (padrão): conexão pelo pooler do Supabase em modo transação (porta 6543, `prepare: false`). Toda consulta roda dentro de `withUser(ctx, async (tx) => …)`, que executa no início da transação:
  ```sql
  select set_config('request.jwt.claims', $claims, true);
  set local role authenticated;
  ```
  Assim `auth.uid()`, `auth.jwt()` e as políticas RLS valem para o Drizzle exatamente como valeriam para o PostgREST. As claims vêm do JWT da sessão **já verificado** no servidor (`supabase.auth.getClaims()` ou equivalente da versão instalada; nunca de `getSession()` sem verificação).
- **`serviceDb`**: papel privilegiado que ignora o RLS. Fica em `shared/db/service.ts`, importável **só** de `app/api/internal/**`, de `scripts/**` e de `modules/*/infrastructure/jobs/**`, regra imposta pelo lint. Usado em jobs (expirar pedidos, outbox, lembretes), migrations, seed e no script do primeiro `owner`.
- **Fluxo público de agendamento** (visitante sem conta): não usa `serviceDb`. Usa funções SQL `security definer` específicas e estreitas (`public_booking_snapshot(...)`, `public_book_slot(...)` e as de gerência por token; lista em `database.md` §10), com `search_path` fixo, que validam tudo internamente e só fazem aquilo. O snapshot devolve só intervalos ocupados; os horários livres saem do mesmo domínio puro que o admin usa, então as duas telas nunca divergem. O papel `anon` tem `execute` apenas nelas e nenhum acesso direto às tabelas.
- A service key do Supabase nunca é importada em código que possa ir para o cliente (`server-only` em todo `shared/db` e `shared/auth/server`).

## 6. Autenticação e sessão

- Equipe: e-mail e senha em `/admin/entrar`, com MFA TOTP obrigatório para `owner` e `therapist`. O nível `aal2` é exigido no servidor em toda rota `admin/**` desses papéis e também nas políticas RLS das tabelas clínicas e financeiras (`auth.jwt()->>'aal' = 'aal2'`).
- Convites: o `owner` convida; o convidado define a senha e configura o MFA no primeiro acesso. Não existe cadastro aberto.
- Primeiro `owner`: `pnpm owner:create`, que lê `OWNER_EMAIL` e `OWNER_INITIAL_PASSWORD` do ambiente, cria o usuário, força a troca da senha e do MFA no primeiro login e se recusa a rodar se já existir um `owner`.
- Paciente: link mágico ou código de 6 dígitos (OTP) por e-mail. A sessão de paciente nunca alcança `/admin`.
- Clínica no JWT via Custom Access Token Hook do Supabase (claim `clinic_id`). **Papéis não vão no JWT:** `app.has_role` lê `memberships` em toda consulta, então revogar vale na hora. Revogar também apaga `auth.sessions` da pessoa (fim dos refresh tokens), na mesma transação (`app.revoke_membership`). Tokens de acesso duram 15 min.
- Camada de acesso: `requireStaff()` (`src/shared/auth/staff.ts`) em toda página e Server Action do admin; decide entre entrar, sem acesso, verificação MFA, sem permissão ou liberar. Layouts não são fronteira de segurança.
- Primeiro acesso com senha criada por script: `app_metadata.must_change_password` leva a `/admin/nova-senha` antes de qualquer outra tela.
- Proxy (o antigo middleware, renomeado no Next 16; confirmar na versão instalada) só renova a sessão e redireciona. **Nunca autoriza.**

## 7. Agenda (resumo; detalhes em `database.md`)

- O domínio puro calcula disponibilidade (expediente − exceções − bloqueios − alocações ativas), valida transições de estado e gera ocorrências de séries recorrentes em hora local.
- A transação de agendamento: (1) expira pedidos vencidos dos recursos envolvidos; (2) trava as linhas dos recursos compartilhados e da sessão com `FOR UPDATE`; (3) insere a sessão e as alocações, ou a inscrição; (4) debita o crédito, se houver; (5) grava a auditoria; (6) insere no outbox; (7) grava a chave de idempotência. Commit.
- Constraint `EXCLUDE` é a última linha de defesa contra sobreposição.

## 8. API pública v1

- `GET /api/v1/services`, `GET /api/v1/availability?service&professional&from&to`, `POST /api/v1/bookings` (exige `Idempotency-Key`), `GET/PATCH/DELETE /api/v1/bookings/{token}` (remarcar e cancelar por link seguro).
- OpenAPI 3.1 servido em `/api/v1/openapi.json`. Os schemas saem de `z.toJSONSchema` (nativo do Zod 4, alvo draft 2020-12, que é o do OpenAPI 3.1): bastou, sem gerador extra.
- Token de remarcação: aleatório de 32 bytes; no banco só o hash (SHA-256); expira após o horário da sessão. A página `/agendar/gerenciar/<token>` responde com `Referrer-Policy: no-referrer` e `noindex`.
- **Sem cookie, sem CSRF clássico.** A API não lê sessão: quem age é quem tem o token ou quem cria um pedido novo. Mesmo assim, toda mutação exige `Content-Type: application/json` (um formulário de outro site não consegue enviar) e, se houver `Origin`, que seja a do próprio site. Erros em `application/problem+json`.
- Mesmos limites e o mesmo Turnstile do formulário do site (ver `security.md` §4).

## 9. Jobs

Ver ADR-0007. `pg_cron` no Postgres, com duas modalidades:

- **SQL puro** (sem sair do banco): expirar pedidos `pending` vencidos, a cada 5 min.
- **Chamada HTTP** via `pg_net` para `POST /api/internal/jobs/<nome>` com segredo no cabeçalho: processar o outbox (a cada 1 min) e enviar lembretes (a cada 15 min). O endpoint é idempotente: pega lotes com `FOR UPDATE SKIP LOCKED`, marca tentativas e usa backoff exponencial.

Implementado na Fase 3: `extend-series` (migration `20261229000700_series_job.sql`), diário às 04:41 UTC, chama `POST /api/internal/jobs/extend-series` com `Authorization: Bearer <JOB_SECRET>`. O handler compara o segredo em tempo constante e roda `extendAllSeries` sob a unidade de trabalho de sistema; criar ocorrências que já existem não faz nada (unicidade por série e data).

Isso não depende do cron da Vercel, que no plano Hobby roda no máximo uma vez por dia (conferir em `operations.md`).

## 10. Observabilidade

- Logs JSON com `level`, `msg`, `correlationId`, `clinicId`, `userId` (UUID interno, não e-mail), `route`, `durationMs` e `errorCode`. Um redator remove chaves conhecidas (`email`, `phone`, `cpf`, `name`, `notes`, `body`) e valores com aparência de e-mail, CPF ou telefone.
- Sentry com `sendDefaultPii: false`, `beforeSend` usando o mesmo redator (e removendo usuário, cookies, cabeçalhos e query string), sem tracing, sem Session Replay e sem breadcrumbs. Desligado sem DSN (`src/shared/observability/sentry-options.ts`). Sem analytics em `/admin` e `/conta`. Upload de source maps (`withSentryConfig`) fica para quando houver projeto e token do Sentry.
- No site público, se houver analytics, ele é sem cookies e só em `(site)`. Decisão adiada; não está no escopo.

## 11. Segurança transversal

Ver `security.md`: CSP com nonce (via proxy), HSTS, cookies, CSRF (Server Actions já checam a origem; as rotas `api/v1` com mutação exigem cabeçalho e origem verificados), rate limiting em Postgres (ADR-0009), Turnstile no agendamento público e no login (pergunta 6), sanitização de rich text (lista de permissões no servidor), upload com verificação de *magic bytes*.

## 12. Ambientes

| Ambiente | App | Banco | Dados |
|---|---|---|---|
| Local | `next dev` | Supabase CLI (Docker) | Seed fictício |
| Preview (por PR) | Vercel Preview | Projeto Supabase **staging**, compartilhado pelos previews | Só fictícios |
| Produção | Vercel Production (`main`) | Projeto Supabase **produção** | Reais, só depois da lista de pré-lançamento |

As migrations rodam em etapa própria do CD (não no build) e seguem expandir, migrar, contrair. Detalhes em `operations.md` (Fase 1).

## 13. Testes

| Nível | Ferramenta | O quê |
|---|---|---|
| Unitário | Vitest | Domínio puro: disponibilidade, recorrência, transições, regras de crédito, dinheiro, fuso |
| Integração | Vitest + Postgres real (Supabase CLI no CI) | Repositórios, constraints, RLS (enumerando as tabelas), concorrência (20 pedidos simultâneos), triggers de imutabilidade |
| Componente | Testing Library | Formulários, estados de tela |
| E2E | Playwright | Fluxo completo agendar → confirmar → check-in → evolução → concluir; capturas em 375, 768 e 1440 px |
| Acessibilidade | `@axe-core/playwright` | Todas as páginas e telas principais |
| Desempenho | Lighthouse CI | Site público em perfil móvel |

## 14. Versões de referência (consultadas em 2026-12-28)

| Pacote | `latest` no npm | Observação |
|---|---|---|
| next | 16.5.3 | |
| react / react-dom | 19.3.1 | `@react-three/fiber` 9.8 exige react `<19.4`: travar |
| typescript | 7.1.2 | Primeira linha nativa (Go). **Validar na Fase 1** o suporte de Next, ESLint (typescript-eslint) e Vitest; se houver atrito, usar a última 6.x e registrar em ADR |
| tailwindcss | 4.3.5 | |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | A 1.0 está em `rc`. Usar a estável 0.45 e reavaliar a 1.0 quando sair |
| @supabase/supabase-js / @supabase/ssr / supabase (CLI) | 2.121.0 / 0.12.7 / 3.8.0 | |
| zod | 4.6.7 | |
| motion | 15.0.3 | |
| three / @react-three/fiber / @react-three/drei | 0.188.0 / 9.8.2 / 10.7.9 | |
| @base-ui/react | 1.10.0 | ADR-0008 |
| react-hook-form | 7.94.0 | |
| @tanstack/react-table / @tanstack/react-query | 9.3.8 / 5.109.0 | |
| resend / @react-email/components | 6.51.2 / 1.0.12 | |
| vitest / @playwright/test | 5.1.2 / 1.66.1 | |
| @sentry/nextjs | 11.29.0 | |
| postgres (driver) | 4.4.0 | |

Antes de usar cada API, confiro a documentação da versão instalada; nada aqui substitui essa leitura.
