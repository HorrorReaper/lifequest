import {
  MAPPING_FIELDS,
  MAPPING_PROPERTY_TYPE,
  NOTION_TYPE_NAMES,
  type MappingField,
  type NotionInsight,
  type NotionMapping,
  type NotionProperty,
} from './types'

const TEXT_LIMIT = 2000
const MAX_BLOCKS = 100
/** Notion rejects a select option name longer than this. */
export const OPTION_NAME_LIMIT = 100

const richText = (content: string) => [{ type: 'text', text: { content } }]

/** At most `limit` UTF-16 units, without leaving half of a surrogate pair (an emoji) at the end. */
function cut(text: string, limit: number): string {
  const head = text.slice(0, limit)
  return /[\uD800-\uDBFF]$/.test(head) ? head.slice(0, -1) : head
}

/** Without commas (Notion rejects them), whitespace collapsed, at most 100 characters, no duplicates. */
function tagNames(tags: string[]): string[] {
  const names = tags
    .map((tag) => cut(tag.replace(/,/g, ' ').replace(/\s+/g, ' ').trim(), OPTION_NAME_LIMIT).trimEnd())
    .filter(Boolean)
  return [...new Set(names)]
}

function valueFor(field: MappingField, insight: NotionInsight): unknown {
  switch (field) {
    case 'type':
      return { select: { name: NOTION_TYPE_NAMES[insight.type] } }
    case 'date':
      return { date: { start: insight.date } }
    case 'tags':
      return { multi_select: tagNames(insight.tags).map((name) => ({ name })) }
    case 'link':
      return { url: insight.link }
  }
}

/**
 * The page's properties, keyed by Notion property id. A mapped column that
 * no longer exists or has another type is left out and reported in `skipped`.
 */
export function buildPageProperties(
  insight: NotionInsight,
  mapping: NotionMapping,
  schema: NotionProperty[]
): { properties: Record<string, unknown>; skipped: MappingField[] } {
  const title = schema.find((property) => property.type === 'title')
  if (!title) throw new Error('The Notion database has no title column.')

  const properties: Record<string, unknown> = { [title.id]: { title: richText(insight.title.slice(0, TEXT_LIMIT)) } }
  const skipped: MappingField[] = []
  for (const field of MAPPING_FIELDS) {
    const id = mapping[field]
    if (!id) continue
    const property = schema.find((candidate) => candidate.id === id)
    if (!property || property.type !== MAPPING_PROPERTY_TYPE[field]) {
      skipped.push(field)
      continue
    }
    properties[id] = valueFor(field, insight)
  }
  return { properties, skipped }
}

/** The full answer as paragraphs of at most 2000 characters (at most 100 blocks). */
export function buildBodyBlocks(body: string): unknown[] {
  const text = body.trim()
  const blocks: unknown[] = []
  for (let start = 0; start < text.length && blocks.length < MAX_BLOCKS; start += TEXT_LIMIT) {
    blocks.push({
      object: 'block',
      type: 'paragraph',
      paragraph: { rich_text: richText(text.slice(start, start + TEXT_LIMIT)) },
    })
  }
  return blocks
}
