import { resizeImageFileToDataUrl } from './metadataParser';

export interface OnlineArtistPhotoCandidate {
  id: string;
  source: 'Wikipedia' | 'TheAudioDB';
  name: string;
  subtitle: string;
  previewUrl: string;
  imageUrl: string;
  score: number;
}

const SKIP_ARTIST_NAMES = new Set([
  'unknown artist',
  'unknown',
  'various artists',
  'local audio',
  'local collection',
]);

export function normalizeArtistKey(name: string): string {
  return name.trim().toLowerCase();
}

export function isLookupEligibleArtist(name: string): boolean {
  const key = normalizeArtistKey(name);
  return key.length > 0 && !SKIP_ARTIST_NAMES.has(key);
}

function normalizeCompare(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\-_'’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsableRasterImage(url?: string): url is string {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (lower.endsWith('.svg') || lower.includes('.svg/')) return false;
  if (lower.includes('commons-logo') || lower.includes('wiki-logo') || lower.includes('question_book')) {
    return false;
  }
  return true;
}

function scoreArtistCandidate(
  title: string,
  description: string,
  extract: string,
  targetArtist: string,
  source: 'Wikipedia' | 'TheAudioDB'
): number {
  let score = source === 'Wikipedia' ? 10 : 8;
  const target = normalizeCompare(targetArtist);
  const cand = normalizeCompare(title);
  const desc = `${description} ${extract}`.toLowerCase();

  if (target) {
    if (cand === target) score += 50;
    else if (cand.startsWith(target) || target.startsWith(cand)) score += 32;
    else if (cand.includes(target) || target.includes(cand)) score += 22;
    else {
      const targetWords = target.split(' ').filter((w) => w.length > 1);
      const matched = targetWords.filter((w) => cand.includes(w)).length;
      if (targetWords.length > 0) {
        score += Math.round((matched / targetWords.length) * 20);
      }
    }
  }

  const musicPositive =
    /\b(singer|musician|composer|songwriter|playback singer|rapper|dj|disc jockey|record producer|music director|vocalist|band|duo|recording artist|musical)\b/;
  const nonArtistNegative =
    /\b(disambiguation|film|soundtrack|album|single by|song by|novel|television series|cricketer|politician|footballer)\b/;

  if (musicPositive.test(desc)) {
    score += 36;
  } else if (source === 'TheAudioDB') {
    score += 24;
  }

  if (nonArtistNegative.test(desc) && !musicPositive.test(desc)) {
    score -= 40;
  }

  return score;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

interface WikiPage {
  pageid: number;
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  original?: { source?: string; width?: number; height?: number };
}

interface WikiSearchResponse {
  query?: {
    pages?: Record<string, WikiPage>;
  };
}

async function queryWikipediaArtist(
  searchTerm: string,
  targetArtist: string
): Promise<OnlineArtistPhotoCandidate[]> {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*` +
    `&generator=search&gsrsearch=${encodeURIComponent(searchTerm)}&gsrlimit=6` +
    `&prop=pageimages|description|extracts&piprop=thumbnail|original&pithumbsize=500` +
    `&exintro=1&explaintext=1&exsentences=2&format=json`;

  const data = await fetchJsonWithTimeout<WikiSearchResponse>(url);
  const pages = data.query?.pages ? Object.values(data.query.pages) : [];

  const results: OnlineArtistPhotoCandidate[] = [];
  for (const page of pages) {
    const thumb = page.thumbnail?.source;
    const orig = page.original?.source;
    const chosenThumb = isUsableRasterImage(thumb) ? thumb : isUsableRasterImage(orig) ? orig : undefined;
    if (!chosenThumb || !page.title) continue;

    // Prefer thumbnail (~500px) so portrait download is fast & reliable; keep original as backup or hi-res
    const imageUrl = isUsableRasterImage(thumb) ? thumb : chosenThumb;
    const desc = (page.description || '').trim();
    const extract = (page.extract || '').trim();
    const score = scoreArtistCandidate(page.title, desc, extract, targetArtist, 'Wikipedia');

    results.push({
      id: `wiki-${page.pageid}`,
      source: 'Wikipedia',
      name: page.title,
      subtitle: desc || extract.slice(0, 90) || 'Wikipedia portrait',
      previewUrl: chosenThumb,
      imageUrl,
      score,
    });
  }
  return results;
}

interface AudioDbArtist {
  idArtist?: string;
  strArtist?: string;
  strGenre?: string;
  strStyle?: string;
  strCountry?: string;
  strArtistThumb?: string;
}

interface AudioDbSearchResponse {
  artists?: AudioDbArtist[] | null;
}

async function queryTheAudioDb(
  searchTerm: string,
  targetArtist: string
): Promise<OnlineArtistPhotoCandidate[]> {
  const url = `https://www.theaudiodb.com/api/v1/json/2/search.php?s=${encodeURIComponent(searchTerm)}`;
  const data = await fetchJsonWithTimeout<AudioDbSearchResponse>(url, 7500);
  const items = Array.isArray(data.artists) ? data.artists : [];

  const results: OnlineArtistPhotoCandidate[] = [];
  items.forEach((item, idx) => {
    const thumb = item.strArtistThumb;
    if (!item.strArtist || !isUsableRasterImage(thumb)) return;
    const subtitleParts = [item.strGenre, item.strCountry].filter(Boolean);
    const subtitle = subtitleParts.join(' · ') || 'TheAudioDB artist portrait';
    const score = scoreArtistCandidate(
      item.strArtist,
      subtitle,
      item.strStyle || '',
      targetArtist,
      'TheAudioDB'
    );
    results.push({
      id: `tadb-${item.idArtist ?? idx}`,
      source: 'TheAudioDB',
      name: item.strArtist,
      subtitle,
      previewUrl: thumb,
      imageUrl: thumb,
      score,
    });
  });

  return results;
}

export async function searchArtistPhotosOnline(
  query: string,
  artistHint?: string
): Promise<OnlineArtistPhotoCandidate[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet to fetch artist photos.');
  }

  const targetArtist = (artistHint || cleanQ).trim();
  const hasMusicHint = /\b(singer|musician|composer|band|dj|rapper)\b/i.test(cleanQ);

  const [wikiPlainRes, wikiSingerRes, tadbRes] = await Promise.allSettled([
    queryWikipediaArtist(cleanQ, targetArtist),
    hasMusicHint ? Promise.resolve([]) : queryWikipediaArtist(`${cleanQ} singer`, targetArtist),
    queryTheAudioDb(targetArtist, targetArtist),
  ]);

  const combined: OnlineArtistPhotoCandidate[] = [];
  if (wikiPlainRes.status === 'fulfilled') combined.push(...wikiPlainRes.value);
  if (wikiSingerRes.status === 'fulfilled') combined.push(...wikiSingerRes.value);
  if (tadbRes.status === 'fulfilled') combined.push(...tadbRes.value);

  if (
    combined.length === 0 &&
    wikiPlainRes.status === 'rejected' &&
    wikiSingerRes.status === 'rejected' &&
    tadbRes.status === 'rejected'
  ) {
    throw new Error('Unable to reach artist photo servers right now.');
  }

  combined.sort((a, b) => b.score - a.score);

  const seenUrls = new Set<string>();
  const deduped: OnlineArtistPhotoCandidate[] = [];
  for (const item of combined) {
    if (seenUrls.has(item.imageUrl)) continue;
    seenUrls.add(item.imageUrl);
    deduped.push(item);
    if (deduped.length >= 8) break;
  }
  return deduped;
}

export async function fetchArtistImageAsDataUrl(
  imageUrl: string,
  fallbackUrl?: string
): Promise<string | undefined> {
  const urls = [imageUrl, ...(fallbackUrl && fallbackUrl !== imageUrl ? [fallbackUrl] : [])];
  for (const url of urls) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/') && blob.size < 256) continue;
      return await resizeImageFileToDataUrl(blob, 500);
    } catch {
      // Try fallback URL
    } finally {
      window.clearTimeout(timer);
    }
  }
  return undefined;
}

export async function fetchBestArtistPhotoDataUrl(
  artistName: string
): Promise<{ dataUrl: string; source: 'Wikipedia' | 'TheAudioDB' } | null> {
  if (!isLookupEligibleArtist(artistName)) return null;
  const candidates = await searchArtistPhotosOnline(artistName, artistName);
  // Require a reasonable confidence score when auto-fetching in batch
  for (const cand of candidates.slice(0, 3)) {
    if (cand.score < 35) continue;
    const dataUrl = await fetchArtistImageAsDataUrl(cand.imageUrl, cand.previewUrl);
    if (dataUrl) {
      return { dataUrl, source: cand.source };
    }
  }
  return null;
}
