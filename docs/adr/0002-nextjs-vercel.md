# ADR-0002: Next.js 16 (App Router) na Vercel, região gru1

- Status: proposto
- Data: 2026-12-28

## Contexto
O site precisa de SSR e SSG para SEO; o admin é uma aplicação interativa; a equipe é de uma pessoa (eu) mais a Mayara usando.

## Decisão
Next.js 16.5 com App Router, React 19.3 e TypeScript `strict` com `noUncheckedIndexedAccess`. Deploy na Vercel com funções em `gru1` (São Paulo), perto do banco em `sa-east-1`. Server Components por padrão; Client Components só onde houver interação.

## Alternativas consideradas
- **Remix/React Router 7**: bom, mas o ecossistema de exemplos de Supabase, R3F e Vercel é maior para Next.
- **Astro (site) + SPA (admin)**: dois deploys e duas bases de código.

## Consequências
- O plano Hobby da Vercel é para uso não comercial: serve para demonstração com dados fictícios. Produção exige Pro (custo em `operations.md`).
- TypeScript 7 (nativo) é a `latest`: validar a compatibilidade na Fase 1; se houver atrito, travar na última 6.x e atualizar este ADR.
