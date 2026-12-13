'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  BadgeCheck,
  BatteryMedium,
  Check,
  CheckCircle2,
  Clock,
  Fingerprint,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldX,
  Smartphone,
  Store,
  Wrench,
  X,
  XCircle,
} from 'lucide-react'
import {
  CONDITION_OPTIONS,
  LOCK_OPTIONS,
  OPTIONAL_CHECKS,
  REQUIRED_CHECKS,
  TIER_DESCRIPTIONS,
  TIER_LABELS,
  emptyChecklist,
  formatETB,
  timeAgo,
  type ListingAuditRow,
  type ListingFilter,
  type ListingRow,
  type SellerAuditRow,
  type SellerRow,
  type VerificationChecklist,
  type VerificationCounts,
  type VerificationTab,
} from '@/lib/verificationTypes'

type Toast = { type: 'success' | 'error'; message: string }

const EMPTY_COUNTS: VerificationCounts = { pending: 0, verified: 0, tier1: 0, tier2: 0 }

function StatusBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="badge badge-success gap-1">
      <BadgeCheck className="h-3.5 w-3.5" /> Verified
    </span>
  ) : (
    <span className="badge badge-warning gap-1">
      <Clock className="h-3.5 w-3.5" /> Pending
    </span>
  )
}

function TierBadge({ tier }: { tier: number }) {
  if (tier >= 2) {
    return (
      <span className="badge gap-1 bg-emerald-100 text-emerald-800">
        <Store className="h-3.5 w-3.5" /> Dealer
      </span>
    )
  }
  if (tier >= 1) {
    return (
      <span className="badge gap-1 bg-blue-100 text-blue-800">
        <BadgeCheck className="h-3.5 w-3.5" /> Verified
      </span>
    )
  }
  return <span className="badge bg-slate-100 text-slate-600">Unverified</span>
}

function Chip({
  icon: Icon,
  children,
  tone = 'slate',
}: {
  icon?: React.ComponentType<{ className?: string }>
  children: React.ReactNode
  tone?: 'slate' | 'green' | 'amber' | 'red'
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>
      {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
      {children}
    </span>
  )
}

function MetricCard({
  label,
  value,
  hint,
  tone,
  icon: Icon,
}: {
  label: string
  value: number
  hint: string
  tone: 'amber' | 'emerald' | 'blue' | 'indigo'
  icon: React.ComponentType<{ className?: string }>
}) {
  const tones = {
    amber: 'from-amber-500 to-orange-600',
    emerald: 'from-emerald-500 to-teal-600',
    blue: 'from-blue-500 to-indigo-600',
    indigo: 'from-indigo-500 to-violet-600',
  }
  return (
    <div className="card flex items-center gap-4 p-4">
      <div className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${tones[tone]} text-white`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-2xl font-bold leading-none text-slate-900">{value}</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{label}</p>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
    </div>
  )
}

export default function VerificationPage() {
  const router = useRouter()

  const [tab, setTab] = useState<VerificationTab>('listings')
  const [filter, setFilter] = useState<ListingFilter>('pending')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const [listings, setListings] = useState<ListingRow[]>([])
  const [sellers, setSellers] = useState<SellerRow[]>([])
  const [listingAudits, setListingAudits] = useState<ListingAuditRow[]>([])
  const [sellerAudits, setSellerAudits] = useState<SellerAuditRow[]>([])
  const [counts, setCounts] = useState<VerificationCounts>(EMPTY_COUNTS)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [migrationMissing, setMigrationMissing] = useState(false)

  const [selected, setSelected] = useState<ListingRow | null>(null)
  const [editingSeller, setEditingSeller] = useState<SellerRow | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  // Deep link from the users list: open the Sellers tab directly.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'sellers') {
      setTab('sellers')
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    const params = new URLSearchParams({ tab })
    if (tab === 'listings') params.set('filter', filter)
    if (debouncedSearch) params.set('q', debouncedSearch)

    try {
      const res = await fetch(`/api/admin/verification?${params.toString()}`, {
        cache: 'no-store',
      })
      if (res.status === 401) {
        router.replace('/login')
        return
      }
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload?.message || 'Could not load the verification queue')

      if (tab === 'listings') {
        setListings(payload.listings || [])
        setListingAudits(payload.audits || [])
        setMigrationMissing(Boolean(payload.migrationMissing))
      } else {
        setSellers(payload.sellers || [])
        setSellerAudits(payload.audits || [])
      }
      setCounts(payload.counts || EMPTY_COUNTS)
    } catch (error: any) {
      setLoadError(error?.message || 'Could not load the verification queue')
    } finally {
      setLoading(false)
    }
  }, [tab, filter, debouncedSearch, router])

  useEffect(() => {
    load()
  }, [load])

  // Deep link from the post detail page: /verification?post=<id>
  useEffect(() => {
    const postId = new URLSearchParams(window.location.search).get('post')
    if (!postId) return

    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(
          `/api/admin/verification?postId=${encodeURIComponent(postId)}`,
          { cache: 'no-store' }
        )
        if (res.status === 401) {
          router.replace('/login')
          return
        }
        const payload = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(payload?.message || 'Listing not found')
        if (!cancelled && payload.row) setSelected(payload.row)
      } catch (error: any) {
        if (!cancelled) setToast({ type: 'error', message: error?.message || 'Listing not found' })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [router])

  function handleSaved(message: string, kind: 'success' | 'error' = 'success') {
    setToast({ type: kind, message })
    if (kind === 'success') {
      setSelected(null)
      setEditingSeller(null)
      load()
    }
  }

  const hasListings = listings.length > 0
  const hasSellers = sellers.length > 0
  const activeAudits = tab === 'listings' ? listingAudits : sellerAudits

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {toast && (
        <div className="fixed bottom-6 right-6 z-[60] animate-fadeIn">
          <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <XCircle className="h-5 w-5" />
            )}
            <span className="text-sm font-medium">{toast.message}</span>
            <button onClick={() => setToast(null)} className="ml-2 opacity-80 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-20 border-b bg-white/80 shadow-sm backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="rounded-xl p-2 transition hover:bg-slate-100"
              aria-label="Back to dashboard"
            >
              <ArrowLeft className="h-5 w-5 text-slate-600" />
            </Link>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold leading-tight text-slate-900">Verification</h1>
                <p className="text-xs text-slate-500">
                  Physically checked condition — one listing at a time
                </p>
              </div>
            </div>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="btn btn-secondary btn-sm"
            title="Reload the queue"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Listings pending"
            value={counts.pending}
            hint="Offers with no verified condition"
            tone="amber"
            icon={Clock}
          />
          <MetricCard
            label="Listings verified"
            value={counts.verified}
            hint="Condition checked in person"
            tone="emerald"
            icon={BadgeCheck}
          />
          <MetricCard
            label="Verified dealers"
            value={counts.tier2}
            hint="Licence and shop checked"
            tone="indigo"
            icon={Store}
          />
          <MetricCard
            label="Verified sellers"
            value={counts.tier1}
            hint="Photo ID reviewed"
            tone="blue"
            icon={ShieldCheck}
          />
        </div>

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <button
              onClick={() => setTab('listings')}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                tab === 'listings'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Listings
              {counts.pending > 0 && (
                <span
                  className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    tab === 'listings' ? 'bg-white/20' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {counts.pending}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab('sellers')}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                tab === 'sellers'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sellers
            </button>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={tab === 'listings' ? 'Search listing titles…' : 'Search seller names…'}
              className="form-input pl-9"
            />
          </div>
        </div>

        {tab === 'listings' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {(['pending', 'verified', 'all'] as ListingFilter[]).map((value) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                  filter === value
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        )}

        {migrationMissing && (
          <div className="mt-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <Info className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <div>
              <p className="font-semibold">Audit trail not installed yet</p>
              <p>
                Run <code className="rounded bg-amber-100 px-1">sql/ADMIN_VERIFICATION_WORKFLOW.sql</code>{' '}
                in Supabase. The queue loads, but approvals will fail until the RPC exists.
              </p>
            </div>
          </div>
        )}

        {loadError && (
          <div className="mt-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <ShieldX className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <div>
              <p className="font-semibold">Could not load the queue</p>
              <p>{loadError}</p>
            </div>
          </div>
        )}

        {/* Listings */}
        {tab === 'listings' && (
          <section className="mt-5">
            {loading ? (
              <div className="flex items-center justify-center py-24 text-slate-500">
                <Loader2 className="mr-3 h-6 w-6 animate-spin" /> Loading listings…
              </div>
            ) : !hasListings ? (
              <div className="card flex flex-col items-center justify-center gap-3 py-20 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <p className="font-semibold text-slate-900">
                    {filter === 'pending' ? 'Nothing waiting for inspection' : 'No listings match'}
                  </p>
                  <p className="text-sm text-slate-500">
                    {filter === 'pending'
                      ? 'Every offer on this filter has been reviewed.'
                      : 'Try a different filter or clear the search.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {listings.map((listing) => {
                  const thumbnail = listing.images?.[0]
                  return (
                    <article
                      key={listing.id}
                      className="card flex flex-col overflow-hidden p-0 transition hover:shadow-md"
                    >
                      <div className="relative h-40 bg-slate-100">
                        {thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbnail}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-slate-400">
                            <Smartphone className="h-10 w-10" />
                          </div>
                        )}
                        <div className="absolute left-3 top-3">
                          <StatusBadge verified={listing.verified_condition} />
                        </div>
                        <div className="absolute bottom-3 right-3 rounded-lg bg-slate-900/80 px-2 py-1 text-sm font-bold text-white">
                          {formatETB(listing.price)}
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <h3 className="line-clamp-2 font-semibold text-slate-900">
                          {listing.title}
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Store className="h-3.5 w-3.5" />
                            {listing.seller_name || 'Unknown seller'}
                          </span>
                          {listing.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5" />
                              {listing.location}
                            </span>
                          )}
                          <span>· {timeAgo(listing.created_at)}</span>
                        </p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {listing.battery_health_pct != null && (
                            <Chip icon={BatteryMedium}>{listing.battery_health_pct}% battery</Chip>
                          )}
                          {listing.storage_gb != null && <Chip>{listing.storage_gb}GB</Chip>}
                          {listing.condition && <Chip>{listing.condition}</Chip>}
                          {listing.imei_last4 && <Chip icon={Fingerprint}>IMEI ·{listing.imei_last4}</Chip>}
                          {listing.lock_status === 'none' ? (
                            <Chip icon={Lock} tone="green">
                              Unlocked
                            </Chip>
                          ) : listing.lock_status && listing.lock_status !== 'none' ? (
                            <Chip icon={Lock} tone="red">
                              Locked
                            </Chip>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
                        <span className="text-xs text-slate-500">
                          {listing.verified_condition ? 'Condition verified' : 'Seller-reported only'}
                        </span>
                        <button
                          onClick={() => setSelected(listing)}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700"
                        >
                          {listing.verified_condition ? 'Review' : 'Inspect'}
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* Sellers */}
        {tab === 'sellers' && (
          <section className="mt-5">
            {loading ? (
              <div className="flex items-center justify-center py-24 text-slate-500">
                <Loader2 className="mr-3 h-6 w-6 animate-spin" /> Loading sellers…
              </div>
            ) : !hasSellers ? (
              <div className="card py-20 text-center">
                <p className="font-semibold text-slate-900">No sellers match this search</p>
                <p className="text-sm text-slate-500">Clear the search to see every account.</p>
              </div>
            ) : (
              <div className="card overflow-hidden p-0">
                <div className="overflow-x-auto">
                  <table className="data-table w-full">
                    <thead>
                      <tr>
                        <th>Seller</th>
                        <th>Contact</th>
                        <th>Tier</th>
                        <th>Listings</th>
                        <th>Joined</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sellers.map((seller) => (
                        <tr key={seller.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-semibold text-white">
                                {(seller.display_name || '?').slice(0, 1).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-medium text-slate-900">
                                  {seller.display_name || 'Unnamed account'}
                                </p>
                                <p className="text-xs capitalize text-slate-500">
                                  {seller.user_type || 'member'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="space-y-0.5 text-xs text-slate-600">
                              {seller.phone ? (
                                <p className="inline-flex items-center gap-1">
                                  <Phone className="h-3.5 w-3.5" /> {seller.phone}
                                </p>
                              ) : (
                                <p className="text-slate-400">No phone</p>
                              )}
                              {seller.location && (
                                <p className="inline-flex items-center gap-1 text-slate-500">
                                  <MapPin className="h-3.5 w-3.5" /> {seller.location}
                                </p>
                              )}
                            </div>
                          </td>
                          <td>
                            <TierBadge tier={seller.verification_tier} />
                            {seller.verification_notes && (
                              <p className="mt-1 max-w-[180px] truncate text-[11px] text-slate-500">
                                {seller.verification_notes}
                              </p>
                            )}
                          </td>
                          <td className="text-slate-700">{seller.listing_count ?? 0}</td>
                          <td className="text-slate-500">
                            {new Date(seller.created_at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="text-right">
                            <button
                              onClick={() => setEditingSeller(seller)}
                              className="btn btn-secondary btn-sm"
                            >
                              Manage tier
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Audit trail */}
        <section className="mt-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500">
              <Clock className="h-4 w-4" />
              Recent activity
            </h2>
            <span className="text-xs text-slate-400">Every action is appended, never edited</span>
          </div>

          {activeAudits.length === 0 ? (
            <div className="card p-6 text-sm text-slate-500">
              No verification activity yet. Approvals and rejections will appear here with the
              inspector&apos;s email and checklist.
            </div>
          ) : (
            <ul className="card divide-y divide-slate-100 p-0">
              {tab === 'listings'
                ? listingAudits.map((row) => (
                    <li key={row.id} className="flex items-start gap-3 p-4">
                      <div
                        className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${
                          row.action === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {row.action === 'approved' ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-slate-800">
                          <span className="font-semibold capitalize">{row.action}</span>{' '}
                          {row.listing_title ? (
                            <span className="text-slate-600">“{row.listing_title}”</span>
                          ) : (
                            <span className="text-slate-400">listing removed</span>
                          )}
                        </p>
                        {row.notes && <p className="text-xs text-slate-500">{row.notes}</p>}
                        <p className="mt-1 text-[11px] text-slate-400">
                          {row.actor_email || 'unknown admin'} · {timeAgo(row.created_at)}
                        </p>
                      </div>
                    </li>
                  ))
                : sellerAudits.map((row) => (
                    <li key={row.id} className="flex items-start gap-3 p-4">
                      <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-slate-800">
                          <span className="font-semibold">
                            {row.target_name || 'Seller'}
                          </span>{' '}
                          {row.new_tier > row.old_tier ? 'upgraded' : 'changed'}{' '}
                          <span className="text-slate-600">
                            {TIER_LABELS[row.old_tier] || row.old_tier} →{' '}
                            {TIER_LABELS[row.new_tier] || row.new_tier}
                          </span>
                        </p>
                        {row.reason && <p className="text-xs text-slate-500">{row.reason}</p>}
                        <p className="mt-1 text-[11px] text-slate-400">
                          {row.actor_email || 'unknown admin'} · {timeAgo(row.created_at)}
                        </p>
                      </div>
                    </li>
                  ))}
            </ul>
          )}
        </section>
      </main>

      {selected && (
        <ReviewPanel
          listing={selected}
          onClose={() => setSelected(null)}
          onDone={(message, kind) => handleSaved(message, kind)}
          onAuthLost={() => router.replace('/login')}
        />
      )}

      {editingSeller && (
        <SellerTierDialog
          seller={editingSeller}
          onClose={() => setEditingSeller(null)}
          onDone={(message, kind) => handleSaved(message, kind)}
          onAuthLost={() => router.replace('/login')}
        />
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Review panel                                                               */
/* -------------------------------------------------------------------------- */

function ReviewPanel({
  listing,
  onClose,
  onDone,
  onAuthLost,
}: {
  listing: ListingRow
  onClose: () => void
  onDone: (message: string, kind?: 'success' | 'error') => void
  onAuthLost: () => void
}) {
  const [checklist, setChecklist] = useState<VerificationChecklist>(() => emptyChecklist(listing))
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState<'approve' | 'reject' | null>(null)

  const requiredDone = REQUIRED_CHECKS.every((check) => checklist[check.key] === true)
  const missingObservations =
    !checklist.battery_health_pct.trim() ||
    !/^\d{4}$/.test(checklist.imei_last4.trim()) ||
    checklist.lock_status === 'unknown'
  const canApprove = requiredDone && !missingObservations && checklist.lock_status === 'none'

  function update<K extends keyof VerificationChecklist>(
    key: K,
    value: VerificationChecklist[K]
  ) {
    setChecklist((current) => ({ ...current, [key]: value }))
  }

  async function submit(approve: boolean) {
    setSaving(approve ? 'approve' : 'reject')
    try {
      const res = await fetch('/api/admin/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'post',
          postId: listing.id,
          approve,
          checklist,
          notes,
        }),
      })
      if (res.status === 401) {
        onAuthLost()
        return
      }
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload?.message || 'Could not save the verification')
      onDone(approve ? 'Listing verified.' : 'Listing rejected and flag cleared.')
    } catch (error: any) {
      onDone(error?.message || 'Could not save the verification', 'error')
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
              Condition inspection
            </p>
            <h2 className="truncate text-lg font-bold text-slate-900">{listing.title}</h2>
            <p className="mt-1 text-xs text-slate-500">
              {listing.seller_name || 'Unknown seller'}
              {listing.seller_phone ? ` · ${listing.seller_phone}` : ''} ·{' '}
              {formatETB(listing.price)}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Close">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Seller's claim */}
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              What the seller claimed
            </h3>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Smartphone className="h-4 w-4" /> {listing.condition || 'No condition'}
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <BatteryMedium className="h-4 w-4" />
                {listing.battery_health_pct != null
                  ? `${listing.battery_health_pct}% battery`
                  : 'No battery figure'}
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Fingerprint className="h-4 w-4" />
                {listing.imei_last4 ? `IMEI ·${listing.imei_last4}` : 'No IMEI'}
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Lock className="h-4 w-4" />
                {listing.lock_status || 'Lock unknown'}
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Wrench className="h-4 w-4" />
                {listing.repair_history || 'No repairs stated'}
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Package className="h-4 w-4" />
                {listing.box_included ? 'Box included' : 'No box'}
              </div>
            </div>
          </section>

          {/* Measurements */}
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              What you measured
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  Battery health (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={checklist.battery_health_pct}
                  onChange={(event) => update('battery_health_pct', event.target.value)}
                  className="form-input"
                  placeholder="87"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  IMEI last four
                </span>
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={checklist.imei_last4}
                  onChange={(event) =>
                    update('imei_last4', event.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  className="form-input"
                  placeholder="4821"
                />
              </label>

              <label className="col-span-2 block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  Activation lock
                </span>
                <select
                  value={checklist.lock_status}
                  onChange={(event) => update('lock_status', event.target.value)}
                  className="form-select"
                >
                  {LOCK_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Condition</span>
                <select
                  value={checklist.condition}
                  onChange={(event) => update('condition', event.target.value)}
                  className="form-select"
                >
                  <option value="">Not recorded</option>
                  {CONDITION_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  Accessories in hand
                </span>
                <input
                  value={checklist.accessories}
                  onChange={(event) => update('accessories', event.target.value)}
                  className="form-input"
                  placeholder="Charger, case"
                />
              </label>

              <label className="col-span-2 block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  Repair history found
                </span>
                <textarea
                  value={checklist.repair_history}
                  onChange={(event) => update('repair_history', event.target.value)}
                  className="form-input"
                  rows={2}
                  placeholder="Screen replaced at Bole, March 2026…"
                />
              </label>

              <label className="col-span-2 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={checklist.box_included}
                  onChange={(event) => update('box_included', event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Original box present
              </label>
            </div>
          </section>

          {/* Attestations */}
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Inspector checks
            </h3>
            <div className="space-y-2">
              {REQUIRED_CHECKS.map((check) => (
                <label
                  key={check.key}
                  className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={checklist[check.key] === true}
                    onChange={(event) => update(check.key, event.target.checked as never)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    {check.label}
                    <span className="ml-1 text-red-500">*</span>
                  </span>
                </label>
              ))}
              {OPTIONAL_CHECKS.map((check) => (
                <label
                  key={check.key}
                  className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600"
                >
                  <input
                    type="checkbox"
                    checked={checklist[check.key] === true}
                    onChange={(event) => update(check.key, event.target.checked as never)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{check.label}</span>
                </label>
              ))}
            </div>
          </section>

          <section>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Notes (required to reject)
              </span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="form-input"
                rows={3}
                placeholder="What the buyer should know. Stored in the audit trail."
              />
            </label>
          </section>
        </div>

        <footer className="border-t border-slate-200 p-5">
          {!canApprove && (
            <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                Approval needs a battery figure, four IMEI digits, an unlocked device and all five
                required checks.
              </span>
            </p>
          )}
          <div className="flex gap-3">
            <button
              onClick={() => submit(false)}
              disabled={saving !== null}
              className="btn btn-danger flex-1 disabled:opacity-50"
            >
              {saving === 'reject' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldX className="h-4 w-4" />
              )}
              {listing.verified_condition ? 'Revoke verification' : 'Reject'}
            </button>
            <button
              onClick={() => submit(true)}
              disabled={saving !== null || !canApprove}
              className="btn flex-1 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving === 'approve' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BadgeCheck className="h-4 w-4" />
              )}
              {listing.verified_condition ? 'Re-verify listing' : 'Approve & verify'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Seller tier dialog                                                         */
/* -------------------------------------------------------------------------- */

function SellerTierDialog({
  seller,
  onClose,
  onDone,
  onAuthLost,
}: {
  seller: SellerRow
  onClose: () => void
  onDone: (message: string, kind?: 'success' | 'error') => void
  onAuthLost: () => void
}) {
  const [tier, setTier] = useState<number>(seller.verification_tier ?? 0)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const changed = tier !== (seller.verification_tier ?? 0)

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/admin/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'seller', userId: seller.id, tier, reason }),
      })
      if (res.status === 401) {
        onAuthLost()
        return
      }
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload?.message || 'Could not change the tier')
      onDone(`${seller.display_name || 'Seller'} set to ${TIER_LABELS[tier]}.`)
    } catch (error: any) {
      onDone(error?.message || 'Could not change the tier', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-content max-w-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Seller verification</h2>
            <p className="text-sm text-slate-500">
              {seller.display_name || 'Unnamed account'}
              {seller.phone ? ` · ${seller.phone}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Close">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>

        <div className="space-y-2">
          {[0, 1, 2].map((value) => (
            <label
              key={value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                tier === value
                  ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-200'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="tier"
                checked={tier === value}
                onChange={() => setTier(value)}
                className="mt-1 h-4 w-4 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  {TIER_LABELS[value]}
                </span>
                <span className="block text-xs text-slate-500">{TIER_DESCRIPTIONS[value]}</span>
              </span>
            </label>
          ))}
        </div>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
            Reason {tier > 0 && <span className="text-red-500">*</span>}
          </span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            className="form-input"
            placeholder="ID card checked, shop visited at Alemnesh Plaza…"
          />
        </label>

        <div className="mt-5 flex justify-end gap-3">
          <button onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving || !changed || (tier > 0 && !reason.trim())}
            className="btn btn-primary disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save tier
          </button>
        </div>
      </div>
    </div>
  )
}
