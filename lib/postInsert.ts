import type { SupabaseClient } from '@supabase/supabase-js'

const MISSING_COLUMN = /column\s+([a-zA-Z0-9_]+)\s+does not exist/i

/**
 * Insert a post even when an optional structured column has not been migrated
 * in the target database yet. The mobile app handles this the same way: a
 * missing column is dropped and the post is inserted with the remaining data.
 * Any other error is returned untouched.
 */
export async function insertPostSafely(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ data: any | null; error: any | null }> {
  let current = { ...payload }
  for (let attempt = 0; attempt < 20; attempt++) {
    const { data, error } = await supabase
      .from('posts')
      .insert(current)
      .select()
      .single()
    if (!error) return { data, error: null }

    const missing = MISSING_COLUMN.exec(error.message ?? '')
    if (!missing || !(missing[1] in current)) return { data: null, error }

    const next = { ...current }
    delete next[missing[1]]
    current = next
  }
  return {
    data: null,
    error: new Error('Too many unsupported post columns to insert safely'),
  }
}
