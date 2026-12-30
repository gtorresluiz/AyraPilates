# Banco de dados

PostgreSQL 17 no Supabase (`sa-east-1`). Drizzle para schema e consultas; **SQL manual versionado** para constraints de exclusão, triggers, funções, RLS e grants. Tudo o que é garantia fica no banco; a aplicação só antecipa a mensagem.

Convenções:

- Tabelas e colunas em inglês e `snake_case`. PK `id uuid default gen_random_uuid()`.
- **Toda tabela de negócio tem `clinic_id uuid not null`** e `unique (clinic_id, id)`. Toda FK entre tabelas de negócio é composta: `(clinic_id, x_id) references x (clinic_id, id)`. Uma linha da clínica A não consegue apontar para a B nem por erro de aplicação.
- Instantes em `timestamptz`. Horas de regra (expediente, série) em `time` mais o fuso da clínica. Datas de calendário (feriado, data da ocorrência) em `date`.
- Dinheiro em `bigint` de centavos, com `check (amount_cents >= 0)` onde couber.
- `created_at`, `updated_at` (trigger) e `version int` nas entidades editáveis no admin (concorrência otimista, invariante 7).
- Soft delete (`deleted_at`) só onde há valor histórico: pacientes, serviços, recursos, profissionais e conteúdo. Únicos parciais `where deleted_at is null`.
- Extensões: `btree_gist`, `pg_trgm`, `unaccent`, `pgcrypto`, `pg_cron` e `pg_net` (confirmar a disponibilidade no plano na Fase 1).

## 1. ERD

Dividido em quatro diagramas para ficar legível. Atributos resumidos; `clinic_id` está em todas as tabelas de negócio e foi omitido dos diagramas.

### 1.1 Plataforma e identidade

```mermaid
erDiagram
  clinics ||--o{ memberships : "tem"
  clinics ||--|| clinic_settings : "configura"
  auth_users ||--o{ memberships : "participa"
  auth_users ||--o| staff_profiles : "perfil"
  clinics ||--o{ audit_log : "registra"
  clinics ||--o{ idempotency_keys : ""
  clinics {
    uuid id PK
    text name
    text timezone "America/Sao_Paulo"
  }
  clinic_settings {
    uuid clinic_id PK
    int min_lead_minutes "120"
    int max_lead_days "60"
    int cancel_deadline_hours "24"
    text late_cancel_effect "consume|refund"
    text no_show_effect "consume|refund"
    int makeup_validity_days
    int slot_granularity_minutes "30"
    bool waitlist_enabled
    int clinical_retention_years "20"
    int version
  }
  memberships {
    uuid id PK
    uuid user_id FK
    app_role role "owner|receptionist|therapist"
    timestamptz revoked_at
  }
  staff_profiles {
    uuid user_id PK
    text full_name
    text crefito "obrigatorio p/ therapist"
    text crefito_region
  }
  audit_log {
    bigint id PK
    timestamptz occurred_at
    uuid actor_user_id
    text action "create|update|delete|read|export|..."
    text entity_type
    uuid entity_id
    text[] changed_fields
    jsonb diff "sem conteudo clinico"
    uuid correlation_id
  }
  idempotency_keys {
    text scope PK
    text key PK
    bytea request_hash
    jsonb response
    timestamptz expires_at
  }
```

### 1.2 Catálogo e agenda

```mermaid
erDiagram
  services ||--o{ service_requirements : "exige"
  equipment_types ||--o{ resources : "classifica"
  equipment_types ||--o{ service_requirements : "pool"
  resources ||--o{ working_hours : "expediente"
  resources ||--o{ schedule_exceptions : "excecao"
  resources ||--o{ allocations : "ocupado por"
  blocks ||--o{ allocations : "gera"
  sessions ||--o{ allocations : "gera"
  enrollments ||--o{ allocations : "gera (aparelho por aluno)"
  services ||--o{ sessions : "instancia"
  recurring_series ||--o{ sessions : "materializa"
  recurring_series ||--o{ series_exceptions : "pula"
  recurring_series ||--o{ series_members : "alunos fixos"
  sessions ||--o{ enrollments : "inscricoes"
  patients ||--o{ enrollments : ""
  sessions ||--o{ waitlist_entries : ""

  services {
    uuid id PK
    text name
    text modality "individual|group"
    int duration_minutes
    int buffer_before_minutes
    int buffer_after_minutes
    int capacity
    bigint price_cents
    bool online_booking
    text confirmation "auto|manual"
    int hold_minutes "720"
  }
  service_requirements {
    uuid id PK
    uuid service_id FK
    text scope "session|per_enrollment"
    text resource_kind "professional|room|equipment"
    uuid resource_id "fixo, opcional"
    uuid equipment_type_id "pool, opcional"
    int quantity
  }
  resources {
    uuid id PK
    text kind "professional|room|equipment"
    text name
    uuid user_id "se professional"
    uuid equipment_type_id
    text sharing "exclusive|shared"
    int capacity
  }
  working_hours {
    uuid id PK
    uuid resource_id FK
    smallint weekday
    time start_local
    time end_local
    date valid_from
    date valid_to
  }
  schedule_exceptions {
    uuid id PK
    uuid resource_id FK
    date on_date
    time start_local "null = fechado o dia todo"
    time end_local
  }
  blocks {
    uuid id PK
    text scope "clinic|resource"
    uuid resource_id
    tstzrange during
    text reason "holiday|vacation|day_off|maintenance|other"
  }
  allocations {
    uuid id PK
    uuid resource_id FK
    uuid session_id
    uuid enrollment_id
    uuid block_id
    tstzrange during "inclui intervalos"
    bool exclusive "copia de resources.sharing"
    bool active
  }
  recurring_series {
    uuid id PK
    uuid service_id FK
    uuid professional_resource_id FK
    smallint[] weekdays
    time start_local
    date starts_on
    date ends_on
    uuid split_from_series_id
    int version
  }
  series_exceptions {
    uuid series_id PK
    date occurrence_date PK
    text reason "block|conflict|manual_skip"
  }
  series_members {
    uuid id PK
    uuid series_id FK
    uuid patient_id FK
    date from_date
    date to_date
  }
  sessions {
    uuid id PK
    uuid service_id FK
    uuid series_id
    date occurrence_date
    bool detached_from_series
    uuid professional_resource_id FK
    timestamptz starts_at
    timestamptz ends_at
    tstzrange during "gerada [)"
    text status "scheduled|cancelled|completed"
    int capacity
    int active_enrollments
    int version
  }
  enrollments {
    uuid id PK
    uuid session_id FK
    uuid patient_id FK
    text status
    tstzrange during "copia da sessao"
    timestamptz hold_expires_at
    text source "admin|online|series"
    uuid patient_package_id
    bytea reschedule_token_hash
    int version
  }
  waitlist_entries {
    uuid id PK
    uuid session_id FK
    uuid patient_id FK
    timestamptz created_at
    timestamptz notified_at
  }
```

### 1.3 Pacientes, clínico e consentimentos

```mermaid
erDiagram
  patients ||--o{ care_team : ""
  patients ||--o{ consents : ""
  consent_documents ||--o{ consents : "versao aceita"
  patients ||--o{ clinical_evaluations : ""
  clinical_evaluations ||--o{ care_plans : ""
  patients ||--o{ progress_notes : ""
  enrollments ||--o| progress_notes : "evolucao da sessao"
  clinical_evaluations ||--o{ clinical_addenda : "adendo"
  progress_notes ||--o{ clinical_addenda : "adendo"
  patients ||--o{ patient_documents : ""
  patients ||--o{ data_subject_requests : ""

  patients {
    uuid id PK
    text full_name
    text search_name "f_unaccent(lower), gerada"
    text email
    text phone_e164
    date birth_date
    bytea cpf_enc
    smallint cpf_key_version
    bytea cpf_hmac
    text origin "instagram|indicacao|..."
    uuid user_id "acesso do paciente"
    date clinical_retention_until
    timestamptz deleted_at
    timestamptz anonymized_at
  }
  care_team {
    uuid patient_id PK
    uuid user_id PK
  }
  consent_documents {
    uuid id PK
    text purpose "treatment_terms|communication|image_use|privacy_notice"
    int version
    text body
    timestamptz published_at
  }
  consents {
    uuid id PK
    uuid patient_id
    uuid subject_user_id "equipe (uso de imagem)"
    text subject_name "terceiro sem cadastro"
    uuid document_id FK
    timestamptz granted_at
    timestamptz revoked_at
    text channel "online|presencial"
    uuid registered_by
  }
  clinical_evaluations {
    uuid id PK
    uuid patient_id FK
    uuid therapist_user_id
    bytea history_enc
    bytea physical_exam_enc
    bytea complementary_exams_enc
    bytea diagnosis_enc
    bytea prognosis_enc
    smallint key_version
    text status "draft|final"
    timestamptz finalized_at
    jsonb signature "nome completo + CREFITO no momento"
  }
  care_plans {
    uuid id PK
    uuid evaluation_id FK
    bytea goals_enc
    bytea conduct_enc
    int expected_sessions
    text status "draft|final"
    timestamptz finalized_at
    jsonb signature
  }
  progress_notes {
    uuid id PK
    uuid patient_id FK
    uuid enrollment_id FK
    bytea evolution_enc
    bytea intercurrences_enc
    smallint key_version
    text status "draft|final"
    timestamptz finalized_at
    jsonb signature
  }
  clinical_addenda {
    uuid id PK
    text target_type
    uuid target_id
    bytea content_enc
    timestamptz created_at
    jsonb signature
  }
  patient_documents {
    uuid id PK
    uuid patient_id FK
    text storage_path
    text mime
    bigint size_bytes
    bool clinical
  }
  data_subject_requests {
    uuid id PK
    uuid patient_id FK
    text kind "access|correction|export|deletion"
    text status
    timestamptz due_at
  }
```

### 1.4 Pacotes, financeiro, conteúdo e notificações

```mermaid
erDiagram
  package_plans ||--o{ package_plan_services : ""
  package_plans ||--o{ patient_packages : "vendido como"
  patients ||--o{ patient_packages : ""
  patient_packages ||--o{ credit_ledger : "movimentos"
  enrollments ||--o{ credit_ledger : "uso/estorno"
  patients ||--o{ charges : "a receber"
  patient_packages ||--o| charges : "cobranca da compra"
  charges ||--o{ payments : ""
  clinics ||--o{ expenses : ""
  clinics ||--o{ month_closings : ""
  content_items ||--o{ content_item_patients : "visivel para"
  content_items }o--o{ media_assets : "usa"
  media_assets }o--o| consents : "autorizacao de imagem"
  notification_templates ||--o{ outbox : ""
  outbox ||--o{ notification_deliveries : "tentativas"

  package_plans {
    uuid id PK
    text name
    text kind "credits|monthly"
    int credits
    int validity_days
    bigint price_cents
  }
  patient_packages {
    uuid id PK
    uuid patient_id FK
    uuid plan_id FK
    bigint price_cents "snapshot"
    timestamptz starts_at
    timestamptz expires_at
  }
  credit_ledger {
    uuid id PK
    uuid patient_package_id FK
    text kind "purchase|use|reversal|expiration|adjustment"
    int delta
    uuid enrollment_id
    uuid reverses_entry_id
    text reason
    uuid created_by
    timestamptz created_at
  }
  charges {
    uuid id PK
    uuid patient_id FK
    text description
    bigint amount_cents
    date due_on
    text status "open|paid|cancelled"
  }
  payments {
    uuid id PK
    uuid charge_id FK
    bigint amount_cents
    text method "pix|card|cash|transfer"
    timestamptz paid_at
    uuid registered_by
  }
  expenses {
    uuid id PK
    text category
    bigint amount_cents
    date spent_on
  }
  month_closings {
    date month PK
    timestamptz closed_at
    jsonb totals
  }
  content_items {
    uuid id PK
    text kind "article|exercise|pdf|video"
    text slug
    text title
    text body_html "sanitizado"
    text status "draft|scheduled|published|archived"
    timestamptz publish_at
    text visibility "public|patients|specific"
  }
  media_assets {
    uuid id PK
    text storage_path
    text alt
    bool shows_identifiable_person
    uuid image_consent_id
  }
  outbox {
    uuid id PK
    text event
    jsonb payload "so IDs"
    text status "pending|processing|sent|failed|dead"
    int attempts
    timestamptz next_attempt_at
    text dedupe_key
  }
```

## 2. Modelo da agenda

### 2.1 Conceitos no banco

| Conceito | Tabela | Observação |
|---|---|---|
| Recurso | `resources` | Profissional, sala ou unidade de aparelho. `sharing = exclusive` (capacidade 1) ou `shared` (capacidade N) |
| Serviço | `services` + `service_requirements` | Exigências por sessão (profissional, sala) ou por inscrição (um aparelho de um tipo para cada aluno) |
| Sessão | `sessions` | Ocorrência com início e fim. Avaliação e fisioterapia: capacidade 1. Pilates: capacidade N |
| Inscrição | `enrollments` | Paciente em uma sessão. **É ela que tem a máquina de estados do atendimento** (seção 3) |
| Alocação | `allocations` | Recurso ocupado num `tstzrange [)` **já incluindo os intervalos antes e depois** |
| Expediente | `working_hours` + `schedule_exceptions` | Hora local e dia da semana; exceções por data |
| Bloqueio | `blocks` → `allocations` | Folga, férias, feriado e manutenção geram alocações; nada é marcado por cima |
| Série | `recurring_series` + `series_members` + `series_exceptions` | Materializada em sessões para um horizonte (90 dias, estendido por job) |

### 2.2 Como cada tipo de serviço ocupa recursos

- **Individual** (avaliação, fisioterapia): ao agendar, cria a sessão (capacidade 1), as alocações de sessão (profissional e, se exigida, sala) e a inscrição, tudo na mesma transação.
- **Turma** (pilates): a clínica cria as turmas, normalmente como séries. A sessão aloca profissional e sala. O agendamento online lista as **sessões existentes com vaga** e cria só a inscrição. Se o serviço exige aparelho por aluno, a inscrição aloca uma unidade livre do tipo exigido (o sistema escolhe; o admin pode trocar).
- Proposta: o admin avisa quando a capacidade da turma passa do número de aparelhos do tipo exigido. Com 1 Reformer, uma turma de 3 só funciona se cada aluno usar um aparelho diferente (Reformer, Cadillac, Chair). É por isso que a pergunta 1 importa.

### 2.3 Intervalos de preparação

O `during` da alocação é `[starts_at − buffer_before, ends_at + buffer_after)`. A sessão em si guarda o horário real (`starts_at`, `ends_at`), que é o mostrado ao paciente.

- Fisioterapia das 10h às 10h50 com 10 min depois: alocação `[10:00, 11:00)`. Uma sessão às 11:00 **não** conflita (semiaberto). Uma às 10:55 conflita.
- Sem intervalo, 10h–11h e 11h–12h não conflitam.

## 3. Máquina de estados da inscrição

```mermaid
stateDiagram-v2
  [*] --> pending: pedido online (confirmação manual)
  [*] --> confirmed: criado pela equipe ou confirmação automática
  pending --> confirmed: confirmar
  pending --> cancelled: cancelar (paciente ou equipe)
  pending --> expired: prazo vencido (sistema)
  confirmed --> checked_in: check-in
  confirmed --> cancelled: cancelar
  confirmed --> no_show: marcar falta (após o início)
  no_show --> confirmed: desfazer falta (mesmo dia, com motivo)
  checked_in --> completed: concluir
  completed --> [*]
  cancelled --> [*]
  expired --> [*]
```

- Estados que **ocupam vaga e recurso**: `pending`, `confirmed`, `checked_in`. `completed` também conta para a sobreposição do paciente (invariante 4), para impedir lançar retroativamente dois atendimentos no mesmo horário.
- Estados da **sessão**: `scheduled → completed` (quando todas as inscrições saem de `confirmed`/`checked_in`) ou `scheduled → cancelled` (cancela as inscrições ativas em cascata, com estorno de crédito).
- As transições ficam numa tabela no domínio (`from`, `event`, `to`, guarda). Toda transição fora dela devolve `INVALID_TRANSITION`. Os testes cobrem **todas** as combinações de estado e evento, válidas e inválidas.
- Um trigger no banco repete a validação (`enrollments_validate_transition`) como segunda linha de defesa contra update direto.

Efeito sobre o crédito (configurável em `clinic_settings`):

| Transição | Crédito |
|---|---|
| Agendar com pacote | `use −1` na mesma transação |
| `pending → expired` | `reversal +1` |
| `→ cancelled` antes do prazo | `reversal +1` |
| `→ cancelled` depois do prazo | conforme `late_cancel_effect` (padrão: mantém o débito); marca `late_cancel = true` |
| `→ no_show` | conforme `no_show_effect` (padrão: mantém) |
| `no_show → confirmed` | se tinha estornado, debita de novo |

## 4. Invariantes e as constraints que as garantem

| # | Invariante | Garantia no banco | Por quê assim |
|---|---|---|---|
| 1 | Recurso exclusivo sem duas alocações ativas sobrepostas | `allocations`: `exclude using gist (resource_id with =, during with &&) where (active and exclusive)` | Só a constraint resiste a duas transações simultâneas; checar antes na aplicação tem janela de corrida. `[)` faz sessões encostadas não colidirem. |
| 1a | `exclusive` da alocação igual ao do recurso | Trigger `allocations_copy_sharing` no insert; trigger em `resources` impede mudar `sharing` com alocações ativas futuras | Desnormalização necessária: o predicado de um `exclude` parcial não pode consultar outra tabela. |
| 2 | Recurso compartilhado respeita a capacidade | Trigger `allocations_check_shared_capacity` (before insert/update, quando `not exclusive`): `select … from resources where id = $1 for update` serializa as inscrições daquele recurso; depois calcula a **sobreposição máxima simultânea** no intervalo (varredura pelos pontos de início) e rejeita se passar de `capacity` | Contar todas as alocações que tocam o intervalo seria restritivo demais (duas que não se tocam entre si não somam). O lock por linha do recurso é barato com o volume de uma clínica. |
| 3 | Sessão não ultrapassa a capacidade | `sessions.active_enrollments int not null`, `check (active_enrollments between 0 and capacity)`. Trigger em `enrollments` faz `update sessions set active_enrollments = active_enrollments ± 1` ao entrar ou sair de um estado ativo | O `update` trava a linha da sessão e serializa inscrições concorrentes; o `check` falha na (N+1)-ésima. Desnormalização (contador) justificada: dá garantia sem lock de tabela e acelera a listagem de vagas. Um teste compara o contador com `count(*)`. |
| 4 | Paciente sem duas inscrições ativas sobrepostas | `enrollments.during` (cópia da sessão, mantida por trigger quando a sessão muda de horário) e `exclude using gist (clinic_id with =, patient_id with =, during with &&) where (status in ('pending','confirmed','checked_in','completed'))` | Mesmo motivo da 1. A cópia de `during` é desnormalização necessária para a constraint. |
| 4a | Paciente uma vez por sessão | `unique (session_id, patient_id) where status in (…ativos…)` | Permite reinscrever após cancelar. |
| 5 | Agendar, debitar, auditar e notificar juntos | Um caso de uso e uma transação (`UnitOfWork`); `audit_log` e `outbox` são escritos com o mesmo `tx` | Atomicidade do Postgres. Notificação externa só sai **depois** do commit, pelo outbox. |
| 6 | Idempotência | `idempotency_keys` com PK `(clinic_id, scope, key)`, inserida na mesma transação; o `request_hash` diferente para a mesma chave devolve `IDEMPOTENCY_CONFLICT`; a repetição devolve a resposta gravada | Duplo clique ou nova tentativa de rede não cria dois agendamentos. Expira em 24 h (limpeza por job). |
| 7 | Edição concorrente detectada | `version int` com `update … where id = $1 and version = $2 returning …`; zero linhas devolve `STALE_VERSION`. Trigger incrementa `version` | Concorrência otimista; o admin mostra "Alguém alterou este agendamento enquanto você editava" com as diferenças. |
| — | Sessão com fim depois do início | `check (ends_at > starts_at)`; `during` gerado `tstzrange(starts_at, ends_at, '[)')` | |
| — | Alocação com exatamente um dono | `check (num_nonnulls(session_id, enrollment_id, block_id) = 1)` | |
| — | Recurso exclusivo tem capacidade 1 | `check (sharing = 'shared' or capacity = 1)` | |
| — | Expediente coerente | `check (end_local > start_local)`; `exclude using gist (resource_id with =, weekday with =, daterange(valid_from, valid_to, '[]') with &&, int4range(start_min, end_min) with &&)` sobre colunas geradas em minutos desde a meia-noite, para não haver faixas sobrepostas | |

### Pedidos pendentes e o prazo

Uma constraint não pode depender de `now()`. Por isso:

1. Toda transação de agendamento começa com `select expire_stale_holds(clinic_id, array[resource_ids], now())`. A função marca como `expired` as inscrições `pending` com `hold_expires_at <= now()` que ocupam esses recursos, libera as alocações e devolve o crédito. A vaga vencida fica disponível na hora, para quem está tentando agendar.
2. O `pg_cron` roda `expire_stale_holds(null, null, now())` a cada 5 min para limpar o resto e notificar.
3. A função é idempotente (só age em `pending` vencido) e grava auditoria com ator "sistema".

## 5. Recorrência

- Uma série guarda regra em hora local: dias da semana, `start_local`, `starts_on`, `ends_on` e o fuso da clínica (via `clinic_id`). A conversão para `timestamptz` acontece na geração, ocorrência por ocorrência, com o fuso da clínica (`(occurrence_date + start_local) at time zone tz`). Mudança de horário de verão, se voltar a existir, é absorvida aqui.
- **Materialização:** sessões futuras são criadas até 90 dias à frente. `unique (series_id, occurrence_date)` torna a geração idempotente. Um job diário estende o horizonte.
- **Conflitos na geração** (feriado, férias, outro compromisso): a ocorrência não é criada e vira `series_exceptions(reason = 'block' | 'conflict')`. O admin vê a lista "3 aulas da turma de terça não foram geradas: 21/04 (feriado), …" e decide. Nada é descartado em silêncio.
- **Alunos fixos** (`series_members`): ao gerar a sessão, o sistema cria as inscrições deles, debitando crédito se o plano for por créditos.
- **"Só esta":** edita a sessão e marca `detached_from_series = true`. Regenerações futuras não mexem nela.
- **"Esta e as próximas":** encerra a série original em `data − 1` (`ends_on`), cria uma nova série a partir da data com os novos parâmetros (`split_from_series_id` aponta para a original), cancela as sessões futuras não destacadas da original **sem estornar crédito duas vezes** e gera as da nova. Tudo numa transação. O passado não muda.
- **"Todas":** igual a "esta e as próximas" a partir da próxima ocorrência não realizada. **O histórico nunca é alterado**; sessões passadas ficam como foram.
- Bloqueio criado depois da série (férias marcadas em março para julho): o caso de uso de bloqueio lista as sessões atingidas e exige uma decisão (cancelar e avisar, ou remarcar) antes de gravar. A constraint `exclude` impede o bloqueio por cima de alocações ativas, então a decisão é obrigatória.

## 6. Créditos: livro-razão

- `credit_ledger` é **somente acréscimo**: `revoke update, delete` de todos os papéis de aplicação e trigger `raise exception` em update e delete (proteção também contra o papel privilegiado por engano).
- Coerência de sinal: `check ((kind = 'purchase' and delta > 0) or (kind = 'use' and delta < 0) or (kind = 'reversal' and delta > 0 and reverses_entry_id is not null) or (kind = 'expiration' and delta < 0) or (kind = 'adjustment' and delta <> 0 and reason is not null))`.
- Sem estorno duplo: `unique (reverses_entry_id)`.
- Sem uso duplo da mesma inscrição: `unique (enrollment_id) where kind = 'use'` combinado com o estorno referenciando o uso. Para debitar de novo (desfazer falta), o novo `use` só é aceito se o anterior tiver sido estornado (checado na função `debit_credit`).
- **Saldo derivado**: view `patient_package_balances` com `sum(delta)`. Não existe coluna de saldo.
- Saldo nunca negativo: `debit_credit()` faz `select … from patient_packages where id = $1 for update`, soma, e só então insere. Uma constraint trigger `deferrable initially deferred` revalida a soma no commit como rede de segurança.
- Expiração: job diário insere `expiration` com o saldo restante dos pacotes vencidos (idempotente: um por pacote).
- Plano mensal (se a pergunta 7 confirmar): modelado como pacote com créditos por período, gerados no início de cada ciclo, mais a série recorrente com o aluno fixo. Assim tudo passa pelo mesmo livro-razão.

## 7. Financeiro

- `charges` (a receber) e `payments` (recebido, manual). O status de `charges` é derivado da soma de `payments` por trigger; pagamento parcial é permitido.
- `month_closings`: com o mês fechado, um trigger impede inserir, alterar ou excluir `payments` e `expenses` com data naquele mês. Correção entra como lançamento no mês aberto, com referência.
- Gateway e nota fiscal: portas `PaymentGateway` e `InvoiceIssuer` em `billing/application`, sem implementação nesta versão.

## 8. Clínico

- Campos clínicos em `bytea` cifrados na aplicação (AES-256-GCM, nonce de 96 bits por valor, `key_version` na linha, AAD = `clinic_id || table || column || row_id` para impedir copiar um texto cifrado para outra linha). ADR-0006.
- Imutabilidade: trigger `clinical_lock_when_final` rejeita `update` e `delete` quando `old.status = 'final'`. A única exceção é a reencriptação na rotação de chave: função `security definer` dedicada, que só troca `*_enc` e `key_version` e grava auditoria.
- Correção de um registro final: `clinical_addenda` com data e assinatura (nome completo e CREFITO no momento, em `signature jsonb`).
- Leitura de prontuário gera `audit_log(action = 'read')` no caso de uso, sem conteúdo.
- Guarda: `patients.clinical_retention_until = último registro clínico + clinical_retention_years`. Excluir paciente = anonimizar os dados cadastrais não clínicos e manter o clínico até a data. Uma rotina anual lista (não apaga) os prontuários vencidos para decisão da responsável.

## 9. Índices principais

Guiados pelas consultas. Todos começam por `clinic_id` quando a consulta filtra por ela.

| Consulta | Índice |
|---|---|
| Agenda por período | `sessions (clinic_id, starts_at)`; `sessions (clinic_id, professional_resource_id, starts_at)` |
| Conflito e disponibilidade por recurso | gist da constraint em `allocations (resource_id, during)` e índice `(clinic_id, resource_id) include (during) where active` |
| Inscrições do paciente | `enrollments (clinic_id, patient_id, during)` (gist da constraint 4) |
| Lista de pendentes a confirmar | `enrollments (clinic_id, hold_expires_at) where status = 'pending'` |
| Busca por nome sem acento | `gin (search_name gin_trgm_ops)`, com `search_name` gerada por `public.f_unaccent(lower(full_name))` (wrapper `immutable` sobre `unaccent` com dicionário explícito) |
| Busca por CPF | `unique (clinic_id, cpf_hmac) where deleted_at is null and cpf_hmac is not null` |
| Duplicados | trigram em nome + igualdade de telefone e de data de nascimento |
| Livro-razão | `credit_ledger (clinic_id, patient_package_id, created_at)` |
| Outbox | `outbox (next_attempt_at) where status in ('pending','failed')` |
| Auditoria | `audit_log (clinic_id, occurred_at desc)`; `audit_log (clinic_id, entity_type, entity_id)` |
| FKs | Índice em toda coluna de FK (Postgres não cria sozinho) |

### Volume e planos (Fase 3, 2026-12-29)

`pnpm db:volume [saida.md]` sobe um Postgres embutido, aplica as migrations, gera 5 anos de agenda fictícia (2 profissionais, 9 sessões por dia, segunda a sábado) e grava `explain (analyze, buffers)` das consultas quentes, cada uma no papel real (recepção, fisioterapeuta ou visitante, com RLS).

Carga: 58.248 sessões, 116.496 alocações, 58.248 inscrições, 2.000 pacientes e 346.410 linhas de auditoria.

| Consulta | Papel | Tempo | Plano |
|---|---|---|---|
| Agenda da semana, todas as profissionais | recepção | 12,5 ms | index scan em `sessions_clinic_time` |
| Agenda da semana, só a própria | fisioterapeuta | 13,6 ms | index scan em `sessions_clinic_time`; política filtra as alheias |
| Ocupação de 4 recursos em 5 dias | recepção | 33,3 ms | seq scan em `allocations` (ver abaixo) |
| Busca por nome sem acento | recepção | 0,8 ms | gin trigram |
| Histórico de um paciente | recepção | 2,5 ms | índice da constraint 4 |
| Pedidos aguardando confirmação | recepção | 0,07 ms | índice parcial de `hold_expires_at` |
| Snapshot público de 16 dias | visitante | 59 ms | função `security definer` |

**O que o volume ensinou.** Sob RLS, o Postgres só aplica antes da política (e só usa em índice) condições com operadores `leakproof`. Comparações de `timestamptz` são; `&&` de intervalos não é. A primeira versão da agenda (`starts_at < fim and ends_at > início`) não tinha limite inferior indexável e avaliava a política em todas as linhas: 82 a 90 ms. Trocar por `&&` piorou para 16 s. A solução:
- `sessions_max_length`: sessão dura no máximo 12 h, então a consulta acrescenta `starts_at > início − 12 h` e o btree resolve;
- as políticas de `sessions` e `recurring_series` avaliam `(select app.is_front_desk())` uma vez por consulta, e `is_own_resource` só para quem não é da recepção.

**Limite conhecido.** A leitura de ocupação por `allocations.during && janela` tem o mesmo problema, mas é linear e barata no volume previsto (33 ms com 116 mil alocações). Se crescer: ler a ocupação por uma função `security definer` estreita (como o snapshot público) ou arquivar alocações de sessões encerradas há mais de 1 ano.

## 10. RLS

- Ativada e **forçada** (`force row level security`) em toda tabela do schema `public` desde a primeira migration. O teste de isolamento enumera `pg_tables` e falha se alguma tabela não tiver RLS ou não tiver política.
- Funções auxiliares `stable`, `security definer`, com `search_path = ''`:
  - `app.current_clinic_id()` lê `auth.jwt()->>'clinic_id'`.
  - `app.has_role(role)` confere `memberships` ativas (não revogadas) na clínica da sessão e exige `aal2` para `owner` e `therapist`. Não lê papel do JWT.
  - `app.is_aal2()`.
  - `app.is_care_team(patient_id)`.
  - `app.current_patient_id()` resolve o paciente ligado a `auth.uid()`.
- Padrão de política: `using (clinic_id = (select app.current_clinic_id()) and <regra do papel>)`. O `(select …)` faz o Postgres avaliar uma vez por consulta.
- Regras por papel conforme a matriz em `security.md`. Destaques:
  - Tabelas clínicas: `has_role('therapist') and is_aal2() and is_care_team(patient_id)`, ou `has_role('owner')` com CREFITO cadastrado. **Nenhuma política para `receptionist`.** Paciente: nenhuma leitura direta; a cópia sai por um fluxo de pedido que gera o documento.
  - Financeiro: `owner` total; `receptionist` com `select`/`insert` em `payments` e `charges`, sem `delete`; `therapist` sem acesso.
  - `audit_log`: `insert` para o papel da aplicação; `select` só `owner`; nada de `update`/`delete` para ninguém.
- Papel `anon`: nenhuma tabela, só `execute` nas funções públicas de agendamento (migration `20261229000600_public_booking.sql`):
  - `app.public_services(slug)`: serviços com agendamento online.
  - `app.public_booking_snapshot(slug, service, from, to, ignore_session)`: janela de até 16 dias com política, recursos, expediente, exceções e intervalos ocupados, **sem dizer quem ocupa**. O cálculo de horários livres é o mesmo do domínio puro, rodando no servidor da aplicação.
  - `app.public_book_slot(...)`: idempotência primeiro; confere antecedência, recursos e expediente; acha o paciente por telefone ou e-mail ou cria com origem `site`; recusa um terceiro pedido pendente; insere sessão, alocações e inscrição numa transação. As constraints da seção 4 continuam sendo a defesa final.
  - `app.public_booking_replay`, `app.public_booking_by_token`, `app.public_cancel_by_token`, `app.public_reschedule_by_token`: pelo hash do token; prazo de cancelamento e mesmos recursos na remarcação.
  - As auxiliares (`app.resource_open`, `app.public_clinic`, …) não têm `execute` para ninguém além do dono.
- Sessões duram no máximo 12 h (`sessions_max_length`); ver a seção 9.

## 11. Migrations

- Todo o DDL é SQL escrito à mão em `supabase/migrations` (ADR-0010). O schema Drizzle é espelho tipado, conferido por teste de divergência.
- Só para frente. Nunca editar uma migration aplicada; correção é migration nova.
- Compatíveis com a versão anterior do app: expandir (coluna nova anulável), migrar (backfill), contrair (remover no deploy seguinte).
- Seed de desenvolvimento: pacientes com nomes obviamente fictícios ("Paciente Teste 0001", e-mails `@exemplo.test`, telefones `+55 11 90000-0001`), volume configurável. **Recusa rodar** se `APP_ENV = production` ou se a URL do banco for a de produção.
