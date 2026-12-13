import type { InsightType } from '@/lib/types'

export type NotionInsightType = Extract<InsightType, 'win' | 'idea' | 'learning'>

export const NOTION_INSIGHT_TYPES: readonly NotionInsightType[] = ['win', 'idea', 'learning']

/** The select option written for each type. */
export const NOTION_TYPE_NAMES: Record<NotionInsightType, string> = {
  win: 'Win',
  idea: 'Idea',
  learning: 'Learning',
}

/** Notion property ids per LifeQuest field; null means "don't send". */
export interface NotionMapping {
  type: string | null
  date: string | null
  tags: string | null
  link: string | null
}

export type MappingField = keyof NotionMapping

export const MAPPING_FIELDS: readonly MappingField[] = ['type', 'date', 'tags', 'link']

/** The Notion property type each field can be written to. */
export const MAPPING_PROPERTY_TYPE: Record<MappingField, 'select' | 'date' | 'multi_select' | 'url'> = {
  type: 'select',
  date: 'date',
  tags: 'multi_select',
  link: 'url',
}

export const MAPPING_LABELS: Record<MappingField, string> = {
  type: 'Type',
  date: 'Date',
  tags: 'Tags',
  link: 'Link back',
}

export const EMPTY_MAPPING: NotionMapping = { type: null, date: null, tags: null, link: null }

export interface NotionProperty {
  id: string
  name: string
  type: string
}

export interface NotionDataSource {
  id: string
  title: string
}

/** `integration_connections.settings` for provider 'notion'. */
export interface NotionSettings {
  dataSourceId: string | null
  dataSourceTitle: string | null
  workspaceName: string | null
  mapping: NotionMapping
}

/** One labelled answer, ready to send. */
export interface NotionInsight {
  entryId: string
  fieldId: string
  type: NotionInsightType
  title: string
  body: string
  /** YYYY-MM-DD, the entry's date. */
  date: string
  tags: string[]
  link: string
}

/** A `notion_synced_insights` row. */
export interface SyncedRow {
  entryId: string
  fieldId: string
  notionPageId: string
  contentHash: string
}

export type { ConnectionStatus } from '../types'
import type { ConnectionStatus } from '../types'

/** What `GET /api/integrations/notion` returns: never the secret. */
export interface NotionConnectionView {
  status: ConnectionStatus | 'none'
  workspaceName: string | null
  dataSourceId: string | null
  dataSourceTitle: string | null
  mapping: NotionMapping
  lastSyncedAt: string | null
  lastError: string | null
  syncedCount: number
}
