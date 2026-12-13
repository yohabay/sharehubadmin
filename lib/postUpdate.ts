import type { SupabaseClient } from '@supabase/supabase-js'

const MISSING_COLUMN = /column\s+([a-zA-Z0-9_]+)\s+does not exist/i

/**
 * Update a post even when an optional structured column has not been migrated
 * in the target database yet. Mirrors the mobile app's tolerant write path.
 */
export async function updatePostSafely(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  id: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ error: any | null }> {
  let current = { ...payload }
  for (let attempt = 0; attempt < 20; attempt++) {
    const { error } = await supabase
      .from('posts')
      .update(current)
      .eq('id', id)
    if (!error) return { error: null }

    const missing = MISSING_COLUMN.exec(error.message ?? '')
    if (!missing || !(missing[1] in current)) return { error }

    const next = { ...current }
    delete next[missing[1]]
    current = next
  }
  return { error: new Error('Too many unsupported post columns to update safely') }
}
