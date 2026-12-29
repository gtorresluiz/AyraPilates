# ADR-0001: Monólito modular com Clean Architecture por módulo

- Status: proposto
- Data: 2026-12-28

## Contexto
Uma clínica com uma profissional, três superfícies (site, paciente, admin) e regras de agenda que exigem transações entre domínios (agendar, debitar, auditar, notificar).

## Decisão
Uma aplicação Next.js com módulos em `src/modules/<m>/{domain,application,infrastructure,ui,index.ts}`. Os módulos se falam só pelo `index.ts`. As transações entre módulos usam um `UnitOfWork` explícito, que passa o `tx` adiante. As fronteiras são fiscalizadas por lint no CI.

## Alternativas consideradas
- **Microsserviços**: transação distribuída para agendar e debitar, custo e operação desproporcionais. Rejeitado.
- **Estrutura por tipo técnico** (`components/`, `services/`, `lib/`): mais simples no começo, mas a regra de negócio se espalha. Rejeitado.

## Consequências
- Mais pastas e alguma cerimônia (portas e composição).
- O domínio fica testável sem banco e sem Next.
- Se um dia um módulo precisar sair (por exemplo, notificações), a porta já existe.
