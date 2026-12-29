import 'server-only'
import { serverEnv } from '@/shared/config/env.server'
import { createUserScopedDb, type UserScopedDb } from './factory'

let instance: UserScopedDb | undefined

/** The application's user-scoped database (RLS enforced). */
export function userDb(): UserScopedDb {
  instance ??= createUserScopedDb(serverEnv().DATABASE_URL, { max: 3 })
  return instance
}
