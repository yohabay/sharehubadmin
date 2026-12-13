import type { SupabaseClient } from '@supabase/supabase-js'
import { findPostMatches, type MatchablePost, type PostMatch } from './postMatch'

/**
 * The fields needed to run the same matching logic the mobile app uses when a
 * post is created. Admin updates pass the freshly saved post here so matched
 * users get the same in-app/push notification they would get from the app.
 */
export interface NotifiablePost {
  id: string
  user_id: string
  type: string
  title: string
  description?: string | null
  category?: string | null
  model?: string | null
  location?: string | null
  price?: number | string | null
  status?: string
  created_at?: string
  updated_at?: string
}

export interface MatchNotificationResult {
  /** Number of opposite-type active posts that matched. */
  matchedPosts: number
  /** Number of distinct users who received a notification. */
  notifiedUsers: number
}

function toNumber(value: unknown): number | null {
  if (value == null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function toText(value: unknown): string | null {
  return value == null || value === '' ? null : String(value)
}

function toMatchable(post: NotifiablePost): MatchablePost {
  return {
    id: String(post.id),
    user_id: String(post.user_id),
    type: String(post.type || ''),
    title: String(post.title || ''),
    description: toText(post.description),
    category: toText(post.category),
    model: toText(post.model),
    location: toText(post.location),
    price: toNumber(post.price),
    status: String(post.status || 'active'),
    created_at: String(post.created_at || new Date().toISOString()),
  }
}

function parseNotificationData(value: unknown): Record<string, unknown> | null {
  if (!value) return null
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/**
 * Find active opposite-type posts that match `post` and notify their owners.
 * Notification writes are best-effort from the caller's point of view: an
 * update must never be rolled back because a push could not be delivered.
 */
export async function notifyMatchesForUpdatedPost(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  post: NotifiablePost,
  eventId = `admin-${Date.now()}-${Math.random().toString(36).slice(2)}`
): Promise<MatchNotificationResult> {
  const empty = { matchedPosts: 0, notifiedUsers: 0 }
  if (!post.id || !post.user_id) return empty
  if (post.status && post.status !== 'active') return empty

  const { data: candidateRows, error: candidateError } = await supabase
    .from('posts')
    .select(
      'id,user_id,type,title,description,category,model,location,price,status,created_at'
    )
    .eq('status', 'active')
    .neq('id', post.id)
    .order('created_at', { ascending: false })
    .limit(500)

  if (candidateError) throw candidateError

  const candidates = (candidateRows || [])
    .filter((row: NotifiablePost) => Boolean(row?.user_id))
    .map((row: NotifiablePost) => toMatchable(row))

  const matches = findPostMatches(toMatchable(post), candidates, 10)
  if (matches.length === 0) return empty

  const matchesByUser = new Map<string, PostMatch[]>()
  for (const match of matches) {
    const userId = match.post.user_id
    if (!userId || userId === post.user_id) continue
    const existing = matchesByUser.get(userId) || []
    existing.push(match)
    matchesByUser.set(userId, existing)
  }

  const userIds = Array.from(matchesByUser.keys())
  if (userIds.length === 0) return { matchedPosts: matches.length, notifiedUsers: 0 }

  // Avoid sending the same notification twice if an admin retries the same
  // update. A JSON parse failure simply means we do not dedupe that row.
  const alreadyNotified = new Set<string>()
  try {
    const { data: priorNotifications } = await supabase
      .from('notifications')
      .select('user_id,data')
      .eq('type', 'new_match')
      .in('user_id', userIds)
      .order('created_at', { ascending: false })
      .limit(500)

    for (const row of priorNotifications || []) {
      const data = parseNotificationData(row.data)
      if (!data) continue
      if (data['source_post_id'] !== post.id) continue
      if (data['source_event'] === eventId) alreadyNotified.add(String(row.user_id))
    }
  } catch {
    // Dedupe is an optimization; the notification itself is still useful.
  }

  let notifiedUsers = 0
  for (const userId of userIds) {
    if (alreadyNotified.has(userId)) continue

    const userMatches = matchesByUser.get(userId) || []
    try {
      const { error } = await supabase.from('notifications').insert({
        user_id: userId,
        type: 'new_match',
        title: 'New Match Found!',
        body: `📌 A post matches what you're looking for: "${post.title}"`,
        data: {
          post_id: post.id,
          post_title: post.title,
          match_count: String(userMatches.length),
          match_type: post.type === 'need' ? 'seller_found' : 'buyer_found',
          source: 'admin_update',
          source_post_id: post.id,
          source_event: eventId,
        },
      })

      if (!error) notifiedUsers += 1
    } catch {
      // One bad recipient must not stop the rest of the notifications.
    }
  }

  return { matchedPosts: matches.length, notifiedUsers }
}
