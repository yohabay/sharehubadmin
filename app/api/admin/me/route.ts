import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/adminGuard'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

// Returns the signed-in admin's auth/profile identity. The Messages tab uses
// this profile id as the sender for direct messages to the selected user.
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const admin = getSupabaseAdmin()
  const { data: profile } = await admin
    .from('profiles')
    .select('id, display_name')
    .eq('id', auth.userId)
    .maybeSingle()

  return NextResponse.json({
    userId: auth.userId,
    email: auth.email,
    displayName: profile?.display_name || auth.email.split('@')[0] || 'Admin',
    hasProfile: Boolean(profile),
  })
}
