'use client'
import { useFormStatus } from 'react-dom'
import { Button, type ButtonProps } from '@/shared/ui'

/** Submit button that shows its own pending state and blocks double submits. */
export function SubmitButton({ children, ...rest }: Omit<ButtonProps, 'type' | 'pending'>) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" pending={pending} {...rest}>
      {children}
    </Button>
  )
}
