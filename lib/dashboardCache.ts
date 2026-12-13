// Lightweight session cache so navigating from the dashboard to a detail page
// and back does not re-download every table. It survives client-side route
// changes and reloads, but is cleared on logout.
const CACHE_KEY = 'dealora-admin-dashboard-v1'
const CACHE_VERSION = 1

export interface DashboardSnapshot {
  version: number
  cachedAt: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  profiles: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  posts: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  messages: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  comments: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ratings: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  categories: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  phoneModels: any[]
}

export function readDashboardCache(): DashboardSnapshot | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DashboardSnapshot
    if (parsed.version !== CACHE_VERSION) return null
    return parsed
  } catch {
    return null
  }
}

export function writeDashboardCache(
  snapshot: Omit<DashboardSnapshot, 'version' | 'cachedAt'>
): void {
  if (typeof window === 'undefined') return
  try {
    const payload: DashboardSnapshot = {
      ...snapshot,
      version: CACHE_VERSION,
      cachedAt: Date.now(),
    }
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload))
  } catch {
    // Cache failures are non-fatal — the app still works with a fresh fetch.
  }
}

export function clearDashboardCache(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(CACHE_KEY)
  } catch {
    // Ignore storage errors (private mode / quota).
  }
}
