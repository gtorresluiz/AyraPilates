'use client'
import { useActionState } from 'react'
import { Button, Notice } from '@/shared/ui'
import { startEnrollmentAction, type EnrollState } from './actions'
import { VerifyForm } from './verify-form'

const IDLE_ENROLL: EnrollState = { status: 'idle' }

/** First-time MFA setup: QR code, the secret as a fallback, then the code. */
export function EnrollPanel({ next }: { next: string }) {
  const [state, start, pending] = useActionState(startEnrollmentAction, IDLE_ENROLL)

  if (state.status !== 'ready') {
    return (
      <form action={start} className="flex flex-col gap-5">
        {state.status === 'error' ? (
          <Notice tone="error">
            <p>{state.message}</p>
          </Notice>
        ) : null}
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-ink-muted">
          <li>
            Instale um aplicativo autenticador no celular (por exemplo, Google Authenticator ou
            Microsoft Authenticator).
          </li>
          <li>Toque em “Configurar” abaixo e leia o QR code com o aplicativo.</li>
          <li>Digite o código de 6 números que o aplicativo mostrar.</li>
        </ol>
        <Button
          type="submit"
          size="lg"
          pending={pending}
          pendingLabel="Preparando…"
          className="self-start"
        >
          Configurar
        </Button>
      </form>
    )
  }

  const { enrollment } = state
  return (
    <div className="flex flex-col gap-6">
      <figure className="flex flex-col items-start gap-3">
        {/* The QR is an SVG returned by Supabase Auth; shown as a data URL (img-src data:). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/svg+xml;utf-8,${encodeURIComponent(enrollment.qrCode)}`}
          alt="QR code para o aplicativo autenticador"
          width={192}
          height={192}
          className="rounded-xs border border-rule bg-white p-2"
        />
        <figcaption className="text-sm text-ink-muted">
          Não consegue ler? Digite esta chave no aplicativo:{' '}
          <code className="break-all select-all text-ink">{enrollment.secret}</code>
        </figcaption>
      </figure>
      <VerifyForm factorId={enrollment.factorId} next={next} />
    </div>
  )
}
