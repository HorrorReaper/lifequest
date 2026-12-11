import { createNotionClient } from '@/lib/integrations/notion/client'
import { notionJson, notionRouteContext, readNotionSecret } from '@/lib/integrations/notion/route-context'
import { describeNotionError } from '@/lib/integrations/notion/sync'
import {
  MAPPING_FIELDS,
  MAPPING_LABELS,
  MAPPING_PROPERTY_TYPE,
  type NotionMapping,
  type NotionProperty,
} from '@/lib/integrations/notion/types'

function parseMapping(value: unknown): NotionMapping | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const mapping = {} as NotionMapping
  for (const field of MAPPING_FIELDS) {
    const id = raw[field]
    if (id !== null && typeof id !== 'string') return null
    mapping[field] = id || null
  }
  return mapping
}

/** Saves the chosen data source and mapping after checking every column's type. */
export async function PUT(request: Request) {
  const context = await notionRouteContext()
  if (context.response) return context.response
  const { store, user } = context

  const body = (await request.json().catch(() => null)) as { dataSourceId?: unknown; mapping?: unknown } | null
  const dataSourceId = typeof body?.dataSourceId === 'string' ? body.dataSourceId : ''
  const mapping = parseMapping(body?.mapping)
  if (!dataSourceId || !mapping) return notionJson({ error: 'Pick a database and its columns.' }, 400)

  const connection = await store.getConnection(user.id)
  if (!connection) return notionJson({ error: 'Connect Notion first.' }, 409)

  const secret = await readNotionSecret(store, connection)
  if (secret.response) return secret.response

  const client = createNotionClient(secret.secret)
  let schema: NotionProperty[]
  let dataSourceTitle = connection.settings.dataSourceTitle
  try {
    schema = await client.getDataSource(dataSourceId)
    if (dataSourceId !== connection.settings.dataSourceId || !dataSourceTitle) {
      dataSourceTitle = (await client.searchDataSources()).find((source) => source.id === dataSourceId)?.title ?? 'Untitled'
    }
  } catch (error) {
    return notionJson({ error: describeNotionError(error) }, 502)
  }

  for (const field of MAPPING_FIELDS) {
    const id = mapping[field]
    if (!id) continue
    const property = schema.find((candidate) => candidate.id === id)
    if (!property || property.type !== MAPPING_PROPERTY_TYPE[field]) {
      return notionJson({ error: `${MAPPING_LABELS[field]} needs a column of type ${MAPPING_PROPERTY_TYPE[field].replace('_', '-')}.` }, 400)
    }
  }

  // Another database: start over there; the pages in the old one stay.
  if (connection.settings.dataSourceId && connection.settings.dataSourceId !== dataSourceId) {
    await store.deleteAllSynced(user.id)
  }

  await store.saveSettings(user.id, { ...connection.settings, dataSourceId, dataSourceTitle, mapping }, 'connected')
  return notionJson({ ok: true })
}
