import type { AppErrorCode } from './codes'

/** What the person reads. Plain pt-BR, says what happened and what to do. */
export const ERROR_MESSAGES = {
  VALIDATION: 'Alguns campos precisam de ajuste. Confira os itens destacados.',
  UNAUTHENTICATED: 'Sua sessão terminou. Entre novamente para continuar.',
  MFA_REQUIRED: 'Confirme o código do seu aplicativo autenticador para continuar.',
  FORBIDDEN: 'Seu acesso não permite fazer isso. Se precisar, fale com a responsável pela clínica.',
  NOT_FOUND: 'Não encontramos o que você procurou. Pode ter sido removido.',
  RATE_LIMITED: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.',
  IDEMPOTENCY_CONFLICT:
    'Esse pedido já foi enviado com outros dados. Recarregue a página e tente de novo.',
  STALE_VERSION:
    'Alguém alterou este registro enquanto você editava. Veja a versão atual antes de salvar.',
  INVALID_TRANSITION: 'Essa mudança não é possível no estado atual do agendamento.',
  SLOT_TAKEN: 'Esse horário acabou de ser ocupado. Escolha outro horário.',
  CAPACITY_REACHED: 'A turma já está completa nesse horário.',
  PATIENT_OVERLAP: 'O paciente já tem outro atendimento nesse horário.',
  OUTSIDE_WORKING_HOURS: 'Esse horário está fora do expediente.',
  TOO_LATE_TO_CANCEL: 'O prazo para cancelar sem perder o crédito já passou.',
  INSUFFICIENT_CREDIT: 'O pacote não tem créditos suficientes.',
  CONFLICT: 'Já existe um registro com esses dados.',
} as const satisfies Record<AppErrorCode, string>

export const UNEXPECTED_ERROR_MESSAGE = 'Algo deu errado do nosso lado. Tente de novo em instantes.'

export function messageFor(code: AppErrorCode): string {
  return ERROR_MESSAGES[code]
}
