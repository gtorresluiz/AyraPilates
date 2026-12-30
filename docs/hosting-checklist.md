# Hospedagem do piloto: o que você precisa fazer

Objetivo: um **piloto apresentável**, com dados fictícios e a **sua** conta como responsável, num endereço fixo do Vercel para mandar à Mayara. Nada aqui tem custo, nada precisa de dados dela, e nenhum paciente real entra.

Nenhuma senha ou chave passa pelo chat: o que é secreto vai para o arquivo `.env.staging.local`, na raiz do projeto. Ele nunca é enviado ao GitHub.

## 1. GitHub

- [x] Ativar o GitHub Actions.
- [x] Abrir o pull request de `phase-3/scheduling` para `main`.
- [ ] Quando o CI ficar verde no PR, clicar em **Merge pull request**. O Vercel publica o que está no `main`.

## 2. Supabase: criar o projeto (cerca de 10 min)

O Supabase guarda o banco de dados e o login. O plano gratuito basta para o piloto.

1. Abra supabase.com, clique em **Start your project** e entre com **Continue with GitHub**.
2. Se ele pedir uma organização, crie com qualquer nome (por exemplo, "Ayra"), tipo **Personal**, plano **Free**.
3. Clique em **New project** e preencha:
   - **Name:** `ayra-staging`;
   - **Database Password:** clique em **Generate a password**, depois em **Copy**, e guarde a senha no seu gerenciador de senhas. Ela é necessária no passo 5 e não aparece de novo;
   - **Region:** **South America (São Paulo)**.
4. Clique em **Create new project** e espere 1 a 2 minutos até o painel abrir.
5. **String de conexão:** clique no botão **Connect**, no topo do painel.
   - Na aba **Connection String**, procure o bloco **Session pooler** e copie a linha que começa com `postgresql://`.
   - No `.env.staging.local`, cole em `DATABASE_SERVICE_URL=` e troque `[YOUR-PASSWORD]` pela senha do passo 3. Os colchetes saem junto.
6. **Endereço e chaves:** no menu da esquerda, abra a engrenagem **Project Settings**.
   - **Data API:** copie a **Project URL** para `NEXT_PUBLIC_SUPABASE_URL=`.
   - **API Keys:** copie a chave **publishable** (começa com `sb_publishable_`) para `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` e a **secret** (começa com `sb_secret_`, clique no olho para revelar) para `SUPABASE_SECRET_KEY=`.
7. **Sua conta de demonstração**, no mesmo arquivo:
   - `OWNER_EMAIL=`: o seu e-mail;
   - `OWNER_FULL_NAME=`: o nome que aparece no sistema;
   - `OWNER_INITIAL_PASSWORD=`: uma senha provisória de 12 ou mais caracteres. No primeiro login o sistema pede para trocá-la e para ativar o código do celular.
8. Salve o arquivo e escreva no chat: **"staging preenchido"**.

## 3. O que eu faço em seguida (sem você)

1. Confiro o arquivo sem exibir os valores.
2. Peço a sua confirmação e aplico a estrutura do banco no projeto novo e vazio.
3. Crio a senha do usuário da aplicação e a `DATABASE_URL`, e completo o arquivo.
4. Crio a clínica e a sua conta (`pnpm owner:create`).
5. Preencho a demonstração (`pnpm demo:seed`): 3 serviços, sala e aparelhos, 2 turmas fixas, cerca de 25 atendimentos nas próximas duas semanas e 12 pacientes obviamente fictícios ("Paciente Teste 0001").

## 4. Supabase: configurações de login (5 min, depois do passo 3)

No menu da esquerda, **Authentication**:

- [ ] **Sign In / Providers → Email:** desligar **Allow new users to sign up** e pôr **12** em **Minimum password length**. Salvar.
- [ ] **Multi-Factor:** deixar **TOTP (App Authenticator)** em **Enabled**.
- [ ] **Hooks → Add hook → Customize Access Token (JWT) Claims:** tipo **Postgres**, schema `public`, função `custom_access_token_hook`. Salvar.
- [ ] **URL Configuration:**
  - **Site URL:** o endereço do piloto no Vercel (passo 5);
  - **Redirect URLs → Add URL:** o mesmo endereço seguido de `/admin/auth/confirm`.
  - Não use um curinga do tipo `*.vercel.app`: ele aceitaria sites de qualquer pessoa.

## 5. Vercel (o projeto já existe)

O erro do primeiro deploy foi só falta das variáveis. Ele também foi feito a partir do `main` antigo, da Fase 2.

- [ ] **Settings → Environment Variables:**
  - Clique em **Import .env** e cole o conteúdo do `.env.staging.local` **sem** as linhas `DATABASE_SERVICE_URL` e `OWNER_*`.
  - Marque **Production** e **Preview**.
  - O arquivo traz `APP_ENV=preview`: o piloto fica fora do Google e mostra os avisos "A confirmar" em vez de travar o build.
- [ ] Acrescente `NEXT_PUBLIC_SITE_URL` com o endereço do piloto. Ele aparece em **Settings → Domains**, algo como `https://ayra-pilates.vercel.app`.
- [ ] Depois do merge do passo 1, abra **Deployments**, clique em **⋯** no deploy mais recente do `main` e escolha **Redeploy**.
- [ ] Abra o endereço, entre em `/admin` com a sua conta, troque a senha e cadastre o código no app autenticador do celular (Google Authenticator, Microsoft Authenticator ou 1Password).
- [ ] Mande o endereço à Mayara junto com o documento de pendências dela.

## 6. Opcional

- [ ] **Cloudflare Turnstile** (gratuito): a proteção contra robôs do formulário de agendamento.
  - Crie um widget para o domínio do piloto.
  - Cadastre as chaves no Vercel: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY`.
  - Sem elas, o piloto funciona sem o desafio.

## Antes de dados reais (não fazer agora)

- Planos pagos: Supabase Pro, com backup diário, e Vercel Pro (ver `operations.md` §2). **Depende da sua confirmação.**
- Domínio `.com.br`, projeto Supabase de **produção** separado, com segredos próprios e chave de criptografia guardada offline (ADR-0006), e e-mail próprio (Resend).
- Respostas da Mayara (documento "Ayra: o que falta da sua parte") e a lista de pré-lançamento da Fase 6.
