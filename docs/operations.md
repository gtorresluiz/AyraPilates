# Operações

Ambientes, segredos, custos, backup e rotinas. Preços conferidos nas páginas oficiais em 2026-12-28 (vercel.com/pricing, supabase.com/pricing); confira de novo antes de contratar.

## 1. Ambientes

| Ambiente | App | Banco | Dados |
|---|---|---|---|
| Local | `pnpm dev` | Supabase CLI (`pnpm db:start`, precisa de Docker) | Fictícios |
| Testes locais | Vitest | PostgreSQL embutido + shim (ADR-0012) | Gerados por teste |
| CI | GitHub Actions | `supabase start` | Gerados por teste |
| Preview | Vercel Preview | Projeto Supabase **staging** | Só fictícios |
| Produção | Vercel Production (`main`) | Projeto Supabase **produção** | Reais, só depois da lista de pré-lançamento |

Cada ambiente tem segredos próprios (`.env.example` lista todos). Nada é compartilhado entre staging e produção.

## 2. Custos

| Item | Demo (agora) | Antes de dados reais |
|---|---|---|
| Vercel | Hobby, US$ 0. Uso não comercial (política de uso justo da Vercel): serve só para demonstração | Pro, US$ 20/mês por assento de desenvolvedor, com US$ 20 de crédito de uso incluído |
| Supabase | Free, US$ 0: 500 MB de banco, pausa após 1 semana sem uso, **sem backup**, logs de 1 dia | Pro, a partir de US$ 25/mês: 8 GB de disco, US$ 10 de crédito de computação (uma instância Micro), backup diário guardado 7 dias, sem pausa |
| PITR (opcional) | — | US$ 100/mês por 7 dias de retenção |
| Domínio `.com.br` | — | cerca de R$ 40/ano no Registro.br (confirmar) |
| Sentry, Resend, Turnstile | planos gratuitos | reavaliar com o volume real |

O que exige o plano pago do Supabase, conforme a página de preços:
- **Tempo limite de sessão** (`sessions.timebox` e `inactivity_timeout` em `supabase/config.jsonc`): só no Pro. No Free valem só os tokens de 15 min e a revogação.
- MFA TOTP ("Basic MFA") e o Custom Access Token Hook estão no Free.

Nenhum serviço pago foi criado. Contratar depende de confirmação da Mayara.

## 3. Banco

- Migrations: `supabase/migrations`, só para frente (ADR-0010). Staging e produção recebem `supabase db push` em etapa própria do deploy, nunca no build.
- **Senha do `app_user`** por ambiente, fora das migrations, depois do primeiro push:
  ```sql
  alter role app_user with login password '<senha forte gerada para este ambiente>';
  ```
  A `DATABASE_URL` da aplicação usa `app_user` pelo pooler em modo transação (porta 6543).
- Rotinas `pg_cron` (migration `20261229000300_schedules.sql`): `purge-expired` diário às 03:17 UTC (chaves de idempotência vencidas, janelas de rate limit antigas).
- Job `extend-series` (migration `20261229000700_series_job.sql`): precisa de `pg_net` e de dois segredos no Vault de cada ambiente, criados à mão depois do primeiro push:
  ```sql
  select vault.create_secret('https://<domínio do ambiente>', 'app_url');
  select vault.create_secret('<mesmo valor de JOB_SECRET>', 'job_secret');
  ```
  Sem eles o job registra falha no `cron.job_run_details` e nada mais acontece.
- Variáveis sensíveis obrigatórias em produção: `FIELD_ENCRYPTION_KEYS`, `FIELD_ENCRYPTION_ACTIVE_VERSION`, `CPF_HMAC_KEY` (ADR-0006; guarda offline da chave), `JOB_SECRET`, `TURNSTILE_SECRET_KEY` e `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Valores diferentes em preview e produção.
- A função `app.revoke_membership` apaga linhas de `auth.sessions`. **Conferir no staging** que o dono das funções (`postgres`) tem esse privilégio no Supabase hospedado.

## 4. Backup e recuperação

| | Free | Pro | Pro + PITR |
|---|---|---|---|
| RPO (perda máxima) | tudo | 24 h | segundos a minutos |
| RTO (volta ao ar) | — | cerca de 1 h (restauração pelo painel) | cerca de 1 h |

Meta para dados reais: Pro com backup diário (RPO 24 h). PITR só se a Mayara achar que um dia de agenda perdido é inaceitável. Teste de restauração em staging antes do lançamento e a cada trimestre.

## 5. Autenticação (Supabase Auth)

Configurar no painel de staging e produção o mesmo que `supabase/config.jsonc` define localmente:
- Site URL e Redirect URLs: `https://<domínio>/admin/auth/confirm`.
- Cadastro aberto desligado; senha mínima de 12; TOTP ligado; proteção contra senhas vazadas (se o plano permitir).
- Hook `custom_access_token` → `public.custom_access_token_hook`.
- Modelos de e-mail de convite e recuperação: copiar de `supabase/templates/`.
- SMTP próprio (Resend) antes de produção: o SMTP padrão do Supabase tem limite baixo de envio.

## 6. Primeira responsável

```
OWNER_EMAIL=… OWNER_FULL_NAME=… OWNER_INITIAL_PASSWORD=… CLINIC_NAME=… pnpm owner:create
```
Recusa rodar se a clínica já tiver responsável. No primeiro acesso, troca de senha obrigatória e configuração do MFA. Apagar `OWNER_INITIAL_PASSWORD` do ambiente depois.

## 7. Incidentes

- Erros mostram um "código para suporte" (ID de correlação ou digest), que localiza a linha de log.
- Conta comprometida: a responsável encerra o acesso em `/admin/equipe` (revoga e derruba as sessões); a própria pessoa usa "Sair de todos os aparelhos".
