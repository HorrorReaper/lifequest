import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authenticatedAdminApi, createServiceClient } = vi.hoisted(() => ({
  authenticatedAdminApi: vi.fn(),
  createServiceClient: vi.fn(),
}))

vi.mock('@/lib/admin-api', () => ({ authenticatedAdminApi }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient }))

import { PATCH } from './route'

type Row = { id: string; field_type: string; config: unknown }

/**
 * A fake service client: `maybeSingle` answers the template read, an awaited
 * select answers the field read, an awaited update is recorded.
 */
function fakeService(options: { template: unknown; fields?: Row[]; failUpdate?: boolean; failRead?: boolean }) {
  const updates: Array<{ payload: unknown; filters: Array<[string, unknown]> }> = []
  const client = {
    from() {
      const filters: Array<[string, unknown]> = []
      let payload: unknown
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        in: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        update: (value: unknown) => {
          payload = value
          return builder
        },
        maybeSingle: async () =>
          options.failRead
            ? { data: null, error: { message: 'relation secret detail' } }
            : { data: options.template, error: null },
        then: (resolve: (value: unknown) => unknown) => {
          if (payload !== undefined) {
            updates.push({ payload, filters })
            return Promise.resolve({
              error: options.failUpdate ? { message: 'db secret detail' } : null,
            }).then(resolve)
          }
          return Promise.resolve({ data: options.fields ?? [], error: null }).then(resolve)
        },
      }
      return builder
    },
  }
  return { client, updates }
}

const systemTemplate = { id: 'tpl-sys', is_system: true }
const fields: Row[] = [
  { id: 'f-best', field_type: 'textarea', config: { maxLength: 2000 } },
  { id: 'f-struggle', field_type: 'text', config: { defaultInsightType: 'problem', maxLength: 300 } },
  { id: 'f-mood', field_type: 'mood', config: {} },
]

function patch(body: unknown, id = 'tpl-sys') {
  return PATCH(
    new Request(`http://localhost/api/admin/templates/${id}/insight-defaults`, {
      method: 'PATCH',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  )
}

describe('PATCH /api/admin/templates/[id]/insight-defaults', () => {
  let service: ReturnType<typeof fakeService>

  beforeEach(() => {
    authenticatedAdminApi.mockReset().mockResolvedValue({ user: { id: 'admin' }, supabase: {} })
    service = fakeService({ template: systemTemplate, fields })
    createServiceClient.mockReset().mockImplementation(() => service.client)
  })

  it('passes through 401 and 403 from the admin check', async () => {
    authenticatedAdminApi.mockResolvedValueOnce({ response: Response.json({ error: 'Authentication required.' }, { status: 401 }) })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(401)

    authenticatedAdminApi.mockResolvedValueOnce({ response: Response.json({ error: 'Trusted admin access required.' }, { status: 403 }) })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(403)
    expect(service.updates).toHaveLength(0)
  })

  it.each([
    ['no JSON', 'not json'],
    ['no fields', {}],
    ['an empty list', { fields: [] }],
    ['more than 50 fields', { fields: Array.from({ length: 51 }, (_, i) => ({ fieldId: `f-${i}`, defaultInsightType: null })) }],
    ['a duplicate field', { fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }, { fieldId: 'f-best', defaultInsightType: null }] }],
    ['an unknown type', { fields: [{ fieldId: 'f-best', defaultInsightType: 'goal' }] }],
    ['a missing field id', { fields: [{ defaultInsightType: 'win' }] }],
  ])('answers 400 for %s', async (_label, body) => {
    const response = await patch(body)
    expect(response.status).toBe(400)
    expect(service.updates).toHaveLength(0)
  })

  it('answers 503 without a service client', async () => {
    createServiceClient.mockReturnValue(null)
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(503)
  })

  it('answers 404 for an unknown template and 403 for a user template', async () => {
    service = fakeService({ template: null, fields })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(404)

    service = fakeService({ template: { id: 'tpl-sys', is_system: false }, fields })
    expect((await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })).status).toBe(403)
    expect(service.updates).toHaveLength(0)
  })

  it('answers 400 for a field of another template and for a non-text field', async () => {
    expect((await patch({ fields: [{ fieldId: 'f-elsewhere', defaultInsightType: 'win' }] })).status).toBe(400)
    expect((await patch({ fields: [{ fieldId: 'f-mood', defaultInsightType: 'win' }] })).status).toBe(400)
    expect(service.updates).toHaveLength(0)
  })

  it('merges only defaultInsightType, removing it for null', async () => {
    const response = await patch({
      fields: [
        { fieldId: 'f-best', defaultInsightType: 'win' },
        { fieldId: 'f-struggle', defaultInsightType: null },
      ],
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      fields: [
        { fieldId: 'f-best', defaultInsightType: 'win' },
        { fieldId: 'f-struggle', defaultInsightType: null },
      ],
    })
    expect(service.updates).toEqual([
      {
        payload: { config: { maxLength: 2000, defaultInsightType: 'win' } },
        filters: [['id', 'f-best'], ['template_id', 'tpl-sys']],
      },
      {
        payload: { config: { maxLength: 300 } },
        filters: [['id', 'f-struggle'], ['template_id', 'tpl-sys']],
      },
    ])
  })

  it('answers 500 without database detail when a read or write fails', async () => {
    service = fakeService({ template: systemTemplate, fields, failUpdate: true })
    let response = await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Insight defaults could not be saved.' })

    service = fakeService({ template: systemTemplate, fields, failRead: true })
    response = await patch({ fields: [{ fieldId: 'f-best', defaultInsightType: 'win' }] })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Insight defaults could not be saved.' })
  })
})
