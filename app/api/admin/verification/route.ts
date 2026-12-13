import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/adminGuard'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import type { ListingAuditRow, ListingFilter, SellerAuditRow } from '@/lib/verificationTypes'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LISTING_COLUMNS = [
  'id',
  'title',
  'description',
  'price',
  'location',
  'condition',
  'battery_health_pct',
  'storage_gb',
  'imei_last4',
  'lock_status',
  'repair_history',
  'box_included',
  'accessories',
  'verified_condition',
  'status',
  'created_at',
  'images',
  'user_id',
].join(', ')

const SELLER_COLUMNS = [
  'id',
  'display_name',
  'phone',
  'location',
  'user_type',
  'verification_tier',
  'verified',
  'verified_at',
  'verification_notes',
  'created_at',
].join(', ')

function migrationHint(message: string): string | null {
  if (/could not find the function|schema cache|does not exist/i.test(message)) {
    return 'The verification RPC is missing from the database. Run sql/ADMIN_VERIFICATION_WORKFLOW.sql in the Supabase SQL editor, then retry.'
  }
  return null
}

async function attachSellers(
  admin: ReturnType<typeof getSupabaseAdmin>,
  rows: any[]
): Promise<any[]> {
  const ids = Array.from(new Set(rows.map((row) => row.user_id).filter(Boolean)))
  if (ids.length === 0) return rows

  const { data: profiles } = await admin
    .from('profiles')
    .select('id, display_name, phone, verification_tier')
    .in('id', ids)

  const byId = new Map((profiles || []).map((profile: any) => [profile.id, profile]))

  return rows.map((row) => {
    const profile: any = byId.get(row.user_id)
    return {
      ...row,
      seller_name: profile?.display_name || null,
      seller_phone: profile?.phone || null,
      seller_tier: profile?.verification_tier ?? 0,
    }
  })
}

async function loadCounts(admin: ReturnType<typeof getSupabaseAdmin>) {
  const [pending, verified, tier1, tier2] = await Promise.all([
    admin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('type', 'offer')
      .eq('verified_condition', false),
    admin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('type', 'offer')
      .eq('verified_condition', true),
    admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('verification_tier', 1),
    admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('verification_tier', 2),
  ])

  return {
    pending: pending.count ?? 0,
    verified: verified.count ?? 0,
    tier1: tier1.count ?? 0,
    tier2: tier2.count ?? 0,
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const admin = getSupabaseAdmin()
  const params = req.nextUrl.searchParams
  const singleId = params.get('postId')?.trim()
  const tab = params.get('tab') === 'sellers' ? 'sellers' : 'listings'
  const filter = (params.get('filter') || 'pending') as ListingFilter
  const q = params.get('q')?.trim() || ''

  // Deep link from the post detail page: return one listing to review.
  if (singleId) {
    if (!UUID_RE.test(singleId)) {
      return NextResponse.json({ message: 'Invalid post id' }, { status: 400 })
    }
    const { data, error } = await admin
      .from('posts')
      .select(LISTING_COLUMNS)
      .eq('id', singleId)
      .maybeSingle()

    if (error) {
      return NextResponse.json({ message: error.message }, { status: 500 })
    }
    if (!data) {
      return NextResponse.json({ message: 'Listing not found' }, { status: 404 })
    }
    const [row] = await attachSellers(admin, [data])
    return NextResponse.json({ row })
  }

  if (tab === 'sellers') {
    let query = admin
      .from('profiles')
      .select(SELLER_COLUMNS)
      .order('verification_tier', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(100)

    if (q) query = query.ilike('display_name', `%${q}%`)

    const { data: sellers, error } = await query
    if (error) {
      return NextResponse.json({ message: error.message }, { status: 500 })
    }

    const rows = sellers || []
    const ids = rows.map((row: any) => row.id)
    let listingCounts = new Map<string, number>()
    if (ids.length > 0) {
      const { data: posts } = await admin
        .from('posts')
        .select('user_id')
        .in('user_id', ids)
        .eq('type', 'offer')
      listingCounts = (posts || []).reduce((map: Map<string, number>, post: any) => {
        map.set(post.user_id, (map.get(post.user_id) || 0) + 1)
        return map
      }, new Map<string, number>())
    }

    const { data: audit } = await admin
      .from('seller_verification_audit')
      .select('id, target, actor_email, old_tier, new_tier, reason, created_at')
      .order('created_at', { ascending: false })
      .limit(15)

    const auditRows = (audit || []) as SellerAuditRow[]
    const auditIds = Array.from(new Set(auditRows.map((row) => row.target).filter(Boolean)))
    if (auditIds.length > 0) {
      const { data: profiles } = await admin
        .from('profiles')
        .select('id, display_name')
        .in('id', auditIds)
      const nameById = new Map(
        (profiles || []).map((profile: any) => [profile.id, profile.display_name])
      )
      auditRows.forEach((row) => {
        row.target_name = nameById.get(row.target) || null
      })
    }

    return NextResponse.json({
      tab,
      sellers: rows.map((row: any) => ({
        ...row,
        listing_count: listingCounts.get(row.id) || 0,
      })),
      audits: auditRows,
      counts: await loadCounts(admin),
    })
  }

  let query = admin
    .from('posts')
    .select(LISTING_COLUMNS)
    .eq('type', 'offer')
    .order('created_at', { ascending: false })
    .limit(60)

  if (filter === 'pending') query = query.eq('verified_condition', false)
  if (filter === 'verified') query = query.eq('verified_condition', true)
  if (q) query = query.ilike('title', `%${q}%`)

  const { data: posts, error } = await query
  if (error) {
    return NextResponse.json({ message: error.message }, { status: 500 })
  }

  const rows = await attachSellers(admin, posts || [])

  const { data: audit, error: auditError } = await admin
    .from('post_verification_audit')
    .select('id, post_id, actor_email, action, checklist, notes, created_at')
    .order('created_at', { ascending: false })
    .limit(15)

  // A missing audit table only means the migration has not been applied yet;
  // the queue itself still works, so do not fail the whole request.
  const auditRows = (auditError ? [] : audit || []) as ListingAuditRow[]
  const auditPostIds = Array.from(new Set(auditRows.map((row) => row.post_id).filter(Boolean)))
  if (auditPostIds.length > 0) {
    const { data: titles } = await admin
      .from('posts')
      .select('id, title')
      .in('id', auditPostIds)
    const titleById = new Map((titles || []).map((post: any) => [post.id, post.title]))
    auditRows.forEach((row) => {
      row.listing_title = titleById.get(row.post_id) || null
    })
  }

  return NextResponse.json({
    tab,
    listings: rows,
    audits: auditRows,
    counts: await loadCounts(admin),
    migrationMissing: Boolean(auditError),
  })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  const kind = body?.kind === 'seller' ? 'seller' : 'post'

  if (kind === 'seller') {
    const userId = String(body?.userId || '').trim()
    const tier = Number(body?.tier)
    const reason = String(body?.reason || '').trim()

    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ message: 'Invalid user id' }, { status: 400 })
    }
    if (![0, 1, 2].includes(tier)) {
      return NextResponse.json({ message: 'Tier must be 0, 1 or 2' }, { status: 400 })
    }
    if (tier > 0 && !reason) {
      return NextResponse.json(
        { message: 'A reason is required — it is stored in the audit trail' },
        { status: 400 }
      )
    }

    const { data, error } = await admin.rpc('admin_set_verification_service', {
      p_target: userId,
      p_tier: tier,
      p_reason: reason || null,
      p_actor: auth.userId,
      p_actor_email: auth.email,
    })

    if (error) {
      return NextResponse.json(
        { message: migrationHint(error.message) || error.message },
        { status: migrationHint(error.message) ? 501 : 400 }
      )
    }

    return NextResponse.json({ ok: true, audit: data })
  }

  // ---- listing verification ------------------------------------------------
  const postId = String(body?.postId || '').trim()
  const approve = body?.approve === true
  const checklist = body?.checklist
  const notes = String(body?.notes || '').trim()

  if (!UUID_RE.test(postId)) {
    return NextResponse.json({ message: 'Invalid post id' }, { status: 400 })
  }
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist)) {
    return NextResponse.json({ message: 'Checklist payload is required' }, { status: 400 })
  }

  if (approve) {
    const battery = String(checklist.battery_health_pct ?? '').trim()
    const imei = String(checklist.imei_last4 ?? '').trim()
    const lock = String(checklist.lock_status ?? '').trim()

    if (!battery) {
      return NextResponse.json(
        { message: 'Record the measured battery health before approving' },
        { status: 400 }
      )
    }
    if (!/^\d{4}$/.test(imei)) {
      return NextResponse.json(
        { message: 'IMEI last four must be exactly four digits' },
        { status: 400 }
      )
    }
    if (!['none', 'icloud', 'frp', 'unknown'].includes(lock) || lock === 'unknown') {
      return NextResponse.json(
        { message: 'Test the activation lock and record the result before approving' },
        { status: 400 }
      )
    }
    if (lock !== 'none') {
      return NextResponse.json(
        { message: 'A locked device cannot be verified. Reject it instead.' },
        { status: 400 }
      )
    }

    const missing = [
      ['check_in_person', 'physical inspection'],
      ['check_imei_photo', 'IMEI photo'],
      ['check_imei_match', 'IMEI match'],
      ['check_battery_measured', 'battery measurement'],
      ['check_lock_tested', 'lock test'],
    ].filter(([key]) => checklist[key] !== true)

    if (missing.length > 0) {
      return NextResponse.json(
        { message: `Complete the inspector checks: ${missing.map(([, label]) => label).join(', ')}` },
        { status: 400 }
      )
    }
  }

  if (!approve && !notes) {
    return NextResponse.json(
      { message: 'Add a short reason when rejecting a listing' },
      { status: 400 }
    )
  }

  const { data, error } = await admin.rpc('admin_verify_post', {
    p_post: postId,
    p_approve: approve,
    p_checklist: checklist,
    p_notes: notes || null,
    p_actor: auth.userId,
    p_actor_email: auth.email,
  })

  if (error) {
    const hint = migrationHint(error.message)
    return NextResponse.json(
      { message: hint || error.message },
      { status: hint ? 501 : 400 }
    )
  }

  return NextResponse.json({ ok: true, audit: data })
}
