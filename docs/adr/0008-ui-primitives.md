# ADR-0008: Base UI como primitivos acessíveis

- Status: proposto
- Data: 2026-12-28

## Decisão
`@base-ui/react` (1.10, estável) para diálogo, popover, menu, select, combobox, tabs, accordion, toast, tooltip, checkbox, radio, switch e slider, estilizados do zero com os tokens. Componentes sem equivalente (calendário da agenda, tabela) são próprios, sobre TanStack Table e a lógica do domínio.

## Alternativas consideradas
- **Radix Primitives**: maduro e muito usado, mas o ritmo de manutenção caiu desde que a equipe original passou a trabalhar no Base UI. Conferir o estado atual na Fase 1; se o Base UI faltar em algum componente crítico, usar Radix só nele.
- **React Aria**: excelente em acessibilidade e internacionalização, mas a API é mais pesada; vale considerar para o seletor de data, se o do Base UI não atender.

## Consequências
Visual 100% próprio; acessibilidade do comportamento herdada e testada com axe e teclado.
