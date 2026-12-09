import { Track } from '../types/music';
import { cleanSearchToken } from './metadataLookup';
import { resizeImageFileToDataUrl } from './metadataParser';

export interface OnlineArtistPhotoCandidate {
  id: string;
  source: 'Wikipedia' | 'TheAudioDB';
  name: string;
  subtitle: string;
  previewUrl: string;
  imageUrl: string;
  score: number;
  verifiedBySong?: boolean;
  matchedTrackTitle?: string;
}

export type ArtistTrackHint = Pick<Track, 'title' | 'album' | 'artist' | 'albumArtist' | 'genre'>;

const SKIP_ARTIST_NAMES = new Set([
  'unknown artist',
  'unknown',
  'various artists',
  'local audio',
  'local collection',
]);

const GENERIC_ALBUM_NAMES = new Set([
  'local collection',
  'local audio',
  'single',
  'unknown',
  'unknown album',
  'music',
  'downloads',
  'whatsapp audio',
  'songs',
]);

const GENERIC_SONG_NAMES = new Set([
  'unknown',
  'untitled',
  'track',
  'audio',
  'song',
  'recording',
]);

export function normalizeArtistKey(name: string): string {
  return name.trim().toLowerCase();
}

export function isLookupEligibleArtist(name: string): boolean {
  const key = normalizeArtistKey(name);
  return key.length > 0 && !SKIP_ARTIST_NAMES.has(key);
}

function cleanArtistQueryName(raw: string): string {
  return raw
    .replace(/[_]+/g, ' ')
    .replace(/([A-Za-z])\.([A-Za-z])/g, '$1 $2')
    .replace(/\.+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanSongHintTitle(raw: string): string {
  const base = cleanSearchToken(raw);
  return base
    .replace(/\((?:from|feat\.?|ft\.?|featuring)[^)]*\)/gi, ' ')
    .replace(/\[(?:from|feat\.?|ft\.?|featuring)[^\]]*\]/gi, ' ')
    .replace(/\b(?:feat\.?|ft\.?|featuring)\b.*$/i, ' ')
    .replace(/\s+-\s+from\s+.*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompare(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\-_'’(),&/+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripWikipediaParenthetical(title: string): { base: string; paren: string } {
  const match = title.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!match) return { base: title.trim(), paren: '' };
  return { base: match[1].trim(), paren: match[2].trim().toLowerCase() };
}

function tokenizeWords(raw: string): string[] {
  return normalizeCompare(raw)
    .split(' ')
    .filter((w) => w.length > 0);
}

function tokenOverlapRatio(a: string, b: string): number {
  const wordsA = tokenizeWords(a).filter((w) => w.length >= 2);
  const wordsB = tokenizeWords(b).filter((w) => w.length >= 2);
  if (wordsA.length === 0 || wordsB.length === 0) return 0;
  const setB = new Set(wordsB);
  const matches = wordsA.filter((w) => setB.has(w)).length;
  return matches / Math.max(wordsA.length, wordsB.length);
}

function titlesMatch(a: string, b: string): boolean {
  const na = normalizeCompare(a);
  const nb = normalizeCompare(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  return tokenOverlapRatio(na, nb) >= 0.65;
}

type NameMatchKind =
  | 'exact'
  | 'initialEquivalent'
  | 'canonicalExpanded'
  | 'partialSingleWord'
  | 'mismatch';

function classifyNameMatch(
  candidateTitle: string,
  targetArtist: string,
  canonicalNames: string[]
): { kind: NameMatchKind; paren: string } {
  const { base: candBase, paren } = stripWikipediaParenthetical(candidateTitle);
  const candNorm = normalizeCompare(candBase);
  const targetNorm = normalizeCompare(targetArtist);
  const cleanTargetNorm = normalizeCompare(cleanArtistQueryName(targetArtist));
  const canonicalNorms = canonicalNames.map((n) => normalizeCompare(n)).filter(Boolean);

  if (!candNorm) return { kind: 'mismatch', paren };

  // 1. Exact match with user's artist name or song-verified canonical artist name
  if (candNorm === targetNorm || candNorm === cleanTargetNorm) {
    return { kind: 'exact', paren };
  }
  if (canonicalNorms.some((cn) => cn === candNorm)) {
    return { kind: 'canonicalExpanded', paren };
  }

  // 2. Compare tokens against each accepted reference name (target + canonical names)
  const references = [cleanTargetNorm, targetNorm, ...canonicalNorms].filter(Boolean);
  const candWords = tokenizeWords(candBase);
  const candLong = candWords.filter((w) => w.length >= 2);

  for (const ref of references) {
    const refWords = tokenizeWords(ref);
    const refLong = refWords.filter((w) => w.length >= 2);
    if (refLong.length === 0 || candLong.length === 0) continue;

    // Exact multi-char token match (handles middle initial differences like "Bappa B Lahiri" vs "Bappa Lahiri" or "A.R. Rahman" vs "A R Rahman")
    if (
      refLong.length === candLong.length &&
      refLong.every((w, i) => w === candLong[i])
    ) {
      return { kind: 'initialEquivalent', paren };
    }

    // All significant target tokens appear in candidate in exact same count (handles swapped spacing of initials)
    if (
      refLong.length >= 2 &&
      candLong.length === refLong.length &&
      refLong.every((w) => candLong.includes(w))
    ) {
      return { kind: 'initialEquivalent', paren };
    }
  }

  // 3. Single-word target (e.g. "Abhijeet") matching a longer Wikipedia name (e.g. "Abhijeet Bhattacharya")
  const targetLong = tokenizeWords(cleanTargetNorm).filter((w) => w.length >= 2);
  if (targetLong.length === 1 && candLong.length >= 2) {
    const single = targetLong[0];
    if (candLong[0] === single || candLong.includes(single)) {
      return { kind: 'partialSingleWord', paren };
    }
  }

  // 4. Multi-word target where candidate contains all multi-char tokens (e.g. stage suffix)
  if (targetLong.length >= 2 && targetLong.every((w) => candLong.includes(w))) {
    // Reject if candidate has a completely unrelated extra surname/word when target already had >=2 words
    if (candLong.length <= targetLong.length + 1) {
      return { kind: 'initialEquivalent', paren };
    }
  }

  return { kind: 'mismatch', paren };
}

function isNonArtistEntity(title: string, description: string, extract: string): boolean {
  const { paren } = stripWikipediaParenthetical(title);
  const desc = description.toLowerCase();
  const intro = extract.slice(0, 260).toLowerCase();
  const combinedHeader = `${paren} ${desc}`;

  const musicRole =
    /\b(singer|musician|composer|songwriter|playback singer|rapper|dj|disc jockey|record producer|music director|vocalist|band|duo|recording artist|musical artist|lyricist|pop star|hip hop artist|pianist|guitarist|violinist|drummer|qawwali|ghazal)\b/;

  const nonPersonEntity =
    /\b(disambiguation|film|movie|soundtrack|album|single by|song by|ep by|extended play|television|tv series|web series|novel|book|magazine|newspaper|video game|board game|software|company|organization|organisation|village|town|city|district|river|mountain|building|temple|award|festival)\b/;

  const nonMusicOccupation =
    /\b(cricketer|footballer|soccer|tennis|athlete|politician|member of parliament|mla|chief minister|minister|actor|actress|film director|screenwriter|author|poet|journalist|scientist|mathematician|physician|doctor|lawyer|judge|businessman|entrepreneur|youtuber|model|painter|sculptor|military|general|king|queen|emperor)\b/;

  // If the Wikipedia parenthetical itself says "(film)", "(2012 film)", "(soundtrack)", "(song)", "(actor)", etc.
  if (paren && nonPersonEntity.test(paren) && !musicRole.test(paren)) {
    return true;
  }
  if (paren && nonMusicOccupation.test(paren) && !musicRole.test(paren)) {
    return true;
  }

  // If the Wikipedia short description says it's a film/album/song/disambiguation/non-music person WITHOUT music role
  if (nonPersonEntity.test(combinedHeader) && !musicRole.test(desc)) {
    return true;
  }
  if (nonMusicOccupation.test(desc) && !musicRole.test(desc)) {
    return true;
  }

  // Fallback check on first sentences when description is empty
  if (!desc && (nonPersonEntity.test(intro) || nonMusicOccupation.test(intro)) && !musicRole.test(intro)) {
    return true;
  }

  return false;
}

function hasMusicRoleIdentity(description: string, extract: string): boolean {
  const text = `${description} ${extract}`.toLowerCase();
  return /\b(singer|musician|composer|songwriter|playback singer|rapper|dj|disc jockey|record producer|music director|vocalist|band|duo|recording artist|musical|lyricist|discography|debut album|studio album|soundtrack)\b/.test(
    text
  );
}

function isUsableRasterImage(
  url?: string,
  width?: number,
  height?: number
): url is string {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (
    lower.endsWith('.svg') ||
    lower.includes('.svg/') ||
    lower.endsWith('.ogv') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.pdf')
  ) {
    return false;
  }
  const blockedFragments = [
    'commons-logo',
    'wiki-logo',
    'question_book',
    'ambox',
    'flag_of_',
    'map_of_',
    'locator_map',
    'signature',
    'autograph',
    'crystal_clear',
    'nuvola',
    'disambig',
    'sound_icon',
    'musical_notes',
    'no_image',
    'placeholder',
  ];
  if (blockedFragments.some((frag) => lower.includes(frag))) {
    return false;
  }
  if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
    if (width < 80 || height < 80) return false;
    if (width / height > 2.8) return false; // Likely a wide logo/banner rather than a portrait
  }
  return true;
}

function extractTrackHints(tracks?: ArtistTrackHint[]): {
  songHints: string[];
  albumHints: string[];
} {
  if (!tracks || tracks.length === 0) {
    return { songHints: [], albumHints: [] };
  }

  const songSeen = new Set<string>();
  const songHints: string[] = [];
  for (const t of tracks) {
    const cleaned = cleanSongHintTitle(t.title || '');
    const norm = normalizeCompare(cleaned);
    if (!norm || norm.length < 3 || GENERIC_SONG_NAMES.has(norm)) continue;
    if (/^track\s*\d+$/i.test(norm) || /^\d+$/.test(norm)) continue;
    if (songSeen.has(norm)) continue;
    songSeen.add(norm);
    songHints.push(cleaned);
    if (songHints.length >= 4) break;
  }

  const albumSeen = new Set<string>();
  const albumHints: string[] = [];
  for (const t of tracks) {
    const cleaned = cleanSearchToken(t.album || '');
    const norm = normalizeCompare(cleaned);
    if (!norm || norm.length < 3 || GENERIC_ALBUM_NAMES.has(norm)) continue;
    if (albumSeen.has(norm)) continue;
    albumSeen.add(norm);
    albumHints.push(cleaned);
    if (albumHints.length >= 3) break;
  }

  return { songHints, albumHints };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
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

function splitArtistCredits(raw: string): string[] {
  return raw
    .split(/\s*(?:,|&|\/|;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b|\bwith\b|\bx\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function isArtistCreditRelevant(creditSegment: string, targetArtist: string): boolean {
  const segNorm = normalizeCompare(creditSegment);
  const targetCleanNorm = normalizeCompare(cleanArtistQueryName(targetArtist));
  if (!segNorm || !targetCleanNorm) return false;
  if (segNorm === targetCleanNorm) return true;

  const segWords = tokenizeWords(segNorm).filter((w) => w.length >= 2);
  const targetWords = tokenizeWords(targetCleanNorm).filter((w) => w.length >= 2);
  if (targetWords.length === 0 || segWords.length === 0) return false;

  if (targetWords.length === 1) {
    return segWords[0] === targetWords[0] || segWords.includes(targetWords[0]);
  }
  return targetWords.every((w) => segWords.includes(w));
}

interface ITunesSongItem {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
}

interface ITunesSearchResponse {
  results?: ITunesSongItem[];
}

interface MusicBrainzRecordingResponse {
  recordings?: Array<{
    id?: string;
    title?: string;
    'artist-credit'?: Array<{
      name?: string;
      artist?: {
        id?: string;
        name?: string;
        disambiguation?: string;
      };
    }>;
  }>;
}

interface MusicBrainzArtistRelsResponse {
  id?: string;
  name?: string;
  relations?: Array<{
    type?: string;
    url?: { resource?: string };
  }>;
}

interface WikidataEntitiesResponse {
  entities?: Record<
    string,
    {
      sitelinks?: {
        enwiki?: { title?: string };
      };
    }
  >;
}

interface SongIdentityResolution {
  canonicalNames: string[];
  verifiedWikipediaTitles: string[];
  matchedTrackByCanonical: Map<string, string>;
}

async function resolveArtistIdentityFromSongs(
  targetArtist: string,
  songHints: string[]
): Promise<SongIdentityResolution> {
  const canonicalSet = new Set<string>();
  const matchedTrackByCanonical = new Map<string, string>();
  const mbids = new Set<string>();
  const verifiedTitleSet = new Set<string>();

  if (songHints.length === 0) {
    return {
      canonicalNames: [],
      verifiedWikipediaTitles: [],
      matchedTrackByCanonical,
    };
  }

  const cleanArtist = cleanArtistQueryName(targetArtist);
  const probeSongs = songHints.slice(0, 2);

  const itunesPromises = probeSongs.map(async (song) => {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      `${song} ${cleanArtist}`
    )}&media=music&entity=song&limit=6`;
    const data = await fetchJsonWithTimeout<ITunesSearchResponse>(url, 6500);
    const items = Array.isArray(data.results) ? data.results : [];
    for (const item of items) {
      if (!item.trackName || !item.artistName) continue;
      if (!titlesMatch(item.trackName, song)) continue;
      const segments = splitArtistCredits(item.artistName);
      for (const seg of segments) {
        if (isArtistCreditRelevant(seg, targetArtist)) {
          canonicalSet.add(seg);
          const norm = normalizeCompare(seg);
          if (!matchedTrackByCanonical.has(norm)) {
            matchedTrackByCanonical.set(norm, song);
          }
        }
      }
    }
  });

  // Query MusicBrainz for the strongest song to retrieve verified artist MBID -> Wikidata/Wikipedia link
  const primarySong = probeSongs[0];
  const mbPromise = (async () => {
    const mbQuery = `recording:"${primarySong}" AND artist:"${cleanArtist}"`;
    const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(
      mbQuery
    )}&fmt=json&limit=5`;
    const data = await fetchJsonWithTimeout<MusicBrainzRecordingResponse>(url, 6500);
    const recs = Array.isArray(data.recordings) ? data.recordings : [];
    for (const rec of recs) {
      if (!rec.title || !titlesMatch(rec.title, primarySong)) continue;
      for (const credit of rec['artist-credit'] || []) {
        const creditName = credit.artist?.name || credit.name || '';
        if (!creditName || !isArtistCreditRelevant(creditName, targetArtist)) continue;
        canonicalSet.add(creditName);
        const norm = normalizeCompare(creditName);
        if (!matchedTrackByCanonical.has(norm)) {
          matchedTrackByCanonical.set(norm, primarySong);
        }
        if (credit.artist?.id && mbids.size < 2) {
          mbids.add(credit.artist.id);
        }
      }
    }
  })();

  await Promise.allSettled([...itunesPromises, mbPromise]);

  // Follow MusicBrainz artist relations to exact Wikipedia/Wikidata page
  if (mbids.size > 0) {
    const wikidataIds: string[] = [];
    await Promise.allSettled(
      Array.from(mbids).map(async (mbid) => {
        const artistUrl = `https://musicbrainz.org/ws/2/artist/${encodeURIComponent(
          mbid
        )}?inc=url-rels&fmt=json`;
        const data = await fetchJsonWithTimeout<MusicBrainzArtistRelsResponse>(artistUrl, 6000);
        for (const rel of data.relations || []) {
          const resource = rel.url?.resource || '';
          if (rel.type === 'wikipedia' && resource.includes('en.wikipedia.org/wiki/')) {
            const rawTitle = resource.split('en.wikipedia.org/wiki/')[1]?.split('#')[0];
            if (rawTitle) {
              verifiedTitleSet.add(decodeURIComponent(rawTitle).replace(/_/g, ' '));
            }
          } else if (rel.type === 'wikidata' && resource.includes('/wiki/Q')) {
            const qid = resource.split('/wiki/')[1]?.split(/[?#]/)[0];
            if (qid && /^Q\d+$/i.test(qid)) {
              wikidataIds.push(qid);
            }
          }
        }
      })
    );

    if (verifiedTitleSet.size === 0 && wikidataIds.length > 0) {
      try {
        const wdUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
          wikidataIds.slice(0, 3).join('|')
        )}&props=sitelinks&sitefilter=enwiki&format=json&origin=*`;
        const wdData = await fetchJsonWithTimeout<WikidataEntitiesResponse>(wdUrl, 6000);
        for (const entity of Object.values(wdData.entities || {})) {
          const enTitle = entity.sitelinks?.enwiki?.title;
          if (enTitle) {
            verifiedTitleSet.add(enTitle);
          }
        }
      } catch {
        // Ignore Wikidata sitelink lookup failure
      }
    }
  }

  return {
    canonicalNames: Array.from(canonicalSet),
    verifiedWikipediaTitles: Array.from(verifiedTitleSet),
    matchedTrackByCanonical,
  };
}

interface WikiPage {
  pageid: number;
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  original?: { source?: string; width?: number; height?: number };
}

interface WikiPagesResponse {
  query?: {
    pages?: Record<string, WikiPage>;
  };
}

interface WikiListSearchResponse {
  query?: {
    search?: Array<{ pageid: number; title?: string; snippet?: string }>;
  };
}

async function fetchWikipediaPagesByIds(pageIds: number[]): Promise<WikiPage[]> {
  if (pageIds.length === 0) return [];
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*` +
    `&pageids=${pageIds.slice(0, 8).join('|')}` +
    `&prop=pageimages|description|extracts&piprop=thumbnail|original&pithumbsize=500` +
    `&exintro=1&explaintext=1&exsentences=8&format=json`;
  const data = await fetchJsonWithTimeout<WikiPagesResponse>(url, 8000);
  return data.query?.pages ? Object.values(data.query.pages) : [];
}

async function fetchWikipediaPagesByTitles(titles: string[]): Promise<WikiPage[]> {
  if (titles.length === 0) return [];
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*` +
    `&titles=${encodeURIComponent(titles.slice(0, 5).join('|'))}&redirects=1` +
    `&prop=pageimages|description|extracts&piprop=thumbnail|original&pithumbsize=500` +
    `&exintro=1&explaintext=1&exsentences=8&format=json`;
  const data = await fetchJsonWithTimeout<WikiPagesResponse>(url, 8000);
  return data.query?.pages ? Object.values(data.query.pages) : [];
}

async function queryWikipediaGeneratorSearch(searchTerm: string): Promise<WikiPage[]> {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*` +
    `&generator=search&gsrsearch=${encodeURIComponent(searchTerm)}&gsrlimit=6` +
    `&prop=pageimages|description|extracts&piprop=thumbnail|original&pithumbsize=500` +
    `&exintro=1&explaintext=1&exsentences=8&format=json`;
  const data = await fetchJsonWithTimeout<WikiPagesResponse>(url, 8000);
  return data.query?.pages ? Object.values(data.query.pages) : [];
}

async function queryWikipediaSongCrossRef(
  artistTerms: string[],
  songHints: string[],
  albumHints: string[]
): Promise<{ pages: WikiPage[]; matchedHintsByPageId: Map<number, string> }> {
  const matchedHintsByPageId = new Map<number, string>();
  const hints = [...songHints.slice(0, 3), ...albumHints.slice(0, 1)];
  if (hints.length === 0 || artistTerms.length === 0) {
    return { pages: [], matchedHintsByPageId };
  }

  const artistExpr =
    artistTerms.length > 1
      ? `(${artistTerms.slice(0, 2).map((a) => `"${a}"`).join(' OR ')})`
      : `"${artistTerms[0]}"`;
  const hintsExpr = `(${hints.map((h) => `"${h}"`).join(' OR ')})`;
  const srsearch = `${artistExpr} ${hintsExpr}`;

  const url =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*` +
    `&list=search&srsearch=${encodeURIComponent(srsearch)}&srlimit=6&format=json`;
  const data = await fetchJsonWithTimeout<WikiListSearchResponse>(url, 8000);
  const hits = data.query?.search || [];
  if (hits.length === 0) {
    return { pages: [], matchedHintsByPageId };
  }

  const pageIds: number[] = [];
  for (const hit of hits) {
    if (!hit.pageid) continue;
    pageIds.push(hit.pageid);
    const plainSnippet = normalizeCompare((hit.snippet || '').replace(/<[^>]+>/g, ' '));
    const matched = songHints.find((s) => plainSnippet.includes(normalizeCompare(s)));
    if (matched) {
      matchedHintsByPageId.set(hit.pageid, matched);
    } else if (songHints[0]) {
      matchedHintsByPageId.set(hit.pageid, songHints[0]);
    }
  }

  const pages = await fetchWikipediaPagesByIds(pageIds);
  return { pages, matchedHintsByPageId };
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
  searchTerms: string[],
  targetArtist: string,
  canonicalNames: string[]
): Promise<OnlineArtistPhotoCandidate[]> {
  const uniqueTerms = Array.from(new Set(searchTerms.map((s) => s.trim()).filter(Boolean))).slice(0, 2);
  if (uniqueTerms.length === 0) return [];

  const responses = await Promise.allSettled(
    uniqueTerms.map((term) =>
      fetchJsonWithTimeout<AudioDbSearchResponse>(
        `https://www.theaudiodb.com/api/v1/json/2/search.php?s=${encodeURIComponent(term)}`,
        7000
      )
    )
  );

  const results: OnlineArtistPhotoCandidate[] = [];
  const seenIds = new Set<string>();

  for (const res of responses) {
    if (res.status !== 'fulfilled') continue;
    const items = Array.isArray(res.value.artists) ? res.value.artists : [];
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const thumb = item.strArtistThumb;
      if (!item.strArtist || !isUsableRasterImage(thumb)) continue;
      const id = `tadb-${item.idArtist ?? `${idx}-${item.strArtist}`}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const { kind } = classifyNameMatch(item.strArtist, targetArtist, canonicalNames);
      if (kind === 'mismatch') continue;

      const isCanonicalMatch = canonicalNames.some(
        (cn) => normalizeCompare(cn) === normalizeCompare(item.strArtist || '')
      );
      const isAmbiguousSingleWord =
        tokenizeWords(cleanArtistQueryName(targetArtist)).filter((w) => w.length >= 2).length === 1;

      // Require canonical confirmation for ambiguous single-word partial matches on TheAudioDB
      if (kind === 'partialSingleWord' && !isCanonicalMatch) continue;

      let score = 45;
      if (kind === 'exact' || kind === 'canonicalExpanded') score += 28;
      else if (kind === 'initialEquivalent') score += 22;

      if (isCanonicalMatch) {
        score += 18;
      } else if (isAmbiguousSingleWord && canonicalNames.length > 0 && !isCanonicalMatch) {
        score -= 25;
      }

      const subtitleParts = [item.strGenre, item.strCountry].filter(Boolean);
      const subtitle = subtitleParts.join(' · ') || 'TheAudioDB artist portrait';

      results.push({
        id,
        source: 'TheAudioDB',
        name: item.strArtist,
        subtitle,
        previewUrl: thumb,
        imageUrl: thumb,
        score,
        verifiedBySong: isCanonicalMatch,
      });
    }
  }

  return results;
}

function buildWikipediaCandidate(
  page: WikiPage,
  targetArtist: string,
  songHints: string[],
  albumHints: string[],
  identity: SongIdentityResolution,
  options: { mbVerified?: boolean; songSearchMatchedTitle?: string }
): OnlineArtistPhotoCandidate | null {
  if (!page.title || page.pageid < 0) return null;

  const thumb = page.thumbnail?.source;
  const orig = page.original?.source;
  const thumbUsable = isUsableRasterImage(thumb, page.thumbnail?.width, page.thumbnail?.height);
  const origUsable = isUsableRasterImage(orig, page.original?.width, page.original?.height);

  const previewUrl = thumbUsable ? thumb : origUsable ? orig : undefined;
  const imageUrl = thumbUsable ? thumb : origUsable ? orig : undefined;
  if (!previewUrl || !imageUrl) return null;

  const desc = (page.description || '').trim();
  const extract = (page.extract || '').trim();
  if (isNonArtistEntity(page.title, desc, extract)) return null;

  const { kind } = classifyNameMatch(page.title, targetArtist, identity.canonicalNames);
  const extractNorm = normalizeCompare(extract);

  const matchedSongInExtract = songHints.find((song) => {
    const sNorm = normalizeCompare(song);
    return sNorm.length >= 4 && extractNorm.includes(sNorm);
  });
  const matchedAlbumInExtract = albumHints.find((album) => {
    const aNorm = normalizeCompare(album);
    return aNorm.length >= 4 && extractNorm.includes(aNorm);
  });

  const matchedTrackTitle =
    options.songSearchMatchedTitle ||
    matchedSongInExtract ||
    identity.matchedTrackByCanonical.get(normalizeCompare(stripWikipediaParenthetical(page.title).base)) ||
    matchedAlbumInExtract;

  const verifiedBySong = Boolean(
    options.mbVerified ||
      options.songSearchMatchedTitle ||
      matchedSongInExtract ||
      matchedAlbumInExtract ||
      kind === 'canonicalExpanded'
  );

  // Reject clear mismatches unless verified directly via MusicBrainz/Wikidata relation for that track
  if (kind === 'mismatch' && !options.mbVerified) {
    return null;
  }

  const musicIdentity = hasMusicRoleIdentity(desc, extract) || verifiedBySong;
  if (!musicIdentity && kind !== 'exact') {
    return null;
  }

  let score = 15;

  if (kind === 'exact') score += 40;
  else if (kind === 'canonicalExpanded') score += 45;
  else if (kind === 'initialEquivalent') score += 34;
  else if (kind === 'partialSingleWord') score += 16;

  if (musicIdentity) score += 26;
  if (options.mbVerified) score += 45;
  if (options.songSearchMatchedTitle) score += 34;
  if (matchedSongInExtract) score += 26;
  if (matchedAlbumInExtract) score += 14;

  // Penalize unverified single-word partial expansion (e.g. "Abhijeet" -> "Abhijeet Sawant" when songs were not matched)
  if (kind === 'partialSingleWord' && !verifiedBySong) {
    score -= 35;
  }

  // Penalize when canonical name from songs contradicts candidate (e.g. canonical is "Abhijeet Bhattacharya" vs "Abhijeet Sawant")
  if (
    identity.canonicalNames.length > 0 &&
    kind !== 'canonicalExpanded' &&
    kind !== 'exact' &&
    !options.mbVerified
  ) {
    const pageBaseNorm = normalizeCompare(stripWikipediaParenthetical(page.title).base);
    const matchesAnyCanonical = identity.canonicalNames.some(
      (cn) => normalizeCompare(cn) === pageBaseNorm
    );
    if (!matchesAnyCanonical) {
      score -= 30;
    }
  }

  const subtitle = verifiedBySong && matchedTrackTitle
    ? `${desc || 'Artist'} · Verified via "${matchedTrackTitle}"`
    : desc || extract.slice(0, 90) || 'Wikipedia portrait';

  return {
    id: `wiki-${page.pageid}`,
    source: 'Wikipedia',
    name: page.title,
    subtitle,
    previewUrl,
    imageUrl,
    score,
    verifiedBySong,
    matchedTrackTitle,
  };
}

export async function searchArtistPhotosOnline(
  query: string,
  artistHint?: string,
  tracks?: ArtistTrackHint[]
): Promise<OnlineArtistPhotoCandidate[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet to fetch artist photos.');
  }

  const targetArtist = (artistHint || cleanQ).trim();
  const cleanDisplay = cleanArtistQueryName(cleanQ);
  const cleanTarget = cleanArtistQueryName(targetArtist);
  const { songHints, albumHints } = extractTrackHints(tracks);

  // Step 1: Cross-reference artist with their songs on iTunes & MusicBrainz to resolve canonical name & Wikipedia link
  const identity = await resolveArtistIdentityFromSongs(targetArtist, songHints);

  const primarySearchName = identity.canonicalNames[0] || cleanDisplay || cleanQ;
  const artistTermsForSongSearch = Array.from(
    new Set([cleanTarget, ...identity.canonicalNames].filter(Boolean))
  );
  const hasMusicHint = /\b(singer|musician|composer|band|dj|rapper|playback)\b/i.test(cleanQ);

  // Step 2: Query Wikipedia (MusicBrainz-verified titles + Song-cross-referenced search + Name/Singer search) & TheAudioDB
  const [
    mbWikiRes,
    songCrossRefRes,
    wikiPrimaryRes,
    wikiSingerRes,
    wikiUserQueryRes,
    tadbRes,
  ] = await Promise.allSettled([
    fetchWikipediaPagesByTitles(identity.verifiedWikipediaTitles),
    queryWikipediaSongCrossRef(artistTermsForSongSearch, songHints, albumHints),
    queryWikipediaGeneratorSearch(primarySearchName),
    hasMusicHint
      ? Promise.resolve([] as WikiPage[])
      : queryWikipediaGeneratorSearch(`${primarySearchName} singer`),
    cleanDisplay !== primarySearchName
      ? queryWikipediaGeneratorSearch(cleanDisplay)
      : Promise.resolve([] as WikiPage[]),
    queryTheAudioDb([primarySearchName, cleanDisplay], targetArtist, identity.canonicalNames),
  ]);

  const mbVerifiedPageIds = new Set<number>();
  const pageFlags = new Map<
    number,
    { page: WikiPage; mbVerified: boolean; songSearchMatchedTitle?: string }
  >();

  const registerPages = (
    pages: WikiPage[],
    opts: { mbVerified?: boolean; matchedHints?: Map<number, string> }
  ) => {
    for (const page of pages) {
      if (!page.pageid || page.pageid < 0) continue;
      if (opts.mbVerified) mbVerifiedPageIds.add(page.pageid);
      const existing = pageFlags.get(page.pageid);
      const songTitle = opts.matchedHints?.get(page.pageid);
      if (!existing) {
        pageFlags.set(page.pageid, {
          page,
          mbVerified: Boolean(opts.mbVerified),
          songSearchMatchedTitle: songTitle,
        });
      } else {
        if (opts.mbVerified) existing.mbVerified = true;
        if (songTitle && !existing.songSearchMatchedTitle) {
          existing.songSearchMatchedTitle = songTitle;
        }
      }
    }
  };

  if (mbWikiRes.status === 'fulfilled') {
    registerPages(mbWikiRes.value, { mbVerified: true });
  }
  if (songCrossRefRes.status === 'fulfilled') {
    registerPages(songCrossRefRes.value.pages, {
      matchedHints: songCrossRefRes.value.matchedHintsByPageId,
    });
  }
  if (wikiPrimaryRes.status === 'fulfilled') {
    registerPages(wikiPrimaryRes.value, {});
  }
  if (wikiSingerRes.status === 'fulfilled') {
    registerPages(wikiSingerRes.value, {});
  }
  if (wikiUserQueryRes.status === 'fulfilled') {
    registerPages(wikiUserQueryRes.value, {});
  }

  const combined: OnlineArtistPhotoCandidate[] = [];

  for (const entry of pageFlags.values()) {
    const cand = buildWikipediaCandidate(
      entry.page,
      targetArtist,
      songHints,
      albumHints,
      identity,
      {
        mbVerified: entry.mbVerified || mbVerifiedPageIds.has(entry.page.pageid),
        songSearchMatchedTitle: entry.songSearchMatchedTitle,
      }
    );
    if (cand) combined.push(cand);
  }

  if (tadbRes.status === 'fulfilled') {
    combined.push(...tadbRes.value);
  }

  if (
    combined.length === 0 &&
    wikiPrimaryRes.status === 'rejected' &&
    wikiSingerRes.status === 'rejected' &&
    songCrossRefRes.status === 'rejected' &&
    tadbRes.status === 'rejected'
  ) {
    throw new Error('Unable to reach artist photo servers right now.');
  }

  combined.sort((a, b) => {
    const verDiff = Number(Boolean(b.verifiedBySong)) - Number(Boolean(a.verifiedBySong));
    if (b.score !== a.score) return b.score - a.score;
    return verDiff;
  });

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
  artistName: string,
  tracks?: ArtistTrackHint[]
): Promise<{ dataUrl: string; source: 'Wikipedia' | 'TheAudioDB' } | null> {
  if (!isLookupEligibleArtist(artistName)) return null;

  const candidates = await searchArtistPhotosOnline(artistName, artistName, tracks);
  const { songHints } = extractTrackHints(tracks);

  // Strict threshold so ambiguous/wrong artist matches fall back to album cover art instead of saving a wrong pic
  for (const cand of candidates.slice(0, 3)) {
    if (cand.score < 60) continue;
    // If songs exist for this artist and the artist name is a single word (e.g. "Abhijeet", "Shaan"),
    // require song-based verification unless it's a very high-confidence music match.
    const wordCount = tokenizeWords(cleanArtistQueryName(artistName)).filter((w) => w.length >= 2).length;
    if (wordCount === 1 && songHints.length > 0 && !cand.verifiedBySong && cand.score < 78) {
      continue;
    }

    const dataUrl = await fetchArtistImageAsDataUrl(cand.imageUrl, cand.previewUrl);
    if (dataUrl) {
      return { dataUrl, source: cand.source };
    }
  }
  return null;
}
