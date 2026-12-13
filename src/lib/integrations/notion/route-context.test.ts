// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticatedAdminApi: vi.fn(),
  integrationsConfigured: vi.fn(),
  decryptSecret: vi.fn(),
  createServiceClient: vi.fn(),
  createNotionStore: vi.fn(),
}))

vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi: mocks.authenticatedAdminApi }))
vi.mock('@/lib/integrations/crypto', () => ({
  INTEGRATIONS_NOT_CONFIGURED: 'Integrations are not configured on this server.',
  integrationsConfigured: mocks.integrationsConfigured,
  decryptSecret: mocks.decryptSecret,
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.createServiceClient }))
vi.mock('./store', () => ({ createNotionStore: mocks.createNotionStore }))

import { SECRET_UNREADABLE, notionRouteContext, readNotionSecret } from './route-context'
import type { NotionConnectionRow, NotionStore } from './store'

const admin = { id: 'u1', app_metadata: { role: 'admin' } }
const sessionClient = { kind: 'session' }
const serviceClient = { kind: 'service' }
const fakeStore = { kind: 'store' }

describe('notionRouteContext', () => {
  beforeEach(() => {
    mocks.authenticatedAdminApi.mockResolvedValue({ user: admin, supabase: sessionClient })
    mocks.integrationsConfigured.mockReturnValue(true)
    mocks.createServiceClient.mockReturnValue(serviceClient)
    mocks.createNotionStore.mockReturnValue(fakeStore)
  })

  it.each([
    [401, 'Authentication required.'],
    [403, 'Trusted admin access required.'],
  ])('passes the %i from the admin check through untouched', async (status, error) => {
    const response = Response.json({ error }, { status })
    mocks.authenticatedAdminApi.mockResolvedValue({ response })
    const context = await notionRouteContext()
    expect(context.response).toBe(response)
    expect(mocks.createServiceClient).not.toHaveBeenCalled()
  })

  it('answers 503 when the encryption key is missing', async () => {
    mocks.integrationsConfigured.mockReturnValue(false)
    const context = await notionRouteContext()
    expect(context.response?.status).toBe(503)
    expect(await context.response?.json()).toEqual({ error: 'Integrations are not configured on this server.' })
    expect(context.response?.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('answers 503 when the service client is missing', async () => {
    mocks.createServiceClient.mockReturnValue(null)
    const context = await notionRouteContext()
    expect(context.response?.status).toBe(503)
    expect(await context.response?.json()).toEqual({ error: 'Integrations are not configured on this server.' })
  })

  it('returns the admin, the session client and a store on the service client', async () => {
    const context = await notionRouteContext()
    expect(context.response).toBeUndefined()
    expect(context.user).toBe(admin)
    expect(context.supabase).toBe(sessionClient)
    expect(context.store).toBe(fakeStore)
    expect(mocks.createNotionStore).toHaveBeenCalledWith(serviceClient)
  })
})

describe('readNotionSecret', () => {
  const connection = { id: 'c1', userId: 'u1', secretCiphertext: 'v1:a:b:c' } as NotionConnectionRow

  it('returns the decrypted secret', async () => {
    mocks.decryptSecret.mockReturnValue('ntn_x')
    const markBroken = vi.fn()
    expect(await readNotionSecret({ markBroken } as unknown as NotionStore, connection)).toEqual({ secret: 'ntn_x' })
    expect(markBroken).not.toHaveBeenCalled()
  })

  it('marks the connection broken and answers 409 when the secret cannot be decrypted', async () => {
    mocks.decryptSecret.mockImplementation(() => {
      throw new Error('Unreadable stored secret.')
    })
    const markBroken = vi.fn()
    const result = await readNotionSecret({ markBroken } as unknown as NotionStore, connection)
    expect(result.response?.status).toBe(409)
    expect(await result.response?.json()).toEqual({ error: SECRET_UNREADABLE })
    expect(SECRET_UNREADABLE).toBe("The saved secret can't be read. Reconnect to continue.")
    expect(markBroken).toHaveBeenCalledWith('u1', SECRET_UNREADABLE)
  })
})
