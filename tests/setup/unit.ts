// `server-only` throws outside React Server environments; unit tests run in node.
import { vi } from 'vitest'
vi.mock('server-only', () => ({}))
