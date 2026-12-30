# Plano das fases e riscos

Cada fase tem uma branch (`phase-N/<nome>`), PRs pequenos com Conventional Commits e capturas de tela, e termina com o CI verde e um resumo curto. A ordem segue o briefing com dois ajustes, justificados abaixo.

## Fases

### Fase 0: descoberta e projeto (esta)
Entregues: `references.md`, `content-gaps.md`, `design-direction.md`, `architecture.md`, `database.md`, `security.md`, ADRs 0001–0009, este plano e o `CLAUDE.md`. **Parada para aprovação.**

### Fase 1: fundação
1. Repositório (`pnpm`, Node 22 LTS), Next 16.5, TS `strict` + `noUncheckedIndexedAccess`, ESLint flat com fronteiras, Prettier, Vitest e Playwright configurados.
2. Validação de env com Zod, `.env.example` comentado, varredura de segredos (gitleaks) no CI.
3. Supabase CLI local; primeira migration com extensões, `clinics`, `clinic_settings`, `memberships`, `staff_profiles`, `audit_log`, `idempotency_keys`, `rate_limits`, funções `app.*` e RLS forçada. Teste de isolamento que enumera as tabelas.
4. `userDb` e `serviceDb` (ADR-0003), `UnitOfWork`, `Result`, erros traduzidos, logger com redator, Sentry.
5. Auth da equipe: login, MFA TOTP obrigatório, convite, recuperação de senha, encerrar sessões, script `owner:create`. Paciente: link mágico e OTP (só a base).
6. Tokens e componentes base, `/dev/ui` (404 em produção). Decisão tipográfica com a logo vetorizada lado a lado (**aqui mostro original × SVG para aprovação**).
7. CI no GitHub Actions: tipos, lint, unitários, integração com Postgres real, E2E de fumaça, axe, build, auditoria de dependências. Preview na Vercel.
8. `docs/operations.md` com custos conferidos nas páginas oficiais, ambientes, RPO e RTO preliminares.

**Ajustes ao fechar a Fase 1 (2026-12-29):**
- Base do login do paciente (link mágico, OTP) foi para a Fase 4, junto da área do paciente: sem telas que a usem, seria código sem teste de ponta a ponta.
- `UnitOfWork` entra na Fase 3, com o primeiro caso de uso que atravessa módulos (agendar).
- Seed de desenvolvimento: só a clínica e a responsável (`owner:create`); o seed de volume vai para a Fase 3.
- Preview na Vercel e autenticação real dependem de um projeto Supabase de staging (gratuito), ainda não criado.

### Fase 2: site público
Páginas, entrada com a logo, 3D (medalhão e plano B, com capturas), imagens otimizadas, SEO local (metadados, `schema.org` `MedicalBusiness`/`Physiotherapy` conforme o tipo mais adequado, sitemap, OG), FAQ, Privacidade e Termos em rascunho. O agendamento aparece como link para o WhatsApp até a Fase 3. Lighthouse CI com as metas medidas. **Termina com demonstração em preview.**

**Resultado da Fase 2 (2026-12-29):**
- Páginas: Início, Pilates, Fisioterapia, Espaço e contato, Sobre, Dúvidas, Materiais (vazia, com estado vazio), Agendar (WhatsApp), Privacidade e Termos (rascunhos). O que falta aparece como `[PREENCHER]` e bloqueia o build de produção.
- Fotos: só do espaço, sem pessoas (fotos da Mayara aguardam autorização, G-S5). AVIF e WebP sem metadados, gerados por `pnpm media:build`.
- Medalhão 3D: o "AYRA" ficou em relevo saliente baixo (12 unidades do SVG, cerca de 2% do diâmetro) em vez de baixo-relevo escavado: com luz rasante a leitura é a mesma, e a geometria sai da extrusão direta do SVG aprovado, sem operação booleana. O plano B (arco em madeira) não foi necessário.
- Metas do Lighthouse móvel medidas e impostas no CI (`lighthouserc.json`): desempenho ≥ 0,85 (medido: 0,86 a 0,90), acessibilidade 1,0, boas práticas ≥ 0,95, CLS ≤ 0,02 (medido: 0). LCP observado localmente: 0,27 s; o LCP simulado em 4G lento fica entre 2,8 e 3,5 s porque o título espera a Bodoni e os scripts do framework. Fica como aviso (meta de 2,5 s) para reavaliar com o site no domínio real.
- SEO: metadados por página, `Physiotherapy` em schema.org, sitemap, robots, imagem de compartilhamento. Fora de produção tudo é `noindex`.
- Falta a demonstração em preview: depende de uma conta Vercel (G-I2).

### Fase 3: agenda
1. Domínio puro e testes primeiro: disponibilidade, transições, recorrência, regras de prazo e fuso.
2. Migrations da agenda com as constraints e os testes de concorrência (20 → 1 e N vagas → N).
3. Catálogo: serviços, profissionais, salas, aparelhos, expediente, bloqueios, feriados.
4. Pacientes: tabela no servidor, ficha, duplicados, CSV auditado.
5. Calendário do admin: dia (celular primeiro), semana, mês e lista; arrastar com alternativa por teclado e formulário; conflito antes de salvar com sugestões.
6. Agendamento online (site) + `api/v1` + OpenAPI + `.ics` + link de remarcar.

**Resultado (2026-12-29, branch `phase-3/scheduling`):** os seis itens feitos, mais o job noturno das séries e o seed de volume com os planos em `database.md` §9. O volume derrubou a agenda semanal de 82–90 ms para 12–14 ms (condições `leakproof` sob RLS). Ficam para a Fase 4: o débito de créditos na mesma transação e turmas pelo site (G-O16).

### Fase 4: operação
Hoje, pacotes e livro-razão, financeiro, notificações (outbox, Resend, modelos, `wa.me`), área do paciente, materiais e CMS.

### Fase 5: clínico e indicadores
Prontuário com criptografia, imutabilidade e adendos; consentimentos versionados; direitos do titular; indicadores com definição e drill-down.

### Fase 6: pré-lançamento
Revisão de segurança (OWASP), acessibilidade e desempenho; teste de restauração registrado; guia ilustrado para a Mayara; README; runbook; lista final de pendências.

### Ajustes propostos à ordem
- **A criptografia de campo (ADR-0006) entra na Fase 3**, junto com `patients`, porque o CPF é cifrado desde o primeiro cadastro. Fazer isso depois exigiria migrar dados já em claro.
- **O seed de volume para o `EXPLAIN ANALYZE` entra na Fase 3**, não na 6, para que os índices nasçam certos.

## Riscos

| # | Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|---|
| R1 | Contagem de aparelhos e salas errada → recursos da agenda errados | Média | Alto | Pergunta 1; os recursos são editáveis, mas mudar `sharing` com alocações futuras é bloqueado. Confirmar antes da Fase 3 |
| R2 | Falta do CREFITO e de textos reais trava a publicação | Alta | Médio | `[PREENCHER` visível; build falha; lista em `content-gaps.md` |
| R3 | Metas de Lighthouse com 3D ativo no celular intermediário | Média | Médio | 3D fora do hero, carregado depois do conteúdo, DPR limitado, poster estático; medir cedo na Fase 2 e cortar o que for preciso |
| R4 | TypeScript 7 incompatível com alguma ferramenta | — | — | Resolvido: mantido o TS 5.9 (ADR-0002) |
| R5 | Supabase gratuito pausa por inatividade e quebra a demonstração | Alta | Baixo | Aviso no `operations.md`; produção só no Pro |
| R6 | Custos de produção (Vercel Pro, Supabase Pro, domínio) não aprovados | Média | Alto | Pergunta 3; sem dados reais antes da aprovação |
| R7 | Perda da chave de criptografia | Baixa | Crítico | ADR-0006; cópias offline; teste de restauração inclui a chave |
| R8 | Interpretação jurídica (guarda, bases legais, publicidade de preço, assinatura do prontuário) | Média | Alto | Itens ⚖️ em `security.md`; validar antes de dados reais |
| R9 | Logo só em bitmap: vetorização imperfeita | Média | Médio | Pergunta 5; comparação lado a lado antes de usar |
| R10 | Fotos em baixa resolução para hero em tela larga | Alta | Baixo | Composição em arco com a foto menor que a tela; pedir fotos novas (G-W6) |
| R11 | Mudanças rápidas nas APIs (Next 16, Supabase SSR, R3F) | Alta | Médio | Ler a doc da versão instalada antes de cada uso; travar no lockfile |
| R12 | Complexidade da recorrência ("esta e as próximas") gerar inconsistência de crédito | Média | Alto | Testes de propriedade (saldo = soma do livro-razão após sequências aleatórias de operações) |
| R13 | A Mayara não conseguir usar o admin no celular | Média | Alto | Tela Hoje e visão de dia projetadas para o celular; sessão de uso com ela ao fim da Fase 3 |
| R14 | E-mail sem domínio próprio cai em spam ou nem pode ser enviado pelo Resend | Alta | Médio | Pergunta 2 |
