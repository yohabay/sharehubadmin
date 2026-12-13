// Phone-only create rules, ported from the Flutter app's PhoneListingRules.
// This is the single source of truth for both admin create-post forms.

export type Brand = 'samsung' | 'iphone'

export const PHONE_BRANDS: Brand[] = ['samsung', 'iphone']

/** Canonical labels stored in the `categories` table. */
export const PHONE_CATEGORY_LABELS = ['Samsung', 'iPhone'] as const

export const BRAND_ALIASES: Record<Brand, string[]> = {
  samsung: ['samsung', 'ሳምሰንግ', 'ሳምሱንግ', 'ሳምስንግ'],
  iphone: ['iphone', 'አይፎን', 'አይ ፎን'],
}

export const STORAGE_OPTIONS = [64, 128, 256, 512, 1024]
export const CONDITIONS = ['New', 'Like New', 'Good', 'Fair']
export const LOCK_STATES = [
  { value: 'none', label: 'No lock' },
  { value: 'icloud', label: 'iCloud lock' },
  { value: 'frp', label: 'FRP lock' },
  { value: 'unknown', label: 'Not sure' },
]

/**
 * Buyer-side lock preference. The database only accepts these two values in
 * `want_lock_status`; seller states (icloud/frp/unknown) must never go there.
 */
export const WANT_LOCK_STATES = [
  { value: 'any', label: 'Any lock status' },
  { value: 'none', label: 'Unlocked only' },
] as const

export function normalizeWantLockStatus(value?: string | null): 'none' | 'any' {
  return value === 'none' ? 'none' : 'any'
}

export function normalizeBrand(value?: string | null): string {
  return (value ?? '').trim().toLowerCase()
}

export function isPhoneCategory(value?: string | null): boolean {
  const key = normalizeBrand(value)
  return key === 'samsung' || key === 'iphone'
}

export function brandKeyFor(value?: string | null): Brand | null {
  const key = normalizeBrand(value)
  return key === 'samsung' || key === 'iphone' ? key : null
}

/** Canonical category label ('Samsung' / 'iPhone') for any accepted spelling. */
export function categoryLabelFor(value?: string | null): string {
  const key = brandKeyFor(value)
  return key === 'iphone' ? 'iPhone' : 'Samsung'
}

/** Brand keys found in a title, in a stable order. English or Amharic. */
export function detectBrands(title: string): Brand[] {
  const text = (title ?? '').toLowerCase()
  return PHONE_BRANDS.filter((brand) =>
    BRAND_ALIASES[brand].some((alias) => text.includes(alias.toLowerCase())),
  )
}

export function isValidPhoneTitle(title: string): boolean {
  return detectBrands(title).length > 0
}

export function titleMatchesCategory(
  title: string,
  category?: string | null,
): boolean {
  const key = brandKeyFor(category)
  if (!key) return false
  return detectBrands(title).includes(key)
}

/** Category suggested from the brand written in the title. '' when unclear. */
export function suggestCategoryFromTitle(title: string): string {
  const brands = detectBrands(title)
  return brands.length === 1 ? categoryLabelFor(brands[0]) : ''
}

/** Default title built from the selected brand/model, like the mobile app. */
export function generatedTitle({
  category,
  model,
  isNeed,
}: {
  category?: string | null
  model?: string | null
  isNeed: boolean
}): string {
  if (!isPhoneCategory(category)) return ''
  const key = brandKeyFor(category)!
  const brand = key === 'iphone' ? 'iPhone' : 'Samsung'
  const selected = (model ?? '').trim()
  const lower = selected.toLowerCase()
  const subject =
    !selected || lower.includes(key)
      ? selected || `${brand} phone`
      : `${brand} ${selected}`
  return isNeed ? `Looking for ${subject}` : subject
}

/** Battery health is an iPhone-only signal. */
export function showsBatteryHealth(category?: string | null): boolean {
  return brandKeyFor(category) === 'iphone'
}

/** Lock field name shown for the selected brand. */
export function lockKindFor(category?: string | null): 'icloud' | 'frp' {
  return brandKeyFor(category) === 'iphone' ? 'icloud' : 'frp'
}

export function validatePhonePost({
  title,
  category,
  isOffer,
  hasPhoto,
  price,
}: {
  title: string
  category?: string | null
  isOffer: boolean
  hasPhoto: boolean
  price: number
}): string | null {
  if (!isPhoneCategory(category)) {
    return 'Choose Samsung or iPhone as the category'
  }
  if (!title.trim()) return 'Please enter a title for your post'
  if (!isValidPhoneTitle(title)) {
    return 'The title must include Samsung or iPhone'
  }
  if (!titleMatchesCategory(title, category)) {
    return 'The title brand must match the selected category'
  }
  if (isOffer && !hasPhoto) {
    return 'Please add at least one photo for your listing'
  }
  if (!Number.isFinite(price) || price <= 0) {
    return isOffer
      ? 'Please enter a price for your listing'
      : 'Please enter your maximum budget'
  }
  return null
}
