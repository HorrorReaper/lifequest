import { authenticatedAdminApi } from '@/lib/admin-api'
import { isInsightDefaultFieldType, isInsightType, withDefaultInsightType } from '@/lib/insights'
import { createServiceClient } from '@/lib/supabase/service'
import type { InsightType } from '@/lib/types'

const MAX_FIELDS = 50
const SAVE_ERROR = 'Insight defaults could not be saved.'

type DefaultChange = { fieldId: string; defaultInsightType: InsightType | null }
type FieldRow = { id: string; field_type: string; config: unknown }

function parseChanges(body: unknown): DefaultChange[] | null {
  if (!body || typeof body !== 'object') return null
  const fields = (body as { fields?: unknown }).fields
  if (!Array.isArray(fields) || fields.length === 0 || fields.length > MAX_FIELDS) return null

  const seen = new Set<string>()
  const changes: DefaultChange[] = []
  for (const item of fields) {
    if (!item || typeof item !== 'object') return null
    const { fieldId, defaultInsightType } = item as Record<string, unknown>
    if (typeof fieldId !== 'string' || !fieldId || seen.has(fieldId)) return null
    if (defaultInsightType !== null && !isInsightType(defaultInsightType)) return null
    seen.add(fieldId)
    changes.push({ fieldId, defaultInsightType })
  }
  return changes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Sets the default insight type of text fields on a system template. System
 * templates are otherwise read-only, and the template_fields RLS policies are
 * not part of the repository migrations, so the write goes through the
 * service client after the trusted-admin check and touches only
 * `config.defaultInsightType`.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authenticatedAdminApi()
  if (auth.response) return auth.response

  const changes = parseChanges(await request.json().catch(() => null))
  if (!changes) return Response.json({ error: 'Invalid insight defaults.' }, { status: 400 })

  const service = createServiceClient()
  if (!service) return Response.json({ error: 'Insight defaults are not configured.' }, { status: 503 })

  const { id } = await context.params

  try {
    const { data: template, error: templateError } = await service
      .from('journal_templates')
      .select('id, is_system')
      .eq('id', id)
      .maybeSingle()
    if (templateError) throw templateError
    if (!template) return Response.json({ error: 'Template not found.' }, { status: 404 })
    if (!(template as { is_system: boolean }).is_system) {
      return Response.json({ error: 'Only system templates are edited here.' }, { status: 403 })
    }

    const { data: rows, error: fieldsError } = await service
      .from('template_fields')
      .select('id, field_type, config')
      .eq('template_id', id)
      .in('id', changes.map((change) => change.fieldId))
    if (fieldsError) throw fieldsError

    const byId = new Map(((rows ?? []) as FieldRow[]).map((row) => [row.id, row]))
    const invalid = changes.some((change) => {
      const row = byId.get(change.fieldId)
      return !row || !isInsightDefaultFieldType(row.field_type)
    })
    if (invalid) {
      return Response.json(
        { error: 'Only text fields of this template take an insight default.' },
        { status: 400 }
      )
    }

    for (const change of changes) {
      const row = byId.get(change.fieldId)!
      const config = withDefaultInsightType(isRecord(row.config) ? row.config : {}, change.defaultInsightType)
      const { error } = await service
        .from('template_fields')
        .update({ config })
        .eq('id', change.fieldId)
        .eq('template_id', id)
      if (error) throw error
    }

    return Response.json({ fields: changes })
  } catch {
    return Response.json({ error: SAVE_ERROR }, { status: 500 })
  }
}
