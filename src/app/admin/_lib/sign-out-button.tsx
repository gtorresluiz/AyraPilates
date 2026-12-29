import { signOutAction, signOutEverywhereAction } from './session-actions'
import { SubmitButton } from './submit-button'

export function SignOutButton({ everywhere = false }: { everywhere?: boolean }) {
  return (
    <form action={everywhere ? signOutEverywhereAction : signOutAction}>
      <SubmitButton variant="quiet" pendingLabel="Saindo…">
        {everywhere ? 'Sair de todos os aparelhos' : 'Sair'}
      </SubmitButton>
    </form>
  )
}
