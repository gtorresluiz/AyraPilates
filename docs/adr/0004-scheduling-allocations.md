# ADR-0004: Agenda baseada em alocações com constraint de exclusão

- Status: proposto
- Data: 2026-12-28

## Contexto
A agenda nunca pode aceitar dois atendimentos no mesmo recurso exclusivo e horário, nem passar da capacidade, mesmo com pedidos simultâneos.

## Decisão
- Toda ocupação (sessão, aparelho por aluno, bloqueio) vira linhas em `allocations(resource_id, during tstzrange '[)', exclusive, active)`, com os intervalos de preparação embutidos no `during`.
- `exclude using gist (resource_id with =, during with &&) where (active and exclusive)`.
- Recursos compartilhados: trigger com `for update` na linha do recurso e cálculo da sobreposição máxima.
- Capacidade da sessão: contador `active_enrollments` com `check (≤ capacity)`, atualizado por trigger.
- Sobreposição do paciente: `exclude` em `enrollments.during` (cópia da sessão).
- Pedido pendente segura a vaga; expira dentro da transação de agendamento e por `pg_cron`.

## Alternativas consideradas
- **Grade de slots pré-gerados com `unique (resource, slot)`**: simples, mas não lida bem com durações e intervalos variados nem com mudança de granularidade.
- **Lock consultivo por recurso e checagem na aplicação**: funciona, mas a garantia depende de todo caminho de código lembrar do lock.
- **Isolamento `serializable`**: garante, mas gera novas tentativas difíceis de traduzir em boa mensagem e não protege contra update direto.

## Consequências
- Desnormalizações justificadas (`exclusive`, `during` na inscrição, contador) mantidas por trigger e conferidas por teste.
- As mensagens de conflito dependem de mapear o nome da constraint para o código de domínio.
