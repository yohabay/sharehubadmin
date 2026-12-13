// Shared shapes for the admin verification queue. Kept free of server imports
// so the client page and the API route can both use them.

export type VerificationTab = 'listings' | 'sellers'
export type ListingFilter = 'pending' | 'verified' | 'all'

export const LOCK_OPTIONS = [
  { value: 'none', label: 'Unlocked — no iCloud / FRP' },
  { value: 'icloud', label: 'iCloud lock' },
  { value: 'frp', label: 'FRP (Google) lock' },
  { value: 'unknown', label: 'Not checked' },
] as const

export const CONDITION_OPTIONS = ['New', 'Like New', 'Good', 'Fair'] as const

export const TIER_LABELS: Record<number, string> = {
  0: 'Unverified',
  1: 'Verified seller',
  2: 'Verified dealer',
}

export const TIER_DESCRIPTIONS: Record<number, string> = {
  0: 'No identity check. Badge hidden.',
  1: 'Photo ID reviewed. Personal sellers.',
  2: 'Trade licence and shop address checked. Dealers.',
}

// Checklist keys stored in post_verification_audit.checklist. The first three
// are measurements the RPC copies onto the listing when approved.
export interface VerificationChecklist {
  battery_health_pct: string
  imei_last4: string
  lock_status: string
  condition: string
  repair_history: string
  box_included: boolean
  accessories: string
  // Inspector attestations — approval is blocked until the required ones are set.
  check_in_person: boolean
  check_imei_photo: boolean
  check_imei_match: boolean
  check_battery_measured: boolean
  check_lock_tested: boolean
  check_repairs_discussed: boolean
  check_accessories_confirmed: boolean
}

export const REQUIRED_CHECKS: Array<{
  key: keyof VerificationChecklist
  label: string
}> = [
  { key: 'check_in_person', label: 'I physically inspected this device' },
  { key: 'check_imei_photo', label: 'I photographed the IMEI screen' },
  { key: 'check_imei_match', label: 'IMEI last 4 matches the listing' },
  { key: 'check_battery_measured', label: 'Battery health was measured, not copied' },
  { key: 'check_lock_tested', label: 'Activation / Google lock was tested' },
]

export const OPTIONAL_CHECKS: Array<{
  key: keyof VerificationChecklist
  label: string
}> = [
  { key: 'check_repairs_discussed', label: 'Repair history discussed with the seller' },
  { key: 'check_accessories_confirmed', label: 'Box / accessories confirmed in hand' },
]

export interface ListingRow {
  id: string
  title: string
  description: string | null
  price: number | null
  location: string | null
  condition: string | null
  battery_health_pct: number | null
  storage_gb: number | null
  imei_last4: string | null
  lock_status: string | null
  repair_history: string | null
  box_included: boolean | null
  accessories: string[] | null
  verified_condition: boolean
  status: string
  created_at: string
  images: string[] | null
  user_id: string
  seller_name?: string | null
  seller_phone?: string | null
  seller_tier?: number | null
}

export interface SellerRow {
  id: string
  display_name: string | null
  phone: string | null
  location: string | null
  user_type: string | null
  verification_tier: number
  verified: boolean
  verified_at: string | null
  verification_notes: string | null
  created_at: string
  listing_count?: number
}

export interface ListingAuditRow {
  id: string
  post_id: string
  actor_email: string | null
  action: 'approved' | 'rejected' | 'updated'
  checklist: Record<string, unknown> | null
  notes: string | null
  created_at: string
  listing_title?: string | null
}

export interface SellerAuditRow {
  id: string
  target: string
  actor_email: string | null
  old_tier: number
  new_tier: number
  reason: string | null
  created_at: string
  target_name?: string | null
}

export interface VerificationCounts {
  pending: number
  verified: number
  tier1: number
  tier2: number
}

export function emptyChecklist(listing?: ListingRow | null): VerificationChecklist {
  return {
    battery_health_pct:
      listing?.battery_health_pct != null ? String(listing.battery_health_pct) : '',
    imei_last4: listing?.imei_last4 || '',
    lock_status: listing?.lock_status || 'unknown',
    condition: listing?.condition || '',
    repair_history: listing?.repair_history || '',
    box_included: Boolean(listing?.box_included),
    accessories: (listing?.accessories || []).join(', '),
    check_in_person: false,
    check_imei_photo: false,
    check_imei_match: false,
    check_battery_measured: false,
    check_lock_tested: false,
    check_repairs_discussed: false,
    check_accessories_confirmed: false,
  }
}

export function formatETB(value: number | null | undefined): string {
  if (value == null) return '—'
  return `ETB ${Math.round(value).toLocaleString('en-US')}`
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return ''
  const mins = Math.floor((Date.now() - then) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
