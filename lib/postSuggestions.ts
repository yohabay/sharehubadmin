import {
  generatedTitle,
  PHONE_CATEGORY_LABELS,
  suggestCategoryFromTitle,
} from './phoneListingRules'

export type PostType = 'need' | 'offer'

// Fallback only. The live list is the enabled rows of `categories`, which is
// phone-only in Dealora: Samsung and iPhone.
export const POST_CATEGORIES: string[] = [...PHONE_CATEGORY_LABELS]

export const CONDITIONS = ['New', 'Like New', 'Good', 'Fair']
export const URGENCIES = ['ASAP', 'This Week', 'This Month', 'Flexible']

// Same four steps the mobile app shows.
export const STEP_TITLES = ['Basics', 'Photos', 'Details', 'Review']
export const STEP_SUBTITLES = [
  'Select category',
  'Show off photos',
  'Title, location, price & condition',
  'Review & publish',
]

export const INTENT_LABELS: Record<'need' | 'offer', string> = {
  need: 'Buying',
  offer: 'Selling',
}

function cleanSubject(title: string): string {
  let value = (title ?? '').trim()
  if (!value) return 'this phone'
  const lower = value.toLowerCase()
  const prefixes = [
    'looking to buy ',
    'looking for ',
    'want to buy ',
    'buying ',
    'wanted ',
    'selling ',
    'for sale ',
    'sell ',
  ]
  for (const prefix of prefixes) {
    if (lower.startsWith(prefix)) {
      value = value.slice(prefix.length).trim()
      break
    }
  }
  return value || 'this phone'
}

/** Brand-aware title suggestions. Every suggestion passes the phone gate. */
export function generateTitleSuggestions(
  partialTitle: string,
  type: PostType,
  category?: string,
  model?: string,
): string[] {
  const trimmed = (partialTitle ?? '').trim()
  const isNeed = type === 'need'
  const fromForm = generatedTitle({ category, model, isNeed })
  const suggestions: string[] = []

  if (fromForm) suggestions.push(fromForm)

  if (trimmed) {
    const subject = cleanSubject(trimmed)
    const cap = subject[0].toUpperCase() + subject.slice(1)
    // Never suggest a title without the required brand.
    const safe = /samsung|iphone|ሳምሰንግ|ሳምሱንግ|ሳምስንግ|አይፎን|አይ ፎን/i.test(cap)
      ? cap
      : generatedTitle({ category, model, isNeed }) ||
        `${isNeed ? 'Looking for' : 'Selling'} ${isNeed ? 'iPhone' : 'Samsung'} ${cap}`
    suggestions.push(isNeed ? `Looking for ${safe}` : safe)
  }

  const examples = isNeed
    ? ['Looking for iPhone 13 256GB', 'Looking for Samsung Galaxy S23']
    : ['iPhone 13 256GB - like new', 'Samsung Galaxy S23 Ultra - excellent']
  suggestions.push(...examples)

  return Array.from(new Set(suggestions)).slice(0, 4)
}

/** The brand written in the title becomes the phone category. */
export function suggestCategory(title: string): string {
  return suggestCategoryFromTitle(title ?? '')
}

export function generateDescriptionSuggestions({
  title,
  type,
  category,
  model,
  condition,
  location,
  price,
  storageGb,
  batteryHealthPct,
  lockStatus,
  boxIncluded,
  accessories,
}: {
  title: string
  type: PostType
  category?: string
  model?: string
  condition?: string
  location?: string
  price?: string
  storageGb?: string | number
  batteryHealthPct?: string | number
  lockStatus?: string
  boxIncluded?: boolean
  accessories?: string
}): string[] {
  const subject = cleanSubject(title)
  const where = location?.trim() || 'my area'
  const cond = condition?.trim() || 'good'
  const priceHint = price?.trim() ? ` Price: ${price.trim()} Birr.` : ''
  const brandLabel =
    category?.trim().toLowerCase() === 'iphone' ? 'iPhone' : 'Samsung'
  const storage = storageGb ? `${storageGb}GB ` : ''
  const battery = batteryHealthPct ? `, ${batteryHealthPct}% battery health` : ''
  const lock = lockStatus && lockStatus !== 'unknown' ? `, ${lockStatus}` : ''
  const box = boxIncluded ? ' with the original box' : ''
  const extras = accessories?.trim() ? ` Included: ${accessories.trim()}.` : ''
  const specs = `${storage}${subject}${battery}${lock}${box}`

  if (type === 'offer') {
    return [
      `Selling ${specs} in ${cond} condition.${priceHint} Located in ${where}. Message me for more photos.${extras}`,
      `${brandLabel} ${specs} for sale (${cond}).${priceHint} Serious buyers only — happy to answer questions. Meet around ${where}.${extras}`,
      `Up for sale: ${specs} (${cond}).${priceHint} Pickup near ${where}.${extras}`,
    ]
  }

  return [
    `Looking to buy ${storage}${subject} in good working condition.${priceHint} Please share photos and details. Can meet around ${where}.${extras}`,
    `Need ${storage}${subject}${battery}.${priceHint} Happy to meet near ${where} for a quick deal.${extras}`,
    `Searching for ${brandLabel} ${storage}${subject} in ${cond} condition.${priceHint} Open to reasonable prices. I can pick up around ${where}.${extras}`,
  ]
}
