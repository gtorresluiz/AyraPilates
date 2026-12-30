import 'server-only'
import { fieldCrypto, hasFieldCrypto } from '@/shared/crypto/server'
import type { CpfVault } from '../application/ports'

const aad = (clinicId: string, rowId: string) => ({
  clinicId,
  table: 'patients',
  column: 'cpf_enc',
  rowId,
})

/** The CPF vault, or null when the keys are not configured (CPF disabled). */
export function cpfVault(): CpfVault | null {
  if (!hasFieldCrypto()) return null
  const c = fieldCrypto()
  return {
    seal: (cpf, clinicId, rowId) => ({
      enc: c.encrypt(cpf, aad(clinicId, rowId)),
      keyVersion: c.activeVersion,
      hmac: c.blindIndex(cpf),
    }),
    open: (enc, clinicId, rowId) => c.decrypt(enc, aad(clinicId, rowId)),
    index: (cpf) => c.blindIndex(cpf),
  }
}
