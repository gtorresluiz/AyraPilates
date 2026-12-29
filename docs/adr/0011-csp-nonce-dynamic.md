# ADR-0011: CSP com nonce por requisição; todas as rotas dinâmicas

- Status: aceito
- Data: 2026-12-29

## Contexto
O briefing exige CSP sem `unsafe-inline` em scripts. O Next injeta scripts inline com o payload RSC. Testei duas abordagens no build de produção, com uma sonda Playwright que conta violações de CSP e confere a hidratação.

## Decisão
- `src/proxy.ts` gera um nonce aleatório (16 bytes) por requisição e envia `script-src 'self' 'nonce-…' 'strict-dynamic'`; o Next aplica o nonce aos próprios scripts.
- O layout raiz faz `await connection()` e exporta `instant = false`: toda rota renderiza por requisição, condição para o nonce existir.
- `style-src` mantém `'unsafe-inline'` (estilos inline do React e do Next); risco baixo sem script inline.

## Alternativas consideradas
- **SRI experimental (`experimental.sri`) com páginas estáticas**: cobre os arquivos de script, mas não os scripts inline do RSC. Resultado medido: 25 a 27 violações e a página não hidratou. Rejeitado.
- **`unsafe-inline`**: anula a proteção contra XSS.

## Consequências
- Sem páginas estáticas nem cache de CDN para HTML. Para uma clínica com tráfego baixo, o custo é pequeno; o site público pode voltar a ser estático se o Next passar a suportar hash dos scripts inline. Reavaliar na Fase 2 com Lighthouse.
- O E2E confere em toda execução: nonce diferente a cada requisição, sem `unsafe-eval` em produção, zero erros de console.
