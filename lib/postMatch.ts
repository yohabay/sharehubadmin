export interface MatchablePost {
  id: string;
  user_id: string;
  type: string;
  title: string;
  description: string | null;
  category: string | null;
  model: string | null;
  location: string | null;
  price: number | null;
  status: string;
  created_at: string;
}

export interface PostMatch {
  post: MatchablePost;
  score: number;
  reasons: string[];
}

interface PostSpecs {
  brand: Set<string>;
  model: Set<string>;
  cpu: Set<string>;
  ram: Set<string>;
  storage: Set<string>;
  keywords: Set<string>;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'want',
  'need',
  'sell',
  'selling',
  'buy',
  'buying',
  'new',
  'used',
  'clean',
  'only',
  'month',
  'months',
  'below',
  'under',
  'above',
  'looking',
]);

const PRODUCT_TYPES = new Set([
  'laptop',
  'phone',
  'tablet',
  'computer',
  'charger',
  'headphone',
  'speaker',
]);

const BRANDS = [
  'hp',
  'dell',
  'lenovo',
  'asus',
  'acer',
  'apple',
  'macbook',
  'samsung',
  'iphone',
];

function isBuyPost(post: MatchablePost): boolean {
  return post.type === 'need' || post.type === 'buy';
}

function isSellPost(post: MatchablePost): boolean {
  return post.type === 'offer' || post.type === 'sell';
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function intersect(left: Set<string>, right: Set<string>): Set<string> {
  const result = new Set<string>();
  left.forEach((value) => {
    if (right.has(value)) result.add(value);
  });
  return result;
}

function extractValues(text: string, values: string[]): Set<string> {
  const result = new Set<string>();
  for (const value of values) {
    if (new RegExp(`\\b${value}\\b`).test(text)) result.add(value);
  }
  return result;
}

function extractSpecs(post: MatchablePost): PostSpecs {
  const text = normalize(
    `${post.title} ${post.description || ''} ${post.category || ''}`
  );
  const words = new Set(text.split(' ').filter((word) => word.length > 1));

  const models = new Set<string>();
  Array.from(
    text.matchAll(
      /\b(?:s\d+|a\d+|note\d+|galaxy\s*\w+|iphone\s*\d+|smart\s*\d+|infinix\s*\w+)\b/g
    )
  ).forEach((match) => {
    models.add(match[0].toLowerCase().replaceAll('galaxy ', 'galaxy'));
  });

  const cpus = new Set<string>();
  Array.from(text.matchAll(/\b(?:core\s*)?i[3579]\b|\bryzen\s*[3579]\b/g)).forEach((match) => {
    cpus.add(match[0].replaceAll('core ', '').replaceAll(' ', ''));
  });

  const rams = new Set<string>();
  Array.from(
    text.matchAll(/\b(?:4|8|12|16|24|32|64)\s*(?:gb|g)\s*(?:ram)?\b/g)
  ).forEach((match) => {
    rams.add(match[0].replace(/\s*ram/, '').replaceAll(' ', ''));
  });

  const storage = new Set<string>();
  Array.from(
    text.matchAll(
      /\b(?:128|256|512)\s*(?:gb|g)\b|\b(?:1|2|4)\s*(?:tb|tera|terabyte)\b/g
    )
  ).forEach((match) => {
    storage.add(
      match[0].replaceAll('tera', 'tb').replaceAll('terabyte', 'tb').replaceAll(' ', '')
    );
  });

  const keywords = new Set(
    Array.from(words)
      .filter((word) => !STOP_WORDS.has(word))
      .filter((word) => word.length > 2 || /i[3579]/.test(word))
  );

  return {
    brand: extractValues(text, BRANDS),
    model: models,
    cpu: cpus,
    ram: rams,
    storage,
    keywords,
  };
}

function weightedSpecScore(
  key: keyof PostSpecs,
  sourceSpecs: PostSpecs,
  candidateSpecs: PostSpecs,
  weight: number,
  reasons: string[]
): number {
  const shared = intersect(sourceSpecs[key], candidateSpecs[key]);
  if (shared.size === 0) return 0;
  reasons.push(`${Array.from(shared)[0]} match`);
  return weight;
}

function sharedKeywordScore(
  sourceSpecs: PostSpecs,
  candidateSpecs: PostSpecs,
  reasons: string[]
): number {
  const shared = intersect(sourceSpecs.keywords, candidateSpecs.keywords);
  const generic = new Set(['laptop', 'phone', 'tablet', 'computer']);
  const meaningful = Array.from(shared)
    .filter((word) => !generic.has(word))
    .slice(0, 3);

  if (meaningful.length > 0) reasons.push(`${meaningful[0]} match`);
  return Math.min(meaningful.length, 3);
}

function sameCategory(
  source: MatchablePost,
  candidate: MatchablePost,
  sourceSpecs: PostSpecs,
  candidateSpecs: PostSpecs
): boolean {
  const shared = intersect(sourceSpecs.keywords, candidateSpecs.keywords);
  if (Array.from(shared).some((keyword) => PRODUCT_TYPES.has(keyword))) return true;

  if (source.category != null && candidate.category != null) {
    return source.category.toLowerCase() === candidate.category.toLowerCase();
  }

  return false;
}

function sameLocation(
  sourceLocation: string | null,
  candidateLocation: string | null
): boolean {
  if (sourceLocation == null || candidateLocation == null) return false;
  const source = normalize(sourceLocation);
  const candidate = normalize(candidateLocation);
  return source.includes(candidate) || candidate.includes(source);
}

function priceScore(
  source: MatchablePost,
  candidate: MatchablePost,
  reasons: string[]
): number {
  const buyPost = isBuyPost(source) ? source : candidate;
  const sellPost = isSellPost(source) ? source : candidate;
  const budget = buyPost.price;
  const sellerPrice = sellPost.price;

  if (budget == null || sellerPrice == null) return 0;
  if (budget >= sellerPrice) {
    reasons.push('fits budget');
    return 3;
  }

  const gapRatio = (sellerPrice - budget) / sellerPrice;
  if (gapRatio <= 0.15) {
    reasons.push('close to budget');
    return 1.5;
  }

  return -100;
}

function scoreMatch(source: MatchablePost, candidate: MatchablePost): PostMatch {
  const sourceSpecs = extractSpecs(source);
  const candidateSpecs = extractSpecs(candidate);
  const reasons: string[] = [];
  let score = 0;

  if (sameCategory(source, candidate, sourceSpecs, candidateSpecs)) {
    score += 2;
    reasons.push('same category');
  } else if (source.category != null && candidate.category != null) {
    return { post: candidate, score: 0, reasons: [] };
  }

  score += weightedSpecScore('brand', sourceSpecs, candidateSpecs, 3, reasons);
  score += weightedSpecScore('model', sourceSpecs, candidateSpecs, 4, reasons);
  score += weightedSpecScore('cpu', sourceSpecs, candidateSpecs, 2, reasons);
  score += weightedSpecScore('ram', sourceSpecs, candidateSpecs, 2, reasons);
  score += weightedSpecScore('storage', sourceSpecs, candidateSpecs, 2, reasons);
  score += sharedKeywordScore(sourceSpecs, candidateSpecs, reasons);

  const totalPriceScore = priceScore(source, candidate, reasons);
  if (totalPriceScore <= -100) {
    return { post: candidate, score: 0, reasons: [] };
  }
  score += totalPriceScore;

  if (sameLocation(source.location, candidate.location)) {
    score += 1;
    reasons.push('nearby');
  }

  const daysSincePosted = Math.floor(
    (Date.now() - new Date(candidate.created_at).getTime()) / 86400000
  );
  if (daysSincePosted <= 7) score += 0.5;

  return { post: candidate, score, reasons };
}

export function findPostMatches(
  source: MatchablePost,
  allPosts: MatchablePost[],
  limit = 10
): PostMatch[] {
  return allPosts
    .filter(
      (candidate) =>
        candidate.id !== source.id &&
        candidate.user_id !== source.user_id &&
        candidate.status === 'active' &&
        ((isBuyPost(source) && isSellPost(candidate)) ||
          (isSellPost(source) && isBuyPost(candidate)))
    )
    .map((candidate) => scoreMatch(source, candidate))
    .filter((match) => match.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

export function findMatchesForUser(
  userPosts: MatchablePost[],
  allPosts: MatchablePost[],
  limit = 30
): PostMatch[] {
  const seenIds = new Set<string>();
  const results: PostMatch[] = [];

  for (const post of userPosts) {
    for (const match of findPostMatches(post, allPosts, limit)) {
      if (seenIds.add(match.post.id)) results.push(match);
    }
  }

  results.sort((left, right) => right.score - left.score);
  return results.slice(0, limit);
}
