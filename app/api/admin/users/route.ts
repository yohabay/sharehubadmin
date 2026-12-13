import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/adminGuard'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

const USER_TYPES = ['needs', 'offers', 'both']

// Admin-only endpoint to create a real Supabase auth user plus its profile row.
// Auth lives on the server so the service-role key never reaches the browser.
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
  }

  const displayName = String(body?.display_name || '').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  const userType = USER_TYPES.includes(body?.user_type) ? body.user_type : 'both'

  if (!displayName) {
    return NextResponse.json({ message: 'Full name is required' }, { status: 400 })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ message: 'Enter a valid email address' }, { status: 400 })
  }
  if (password.length < 6) {
    return NextResponse.json(
      { message: 'Password must be at least 6 characters' },
      { status: 400 }
    )
  }

  const admin = getSupabaseAdmin()

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  })

  if (createError || !created.user) {
    const message = createError?.message || 'Could not create the account'
    const status = /already|exists|registered/i.test(message) ? 409 : 400
    return NextResponse.json(
      {
        message:
          status === 409
            ? 'An account with this email already exists. Use a different email.'
            : message,
      },
      { status }
    )
  }

  const profilePayload = {
    id: created.user.id,
    display_name: displayName,
    bio: String(body?.bio || '').trim() || null,
    location: String(body?.location || '').trim() || null,
    phone: String(body?.phone || '').trim() || null,
    user_type: userType,
    verified: Boolean(body?.verified),
    rating: 0,
    follower_count: 0,
    following_count: 0,
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .upsert(profilePayload, { onConflict: 'id' })
    .select()
    .single()

  if (profileError) {
    // Roll back the auth user so a retry with the same email is possible.
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {})
    return NextResponse.json(
      { message: `Account created but profile failed: ${profileError.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({ user: profile }, { status: 201 })
}

// Returns the account email for a profile. Profiles live in Postgres while the
// email lives in Supabase Auth, so the detail page needs this extra lookup.
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const id = req.nextUrl.searchParams.get('id')?.trim()
  if (!id) {
    return NextResponse.json({ message: 'Missing user id' }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  const { data, error } = await admin.auth.admin.getUserById(id)

  // Older demo profiles can exist without an auth account; return an empty
  // email instead of breaking the whole detail page.
  if (error || !data?.user) {
    return NextResponse.json({ email: '', hasAccount: false, isAdmin: false })
  }

  const allowlist = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
  const email = (data.user.email || data.user.user_metadata?.email || '').toLowerCase()

  return NextResponse.json({
    email,
    hasAccount: true,
    isAdmin: data.user.app_metadata?.is_admin === true || allowlist.includes(email),
  })
}

// Updates the auth account (email, password, and/or admin access) using the
// service-role key. Admin access is stored in app_metadata because the
// profiles table has no is_admin column.
export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
  }

  const id = String(body?.id || '').trim()
  const password = String(body?.password || '')
  const emailProvided = body?.email !== undefined
  const isAdminProvided = typeof body?.isAdmin === 'boolean'

  if (!id) {
    return NextResponse.json({ message: 'Missing user id' }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  const updates: {
    password?: string
    email?: string
    email_confirm?: boolean
    app_metadata?: Record<string, any>
  } = {}

  if (emailProvided) {
    const email = String(body.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ message: 'Enter a valid email address' }, { status: 400 })
    }
    updates.email = email
    updates.email_confirm = true
  }

  if (password) {
    if (password.length < 6) {
      return NextResponse.json(
        { message: 'Password must be at least 6 characters' },
        { status: 400 }
      )
    }
    updates.password = password
  }

  if (isAdminProvided) {
    const { data: existing, error: existingError } = await admin.auth.admin.getUserById(id)
    if (existingError || !existing?.user) {
      return NextResponse.json(
        { message: 'This seeded profile has no login account, so admin access cannot be changed.' },
        { status: 400 }
      )
    }
    updates.app_metadata = {
      ...(existing.user.app_metadata || {}),
      is_admin: body.isAdmin === true,
    }
  }

  if (!updates.email && !updates.password && !updates.app_metadata) {
    return NextResponse.json({ message: 'Nothing to update' }, { status: 400 })
  }

  const { error } = await admin.auth.admin.updateUserById(id, updates)

  if (error) {
    const message = /already|exists|registered/i.test(error.message)
      ? 'That email is already used by another account.'
      : `Could not update account: ${error.message}`
    return NextResponse.json({ message }, { status: 400 })
  }

  return NextResponse.json({ ok: true, email: updates.email, isAdmin: body.isAdmin })
}

// Removes the auth account and its profile. Deleting the auth user also
// cascades in databases that have the profiles -> auth.users FK; the explicit
// profile delete covers older databases where that constraint is missing.
export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const id = req.nextUrl.searchParams.get('id')?.trim()
  if (!id) {
    return NextResponse.json({ message: 'Missing user id' }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  const { error: authError } = await admin.auth.admin.deleteUser(id)
  const { error: profileError } = await admin.from('profiles').delete().eq('id', id)

  if (authError && profileError) {
    return NextResponse.json(
      { message: `Could not delete user: ${profileError.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true })
}
