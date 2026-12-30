# ADR-0006: Criptografia de campos na aplicação (AES-256-GCM, chave versionada)

- Status: aceito (CPF na Fase 3; textos clínicos na Fase 5)
- Data: 2026-12-28; revisto em 2026-12-29

## Estado
- Implementado: `src/shared/crypto` (AES-256-GCM com AAD, formato versionado, leitura de qualquer versão cadastrada), `cpf_enc`, `cpf_key_version` e `cpf_hmac` em `patients`, testes de adulteração, de linha trocada (AAD) e de rotação.
- Falta: o job de reencriptação para a rotação (antes de dados reais) e os campos clínicos (Fase 5).

## Decisão
- CPF e textos clínicos cifrados com AES-256-GCM (Node `crypto`), nonce aleatório de 96 bits por valor, AAD `clinic_id|tabela|coluna|id`. O formato gravado tem versão (`v1 | key_version | nonce | ciphertext | tag`).
- Busca por CPF: `HMAC-SHA-256(cpf normalizado, chave HMAC separada)`.
- Chaves: `FIELD_ENCRYPTION_KEYS` (JSON `{ "1": "<base64 32 bytes>" }`), `FIELD_ENCRYPTION_ACTIVE_VERSION` e `CPF_HMAC_KEY` em variáveis de ambiente sensíveis da Vercel (produção separada de preview). **Nunca** no banco nem no repositório.
- **Guarda da chave:** cópia offline em dois lugares controlados pela responsável (por exemplo, gerenciador de senhas com acesso de emergência e um envelope lacrado). Perder a chave é perder o prontuário: isso entra no guia da Mayara em linguagem simples.
- **Rotação:** adicionar a versão N+1, ativá-la para escrita, rodar o job de reencriptação (lotes, idempotente, auditado), conferir que não resta linha com N e só então aposentar N. Rotação do HMAC exige recalcular `cpf_hmac` (job equivalente).

## Alternativas consideradas
- **pgcrypto no banco**: a chave passaria pelas consultas e pelos logs do Postgres.
- **Supabase Vault / pgsodium**: integrado, mas amarra a chave ao banco (o backup leva junto) e a API vem mudando. Reavaliar no futuro.
- **KMS externo (AWS KMS ou GCP)**: o mais robusto, mas é serviço pago e uma conta a mais. Fica como evolução.

## Consequências
- Sem busca textual dentro do prontuário (aceitável).
- O backup do banco sozinho não basta: o runbook de restauração inclui a chave.
