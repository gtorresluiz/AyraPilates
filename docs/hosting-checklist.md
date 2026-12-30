# Hospedagem: o que você precisa fazer (primeiro momento)

Objetivo desta etapa: um **preview de demonstração**, com dados fictícios, para mostrar à Mayara. Nada aqui é produção e nada tem custo. Marque cada item ao concluir.

Nenhuma senha ou chave precisa passar pelo chat: o que for secreto vai para o arquivo `.env.staging.local`, que está na raiz do projeto e nunca é enviado ao GitHub.

## 1. GitHub

- [x] Ativar o GitHub Actions no repositório.
- [ ] Abrir a execução do CI que falhou (**Actions → CI → Build and E2E → passo "Lighthouse CI"**) e colar no chat as últimas linhas em vermelho. Localmente esse passo passa; preciso do log para corrigir sem afrouxar as metas.
- [ ] Abrir um pull request de `phase-3/scheduling` para `main` (botão **Compare & pull request** na página do repositório). Ainda **não** fazer o merge: o PR serve para o CI rodar na Fase 3.

## 2. Supabase: projeto de staging (cerca de 10 min)

- [ ] Entrar em supabase.com com a conta do GitHub.
- [ ] **New project**:
  - Nome `ayra-staging`;
  - Região **South America (São Paulo)**;
  - Plano **Free**;
  - Clicar em **Generate a password** e guardar a senha no gerenciador de senhas.
- [ ] Preencher no `.env.staging.local`:
  - `STAGING_PROJECT_REF`: o código que aparece na URL do painel, em `supabase.com/dashboard/project/<código>`;
  - `STAGING_DB_PASSWORD`: a senha do passo anterior;
  - `NEXT_PUBLIC_SUPABASE_URL`: em **Project Settings → Data API**;
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY`: em **Project Settings → API Keys**.
- [ ] Avisar no chat: "staging criado". **Daqui eu assumo** o banco: migrations (com a sua confirmação), senha do `app_user`, segredos do Vault e conta da Mayara.
- [ ] Mandar o **e-mail** que a Mayara vai usar para entrar no admin. Ela recebe a senha inicial por um canal combinado com você, nunca por este chat.

## 3. Supabase: configurações de login (depois que eu aplicar as migrations, cerca de 5 min)

Em **Authentication** no painel do staging:

- [ ] **Sign In / Providers → Email**: desligar **Allow new users to sign up** e definir a senha mínima em **12** caracteres.
- [ ] **Multi-Factor**: deixar **TOTP** ligado.
- [ ] **Hooks → Customize Access Token (JWT) Claims**: ligar e escolher a função `public.custom_access_token_hook`.
- [ ] **URL Configuration**:
  - Site URL: o endereço fixo do preview, que o Vercel mostra no passo 4;
  - Redirect URLs: esse mesmo endereço seguido de `/admin/auth/confirm`.
  - Não use um curinga do tipo `*.vercel.app`: ele aceitaria sites de qualquer pessoa.
- [ ] **Emails → Templates**: colar os modelos de convite e de recuperação que estão em `supabase/templates/`.

## 4. Vercel (cerca de 10 min)

- [ ] Entrar em vercel.com com a conta do GitHub, no plano **Hobby**. Ele é gratuito e serve para demonstração, sem uso comercial.
- [ ] **Add New → Project** e importar `gtorresluiz/AyraPilates`. Na permissão do GitHub, liberar **só esse repositório**. Não mudar nada nas opções de build.
- [ ] O primeiro deploy vai falhar por falta de variáveis. É esperado.
- [ ] **Settings → Environments → Production → Branch Tracking**: trocar `main` por `production`, um branch que não existe. Assim nada vai para produção sem a sua decisão.
- [ ] **Settings → Environment Variables → Import .env**: colar o conteúdo do `.env.staging.local` e marcar **só Preview**. Pode deixar de fora as linhas `STAGING_DB_PASSWORD` e `STAGING_PROJECT_REF`.
- [ ] Acrescentar `NEXT_PUBLIC_SITE_URL` com o endereço fixo do preview: em **Deployments**, é o domínio que termina em `-git-phase-3-scheduling-….vercel.app`.
- [ ] **Deployments → Redeploy** no último deploy do branch.
- [ ] Manter **Deployment Protection** ligada. Para mostrar à Mayara, use **Share** e crie um link de acesso.

## 5. Opcional nesta etapa

- [ ] **Cloudflare Turnstile** (gratuito), a proteção contra robôs do formulário de agendamento.
  - Criar um widget para o domínio do preview.
  - Pôr as chaves no Vercel: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY`.
  - Sem elas, o preview funciona sem o desafio. Na produção, elas são obrigatórias.

## Fica para antes de dados reais (não fazer agora)

- Planos pagos: Supabase Pro, com backup diário, e Vercel Pro (ver `operations.md` §2). **Depende da sua confirmação.**
- Domínio `.com.br` no Registro.br.
- Projeto Supabase de **produção** separado, com segredos próprios e chave de criptografia guardada offline (ADR-0006).
- E-mail próprio (Resend) para convites e lembretes.
- Lista de pré-lançamento da Fase 6.
