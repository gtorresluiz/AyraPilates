# Lacunas de conteúdo

Tudo o que o site ou o sistema precisa e que **não** está nas referências. Regras:

- Conteúdo público que falta aparece como `[PREENCHER: descrição]`, visível em desenvolvimento e preview. **O build de produção falha se sobrar algum `[PREENCHER`** (checagem no CI e no `next build`).
- Valores operacionais (horários, durações, regras) entram como **configuração editável no admin**, com o padrão abaixo. Ficam marcados como "padrão não confirmado" na tela de configurações até a Mayara revisar.
- Os horários padrão **não aparecem no site público** sem confirmação.

Status: `faltando` · `padrão provisório` · `confirmado`.

## Identidade e dados legais

| ID | Item | Onde aparece | Status | Valor ou padrão |
|---|---|---|---|---|
| G-L1 | Nome oficial ("&" ou "e") | NAP, schema.org, títulos | faltando | Proposta: "Ayra Pilates & Fisioterapia" |
| G-L2 | Razão social e CNPJ (ou CPF, se for profissional autônoma) | Rodapé, Termos, Privacidade (controlador dos dados) | faltando | — |
| G-L3 | Número do CREFITO da Mayara | Rodapé, Sobre, prontuário (obrigatório pela COFFITO 424/2013 e 414/2012) | faltando | **Sem ele não há publicação** |
| G-L4 | Responsável técnica (é a própria Mayara?) | Rodapé | faltando | Presumido: Mayara Brito |
| G-L5 | Encarregado de dados (DPO) e canal do titular | Política de privacidade | faltando | Proposta: Mayara, e-mail da clínica |
| G-L6 | Revisão jurídica de Privacidade, Termos e prazo de guarda do prontuário | Páginas legais, configuração de retenção | faltando | Rascunho meu, marcado "a validar com jurídico" |

## Contato e localização

| ID | Item | Onde aparece | Status | Valor ou padrão |
|---|---|---|---|---|
| G-C1 | Endereço | Contato, rodapé, schema.org | confirmado (cartão) | Tv. Daré, 74, sala 101, Rudge Ramos, São Bernardo do Campo/SP |
| G-C2 | CEP | schema.org, Contato | faltando | — |
| G-C3 | Telefone e WhatsApp | Botão de WhatsApp, rodapé | confirmado (cartão); **falta confirmar se o número é WhatsApp** | (11) 98304-7688 |
| G-C4 | E-mail público | Rodapé | confirmado (cartão) | ayra.fisiopilates@outlook.com |
| G-C5 | Domínio próprio | URL, envio de e-mails | faltando | Pergunta 2 |
| G-C6 | Referências para chegar (estacionamento, portaria, acessibilidade do prédio, elevador) | Espaço/Como chegar | faltando | Importante para quem tem mobilidade reduzida |
| G-C7 | Coordenadas para o mapa | Contato | faltando | Obter com a Mayara ou por geocodificação manual. Nada de chamada automática a serviço externo com dados da clínica sem aprovação |

## Sobre a Mayara e a clínica

| ID | Item | Status |
|---|---|---|
| G-S1 | Formação (instituição, ano) | faltando |
| G-S2 | Formação em Pilates e especializações | faltando |
| G-S3 | Tempo de experiência e áreas de interesse (pós-operatório, gestantes, coluna...) | faltando |
| G-S4 | História da clínica, quando abriu e o porquê do nome "Ayra" | faltando |
| G-S5 | Confirmar que as fotos `56-1`, `57*` e `58` são da Mayara, e registrar o consentimento de uso de imagem | faltando |
| G-S6 | Texto de apresentação na voz da Mayara | padrão provisório: eu reescrevo a partir do perfil e ela revisa |

## Serviços e preços

| ID | Item | Status | Padrão (seção 14 do briefing) |
|---|---|---|---|
| G-P1 | Lista de serviços oferecidos | padrão provisório | Avaliação, Fisioterapia, Pilates |
| G-P2 | Avaliação | padrão provisório | 60 min, individual |
| G-P3 | Fisioterapia | padrão provisório | 50 min, individual, 10 min de intervalo depois |
| G-P4 | Pilates | padrão provisório | 50 min, turma de até 3, 10 min de intervalo depois |
| G-P5 | Pilates individual (existe?) | faltando | — |
| G-P6 | Preços por serviço | faltando | **Não publicar preço** sem confirmação. Na interface, campo obrigatório no admin |
| G-P7 | Planos e pacotes (mensal 1x, 2x, 3x por semana? pacote de N sessões? validade?) | faltando | Pergunta 7 |
| G-P8 | Formas de pagamento aceitas | faltando | Padrão no admin: Pix, cartão, dinheiro |
| G-P9 | Convênios e reembolso (emite recibo para reembolso?) | faltando | — |
| G-P10 | Atendimento domiciliar? | faltando | Presumido: não |

## Operação e agenda

| ID | Item | Status | Padrão |
|---|---|---|---|
| G-O1 | Profissionais | padrão provisório | 1: Mayara (`owner` e `therapist`) |
| G-O2 | Expediente | padrão provisório | Seg a sex, 7h às 20h; sábado, 8h às 12h. **Não publicar** |
| G-O3 | Salas | padrão provisório | 1 ("Estúdio") |
| G-O4 | Aparelhos e quantidades | padrão provisório | 1 Cadillac, 1 Reformer, 1 Chair, 1 Ladder Barrel, 1 espaldar. Pergunta 1 |
| G-O5 | Metragem | faltando | — |
| G-O6 | Confirmação de agendamento online | padrão provisório | Manual; o pedido segura a vaga por 12 h |
| G-O16 | Turmas pelo site | padrão provisório | O site agenda só atendimentos individuais. Entrar em turma pelo site depende dos créditos (Fase 4); até lá, pelo WhatsApp |
| G-O7 | Antecedência | padrão provisório | Mínimo 2 h, máximo 60 dias |
| G-O8 | Cancelamento sem perda de crédito | padrão provisório | Até 24 h antes |
| G-O9 | Efeito de falta e de cancelamento tardio | padrão provisório | Consome o crédito |
| G-O10 | Reposição: existe? Com que validade? | padrão provisório | Sim, 30 dias. Proposta minha, a confirmar |
| G-O11 | Granularidade dos horários oferecidos | padrão provisório | 30 min |
| G-O12 | Lista de espera | padrão provisório | Ligada para turmas |
| G-O13 | Feriados considerados (nacionais, SP, São Bernardo do Campo) | padrão provisório | Lista nacional mais municipais de SBC, editável |
| G-O14 | Fuso | padrão provisório | `America/Sao_Paulo` |
| G-O15 | Prazo de guarda do prontuário | padrão provisório | 20 anos após o último registro. **Validar com jurídico** |

## Conteúdo do site

| ID | Item | Status |
|---|---|---|
| G-W1 | Perguntas frequentes reais (o que levar, roupa, primeira vez, idade mínima, gestantes...) | faltando. Eu proponho perguntas e a Mayara responde |
| G-W2 | Textos de Pilates e Fisioterapia: o que é tratado, como é a sessão | faltando. Rascunho sem promessa de resultado, revisado por ela |
| G-W3 | Materiais iniciais (artigos, exercícios, PDFs) | faltando. Seção começa vazia, com estado vazio desenhado |
| G-W4 | Depoimentos | **Não haverá** até existirem depoimentos reais autorizados (COFFITO 532/2021) |
| G-W5 | Foto da fachada ou da entrada feita pela clínica | faltando |
| G-W6 | Fotos em maior resolução (≥ 2400 px no lado maior) para o hero | faltando. Desejável, não bloqueante |
| G-W7 | Logo em vetor original | resolvido: vetorização de `51-1` aprovada em 2026-12-29 (`public/brand/`) |
| G-W8 | Licença da ilustração do cartão | faltando. Sem ela, não uso a figura |
| G-W9 | Imagem de compartilhamento (OG) | resolvido: `src/app/opengraph-image.jpg` (`pnpm brand:build`) |

## Integrações e contas

| ID | Item | Status |
|---|---|---|
| G-I1 | Conta GitHub e repositório | faltando |
| G-I2 | Conta Vercel (Hobby para demo, Pro para produção) | faltando |
| G-I3 | Projeto Supabase de staging e de produção | faltando |
| G-I4 | Conta Resend com domínio verificado | depende de G-C5 |
| G-I5 | Sentry | faltando (plano gratuito basta para começar) |
| G-I6 | Proteção antibot (Cloudflare Turnstile) | Pergunta 6 |
