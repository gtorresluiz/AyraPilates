# Segurança, LGPD e regras da profissão

Itens marcados com ⚖️ precisam de validação jurídica antes de entrar dados reais.

## 1. Matriz de permissões

Detalha a tabela da seção 8 do briefing por ação. A autorização acontece **duas vezes**: no caso de uso (que devolve `FORBIDDEN`) e no RLS. Esconder botão é só ergonomia.

Legenda: ✅ total · 🔸 parcial (ver nota) · — sem acesso.

| Recurso / ação | owner | receptionist | therapist | patient |
|---|---|---|---|---|
| **Agenda**: ver | ✅ | ✅ | 🔸 a própria (sessões em que é o profissional) | 🔸 as próprias inscrições |
| Agenda: criar, mover, cancelar | ✅ | ✅ | 🔸 a própria | 🔸 remarcar e cancelar as próprias, dentro das regras |
| Agenda: check-in, falta, concluir | ✅ | ✅ | 🔸 a própria | — |
| Confirmar pedido online | ✅ | ✅ | 🔸 a própria | — |
| Bloqueios e expediente | ✅ | ✅ | 🔸 os próprios | — |
| **Paciente**: ver cadastro | ✅ | ✅ | 🔸 do próprio time de cuidado | 🔸 o próprio |
| Paciente: criar e editar | ✅ | ✅ | 🔸 do próprio time de cuidado | 🔸 contato próprio |
| Paciente: exportar CSV | ✅ (auditado) | — (proposta: só owner) | — | — |
| Paciente: mesclar duplicados | ✅ | ✅ | — | — |
| **Prontuário**: ler | 🔸 se tiver CREFITO cadastrado | **—** | 🔸 do próprio time de cuidado, MFA ativo | 🔸 cópia por pedido formal |
| Prontuário: escrever, finalizar, adendo | 🔸 se tiver CREFITO | **—** | 🔸 do próprio time de cuidado | — |
| Documentos clínicos (arquivos) | igual ao prontuário | **—** | igual ao prontuário | — |
| Documentos não clínicos (termo assinado, recibo) | ✅ | ✅ | 🔸 time de cuidado | 🔸 os próprios |
| **Pacotes**: vender, ver saldo | ✅ | ✅ | 🔸 ver saldo dos próprios pacientes | 🔸 o próprio saldo |
| Ajuste manual de crédito | ✅ (motivo obrigatório) | — | — | — |
| **Financeiro**: registrar pagamento | ✅ | ✅ | — | — |
| Financeiro: consultar recebíveis | ✅ | ✅ | — | 🔸 os próprios |
| Financeiro: estornar, excluir, despesas, fechamento | ✅ | — | — | — |
| **Conteúdo**: editar, publicar | ✅ | 🔸 rascunho (proposta) | 🔸 rascunho (proposta) | — |
| Conteúdo: ver | ✅ | ✅ | ✅ | 🔸 público, de pacientes e os destinados a ele |
| **Notificações**: modelos | ✅ | — | — | — |
| Notificações: histórico | ✅ | ✅ (sem corpo) | — | — |
| **Indicadores** | ✅ | 🔸 operacionais (ocupação, faltas), sem receita | 🔸 os próprios | — |
| **Usuários, configurações, auditoria** | ✅ | — | — | — |
| Direitos do titular: atender pedido | ✅ | 🔸 registrar | — | 🔸 abrir pedido |

"Time de cuidado" (`care_team`): terapeuta que atendeu ou está designado ao paciente. Com uma profissional só, a regra é trivial hoje e fica certa quando entrar a segunda.

O MFA (`aal2`) é exigido para `owner` e `therapist` em qualquer rota do admin. É também condição das políticas RLS das tabelas clínicas e financeiras.

## 2. Mapa de dados pessoais

| Dado | Onde fica | Finalidade | Base legal (LGPD) ⚖️ | Proteção | Retenção ⚖️ |
|---|---|---|---|---|---|
| Nome, telefone, e-mail | `patients` | Agendar, contatar sobre o atendimento | Execução de contrato e procedimentos preliminares (art. 7º, V) | RLS; fora de logs | Enquanto ativo + 5 anos (prazo prescricional de consumo, art. 27 do CDC); depois, anonimização |
| Data de nascimento | `patients` | Identificação, prontuário | Tutela da saúde (art. 11, II, f) quando ligada ao prontuário; contrato no cadastro | RLS | Igual ao prontuário quando nele |
| CPF | `patients.cpf_enc` + `cpf_hmac` | Recibo para reembolso, identificação no prontuário | Obrigação legal e regulatória (art. 7º, II) / contrato | AES-256-GCM, HMAC para busca | Igual ao prontuário |
| Dados de saúde (avaliação, evolução, diagnóstico, exames, anexos) | tabelas `clinical_*`, Storage privado | Atendimento fisioterapêutico | Tutela da saúde por profissional de saúde (art. 11, II, f); guarda por obrigação regulatória (art. 11, II, a) | Cifrado, RLS restrito, leitura auditada | 20 anos após o último registro (configurável) ⚖️ |
| Agenda (horários, presença, faltas) | `sessions`, `enrollments` | Operação | Contrato | RLS | Igual ao cadastro |
| Pagamentos | `charges`, `payments` | Cobrança, obrigação fiscal | Contrato; obrigação legal (guarda fiscal) | RLS, sem dados de cartão | 5 anos (fiscal) ⚖️ |
| Consentimentos | `consents` | Prova do consentimento | Exercício regular de direitos (art. 7º, VI) | Somente acréscimo | Enquanto durar o tratamento + prazo prescricional |
| Comunicação de novidades | `consents(purpose = communication)` | Envio de materiais e novidades | **Consentimento** (art. 7º, I), revogável | Opt-in separado, desmarcado por padrão | Até a revogação |
| Uso de imagem | `consents(purpose = image_use)` + `media_assets` | Publicar foto no site | **Consentimento** + autorização de imagem (Código Civil, art. 20; COFFITO 532/2021) | O CMS bloqueia publicar sem o vínculo | Até a revogação; a revogação despublica |
| Lembretes de sessão | `outbox` | Lembrar do atendimento agendado | Execução de contrato (não é marketing) | O payload guarda só IDs | 90 dias |
| Auditoria | `audit_log` | Segurança e prestação de contas | Legítimo interesse e obrigação de segurança (art. 46) | Somente acréscimo, sem conteúdo clínico | 5 anos ⚖️ |
| IP e user agent no rate limit | `rate_limits` (tabela unlogged) | Antiabuso | Legítimo interesse | Hash do IP com sal rotativo; janela curta | Horas |
| Equipe (nome, e-mail, CREFITO) | `auth.users`, `staff_profiles` | Acesso e identificação nos registros | Contrato; obrigação regulatória (CREFITO no prontuário) | RLS | Enquanto vinculada; depois, mantida nos registros assinados |

**Sobre o "consentimento de atendimento" pedido no briefing:** discordo de tratá-lo como base legal LGPD. Para dados de saúde usados pela fisioterapeuta no atendimento, a base adequada é a tutela da saúde (art. 11, II, f). Se pedirmos consentimento e o paciente revogar, criamos a expectativa de apagar um prontuário que somos obrigados a guardar. Proposta: manter o **termo de ciência e consentimento para o tratamento** como documento **ético e clínico** (o paciente concorda com o plano e as condições, conforme o Código de Ética da fisioterapia), versionado e assinado, sem ser a base legal do tratamento de dados. O aviso de privacidade explica as bases. ⚖️

Formulário público: nome, telefone, e-mail, serviço e horário, mais o aceite do aviso de privacidade e dos termos. **Nada sobre saúde.** O campo "observações" fica fora por padrão, porque as pessoas escrevem diagnóstico ali.

## 3. Mapa de ameaças

STRIDE pelas superfícies, com a mitigação e onde ela é testada.

| Superfície | Ameaça | Mitigação | Teste |
|---|---|---|---|
| Agendamento público | Bot reserva todas as vagas (pedido segura vaga por 12 h) | Rate limit por IP e por telefone ou e-mail; Turnstile; limite de pedidos pendentes por contato (ex.: 2); prazo curto configurável | Integração e E2E |
| Agendamento público | Enumeração ("esse e-mail já é paciente?") | A resposta é idêntica para contato novo ou existente; o vínculo é feito no servidor | Teste que compara as respostas |
| Agendamento público | Corrida no mesmo horário | Constraint `exclude` | Teste de 20 concorrentes |
| Link de remarcar | Adivinhar ou reaproveitar o token | 256 bits, só o hash no banco, expira, uso limitado | Unitário |
| Login da equipe | Força bruta, credential stuffing | Rate limit em Postgres, Turnstile após falhas, MFA obrigatório, senha mínima de 12 caracteres e checagem contra senhas vazadas (recurso do Supabase Auth, se disponível no plano) | Integração |
| Código OTP do paciente | Força bruta | Rate limit por e-mail e por IP; o código expira; o Supabase limita as tentativas | Integração |
| Admin | Escalada (recepção lendo prontuário) | RLS sem política para `receptionist` + checagem no caso de uso + rota protegida | Teste por tela, ação, API e SQL direto |
| Admin | Recepcionista demitida com JWT válido | `has_role` confere `memberships.revoked_at`; revogação encerra as sessões | Integração |
| Multi-tenant | Clínica A lê dados da B | `clinic_id` + FK composta + RLS forçada | Teste que enumera as tabelas |
| Server Actions | CSRF | Checagem de origem nativa do Next; `sameSite=lax`; rotas de mutação da API exigem cabeçalho e origem | E2E |
| Rich text no CMS | XSS armazenado | Sanitização no servidor com lista de permissões; CSP com nonce e sem `unsafe-inline` | Unitário com payloads conhecidos |
| Upload | Arquivo malicioso, PDF com script, imagem gigante | Checagem de *magic bytes*, tipos permitidos, tamanho máximo, reprocessamento de imagens (remove EXIF), bucket privado, URLs assinadas curtas, `Content-Disposition: attachment` para PDF | Integração |
| Logs, Sentry | Vazamento de dados pessoais | Redator único; `sendDefaultPii: false`; sem replay | Unitário do redator |
| E-mail | Dado sensível no assunto ou na prévia | Assunto genérico ("Seu horário na Ayra"); corpo sem dado clínico | Snapshot dos templates |
| Chave de criptografia | Perda (perde os dados) ou vazamento | ADR-0006: chave fora do banco, cópia offline, rotação versionada | Teste de rotação |
| Service key | Vazamento para o cliente | `server-only`; lint proíbe importar em `ui/` e `app/**/page.tsx` de client components; varredura de segredos no CI | Lint e CI |
| Dependências | Supply chain | Lockfile, `pnpm audit` no CI, Renovate com agrupamento, sem scripts de instalação desconhecidos (`onlyBuiltDependencies`) | CI |
| Backups | Restauração nunca testada | Teste de restauração na Fase 6, com registro | Runbook |

OWASP Top 10: revisão item por item na Fase 6, com evidência.

## 4. Proteção técnica (resumo)

- CSP com nonce gerado no proxy, `strict-dynamic`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'none'`. Exceções explícitas para Turnstile, Sentry e Supabase, e para os domínios de vídeo incorporado se houver vídeos.
- HSTS com `max-age` de 2 anos, `includeSubDomains` e `preload` só depois do domínio próprio.
- Cookies de sessão `httpOnly`, `secure`, `sameSite=lax` e prefixo `__Host-` onde a biblioteca permitir.
- Zod em toda entrada (formulários, search params, route params, corpo de API, payload de job).
- Drizzle e SQL parametrizado; nenhuma concatenação de SQL.
- Rate limiting em Postgres (ADR-0009), com chaves por IP (hash), por e-mail ou telefone (HMAC) e por rota. Agendamento público:
  - horários: 120 consultas por IP a cada 10 min;
  - criar pedido: 10 por IP por hora e 5 por contato por dia;
  - gerenciar pelo link: 30 por IP a cada 10 min;
  - no banco: no máximo 2 pedidos pendentes por paciente.
- Turnstile (Cloudflare) no formulário e na API de criação; obrigatório em produção (o servidor não sobe sem `TURNSTILE_SECRET_KEY` e `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). A CSP só libera `challenges.cloudflare.com` quando a chave existe.
- Link de remarcação: token de 32 bytes, guardado só como hash, apagado ao cancelar e inútil depois do horário. Não aparece em log nem em assunto de e-mail.

## 5. Prontuário (COFFITO 414/2012)

Checklist, coberto por campos obrigatórios para finalizar:

- [x] Identificação do paciente (do cadastro, com snapshot no registro final)
- [x] História clínica (queixa principal, HMA, antecedentes)
- [x] Exame físico
- [x] Exames complementares
- [x] Diagnóstico fisioterapêutico
- [x] Prognóstico fisioterapêutico
- [x] Plano terapêutico com quantidade provável de atendimentos
- [x] Evolução de cada atendimento, com intercorrências
- [x] Identificação do profissional: nome completo e CREFITO no próprio registro (snapshot)
- [x] Registro final imutável; correção por adendo datado e assinado
- [x] Guarda: 20 anos por padrão (Lei 13.787/2018), configurável, nunca apagado por exclusão comum ⚖️

Assinatura: nesta versão, "assinatura" é a finalização autenticada com MFA, mais o snapshot do nome e do CREFITO e o carimbo de tempo do servidor. **Não é assinatura digital ICP-Brasil.** A Lei 13.787/2018 trata da digitalização com certificado; se a clínica quiser prontuário exclusivamente eletrônico com validade plena, avaliar a integração com certificado digital. ⚖️ Registrado como risco.

## 6. Publicidade (COFFITO 424/2013 e 532/2021)

- Nome e CREFITO da responsável técnica no rodapé de todas as páginas. **O build de produção falha sem CREFITO** (vira `[PREENCHER`).
- Sem promessa de cura ou resultado e sem antes e depois. Lista de termos vetados para revisão de texto: "cura", "elimina a dor", "garantido", "resultado em X sessões".
- Sem depoimento inventado. A seção de depoimentos nem existe até haver depoimentos reais com autorização.
- O CMS só publica imagem marcada como "mostra pessoa identificável" se houver um consentimento de imagem vinculado e não revogado. A revogação despublica.
- Preços: a publicidade de preço é tema sensível nas resoluções do COFFITO. Proposta: não publicar preço no site e informar na avaliação ou pelo WhatsApp. ⚖️
