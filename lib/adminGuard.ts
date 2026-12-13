import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from './supabaseAdmin'

type AdminGuardResult =
  | { ok: true; email: string; userId: string }
  | { ok: false; response: NextResponse }

// Shared server-side guard for admin API routes. Requires a live Supabase
// session in the admin_token cookie and, when ADMIN_EMAILS is configured,
// an email on that allowlist. Mirrors the checks used by /api/supabase.
export async function requireAdmin(req: NextRequest): Promise<AdminGuardResult> {
  const token = req.cookies.get('admin_token')?.value
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: 'Unauthorized: no admin_token cookie — sign in again' },
        { status: 401 }
      ),
    }
  }

  let userEmail = ''
  let userId = ''
  let flaggedAdmin = false
  try {
    const admin = getSupabaseAdmin()
    const { data, error } = await admin.auth.getUser(token)
    if (error || !data.user) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            message: `Unauthorized: session rejected by Supabase (${
              error?.message || 'no user'
            }) — sign in again`,
          },
          { status: 401 }
        ),
      }
    }
    userEmail = (data.user.email || '').toLowerCase()
    userId = data.user.id
    flaggedAdmin =
      (data.user.app_metadata as Record<string, any> | undefined)?.is_admin === true
  } catch (err: any) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: `Unauthorized: session check failed (${err?.message || err})` },
        { status: 401 }
      ),
    }
  }

  const allowlist = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)

  // Fail closed: an empty ADMIN_EMAILS list must never mean "every signed-in
  // user gets service-role data access". app_metadata.is_admin still works.
  if (!flaggedAdmin && !allowlist.includes(userEmail)) {
    return { ok: false, response: NextResponse.json({ message: 'Forbidden' }, { status: 403 }) }
  }

  return { ok: true, email: userEmail, userId }
}
