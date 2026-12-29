# ADR-0003: Postgres no Supabase (sa-east-1) com Drizzle sujeito ao RLS

- Status: proposto
- Data: 2026-12-28

## Contexto
Precisamos de constraints fortes (exclusão com gist), RLS, Auth, Storage e dados no Brasil. Queremos o Drizzle pela tipagem e pela proximidade com o SQL, mas uma conexão Postgres direta ignora o RLS se usar papel privilegiado.

## Decisão
- Supabase em `sa-east-1`: Postgres, Auth e Storage com buckets privados e URLs assinadas.
- Drizzle ORM 0.45 (estável) e Drizzle Kit; SQL manual para `exclude`, triggers, funções, políticas e grants.
- **Duas conexões:**
  - `userDb`: pooler em modo transação; cada unidade de trabalho roda em transação com `set_config('request.jwt.claims', <claims verificadas>, true)` e `set local role authenticated`. O RLS vale como no PostgREST.
  - `serviceDb`: papel privilegiado, importável só por jobs, scripts e `api/internal`, regra de lint.
- Visitante anônimo agenda por funções `security definer` estreitas, com `execute` concedido ao `anon`; sem acesso às tabelas.
- Conferir na Fase 1, na documentação da versão instalada: o padrão oficial de RLS do Drizzle com Supabase, o modo do pooler (Supavisor) e o `prepare: false`.

## Alternativas consideradas
- **supabase-js (PostgREST) para tudo**: o RLS é nativo, mas transações entre várias tabelas e locks (`for update`) ficam difíceis; teríamos de mover tudo para RPC.
- **Drizzle com papel privilegiado e autorização só na aplicação**: um bug de autorização vira vazamento. Rejeitado pelo briefing e por mim.
- **Prisma**: mais distante do SQL e pior com constraints de exclusão.

## Consequências
- Um `set_config` por transação (custo desprezível).
- Os testes de RLS rodam contra o Postgres real com JWTs de teste de cada papel.
- A migração para Drizzle 1.0 fica para quando sair a versão estável.
