# ADR-0010: SQL escrito à mão como fonte da verdade; Drizzle como espelho tipado

- Status: aceito
- Data: 2026-12-29

## Contexto
O banco concentra as garantias mais importantes: `EXCLUDE USING gist`, triggers de auditoria e imutabilidade, funções `security definer`, políticas RLS e grants. O Drizzle Kit gera bem tabelas e índices, mas não cobre esse conjunto; dividir o DDL entre gerado e manual cria duas fontes que divergem.

## Decisão
- Todo o DDL fica em `supabase/migrations/*.sql`, escrito e revisado à mão, aplicado pelo Supabase CLI (`supabase db reset` local, `supabase db push` em staging/produção).
- `src/shared/db/schema/*.ts` é um espelho tipado para consultas Drizzle. Não gera migrations.
- `tests/integration/schema-drift.int.test.ts` compara o espelho com o catálogo do Postgres (tabelas, colunas, tipos, nulidade) e falha se divergirem.

## Alternativas consideradas
- **Drizzle Kit gera tudo e o SQL manual entra como migration "custom"**: duas fontes, ordem frágil, revisão difícil.
- **Só SQL, sem Drizzle**: perde a tipagem das consultas.

## Consequências
- Mudança de schema = migration SQL nova + ajuste do espelho; o teste de divergência lembra o segundo passo.
- `docs/database.md` §11 foi atualizado: o Drizzle Kit não gera DDL.
