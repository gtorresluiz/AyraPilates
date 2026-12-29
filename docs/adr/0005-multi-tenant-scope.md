# ADR-0005: Multi-tenant mínimo (clinic_id + FK composta + RLS)

- Status: proposto
- Data: 2026-12-28

## Decisão
Toda tabela de negócio tem `clinic_id`, `unique (clinic_id, id)` e FKs compostas; o RLS isola por `clinic_id` vindo do JWT. **Não** construímos cadastro de clínicas, cobrança de assinatura nem seletor de clínica.

## O que faltaria para virar SaaS
1. Onboarding de clínica (criação, primeiro owner, configurações iniciais, seed de serviços) e exclusão com exportação.
2. Usuário em várias clínicas: seletor e troca de `clinic_id` nas claims (o hook já lê de `memberships`; faltaria escolher a clínica ativa).
3. Cobrança de assinatura (gateway, planos, inadimplência, bloqueio suave).
4. Domínio personalizado por clínica e site público multi-tenant (resolver a clínica pelo host; cache e ISR por tenant).
5. Chaves de criptografia por clínica (hoje uma chave de aplicação com AAD contendo `clinic_id`).
6. Limites e cotas por clínica (Storage, e-mails, rate limit por tenant).
7. Isolamento de dados mais forte, se exigido por contrato (schema ou banco por clínica).
8. Termos de operador (a plataforma passa a ser operadora de dados de várias controladoras) e DPA.
9. Observabilidade e suporte por tenant; impersonação auditada.

## Consequências
O custo hoje é pequeno (uma coluna e FKs compostas) e o teste de isolamento já prova a separação.
