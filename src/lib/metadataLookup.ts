import { Track, TrackMetadataUpdate } from '../types/music';
import { resizeImageFileToDataUrl } from './metadataParser';

export interface OnlineMetadataCandidate {
  id: string;
  source: 'iTunes' | 'MusicBrainz';
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  year: string;
  trackNumber: number;
  previewArtUrl?: string;
  artworkUrl?: string;
  score: number;
}

const PLACEHOLDER_VALUES = new Set([
  'unknown artist',
  'unknown',
  'local collection',
  'local audio',
  'various artists',
]);

export function cleanSearchToken(raw: string): string {
  return raw
    .replace(/\.(mp3|flac|wav|m4a|aac|ogg|opus|webm)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/^\d{1,3}\s*[-._]\s*/, '')
    .replace(
      /[[(]\s*(?:official\s*(?:music\s*)?(?:video|audio)|lyric(?:s|\s*video)?|remaster(?:ed)?(?:\s*\d{4})?|hq|hd|\d{2,4}\s*kbps|flac|lossless)\s*[\])]/gi,
      ' '
    )
    .replace(/\b(?:320kbps|256kbps|192kbps|128kbps|remastered|remaster)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildDefaultSearchQuery(track: Pick<Track, 'title' | 'artist' | 'fileName'>): string {
  const cleanedTitle = cleanSearchToken(track.title || track.fileName);
  const cleanedArtist = cleanSearchToken(track.artist || '');
  const useArtist =
    cleanedArtist.length > 0 && !PLACEHOLDER_VALUES.has(cleanedArtist.toLowerCase());

  if (useArtist && !cleanedTitle.toLowerCase().includes(cleanedArtist.toLowerCase())) {
    return `${cleanedTitle} ${cleanedArtist}`.trim();
  }
  return cleanedTitle || cleanSearchToken(track.fileName);
}

function scoreCandidate(
  candidate: Omit<OnlineMetadataCandidate, 'score'>,
  hints?: { title?: string; artist?: string; album?: string }
): number {
  let score = 0;
  const targetTitle = cleanSearchToken(hints?.title || '').toLowerCase();
  const targetArtist = cleanSearchToken(hints?.artist || '').toLowerCase();
  const targetAlbum = cleanSearchToken(hints?.album || '').toLowerCase();

  const candTitle = candidate.title.toLowerCase();
  const candArtist = candidate.artist.toLowerCase();
  const candAlbum = candidate.album.toLowerCase();

  if (targetTitle) {
    if (candTitle === targetTitle) score += 45;
    else if (candTitle.includes(targetTitle) || targetTitle.includes(candTitle)) score += 26;
    else {
      const words = targetTitle.split(/\s+/).filter((w) => w.length > 2);
      const matched = words.filter((w) => candTitle.includes(w)).length;
      if (words.length > 0) score += Math.round((matched / words.length) * 20);
    }
  }

  if (targetArtist && !PLACEHOLDER_VALUES.has(targetArtist)) {
    if (candArtist === targetArtist) score += 30;
    else if (candArtist.includes(targetArtist) || targetArtist.includes(candArtist)) score += 18;
  }

  if (targetAlbum && !PLACEHOLDER_VALUES.has(targetAlbum)) {
    if (candAlbum === targetAlbum) score += 12;
    else if (candAlbum.includes(targetAlbum) || targetAlbum.includes(candAlbum)) score += 6;
  }

  if (candidate.artworkUrl) score += 20;
  if (candidate.year) score += 4;
  if (candidate.source === 'iTunes') score += 5;

  return score;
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

interface ITunesResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackNumber?: number;
  artworkUrl100?: string;
  artworkUrl60?: string;
}

interface ITunesSearchResponse {
  results?: ITunesResultItem[];
}

async function queryITunes(
  term: string,
  hints?: { title?: string; artist?: string; album?: string }
): Promise<OnlineMetadataCandidate[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=8`;
  const data = await fetchJsonWithTimeout<ITunesSearchResponse>(url, 8000);
  const items = Array.isArray(data.results) ? data.results : [];

  return items
    .filter((item) => Boolean(item.trackName && item.artistName))
    .map((item, idx) => {
      const thumb = item.artworkUrl100 || item.artworkUrl60;
      const hiRes = thumb
        ? thumb.replace(/\d+x\d+bb\./i, '600x600bb.')
        : undefined;
      const base: Omit<OnlineMetadataCandidate, 'score'> = {
        id: `itunes-${item.trackId ?? idx}-${Date.now()}`,
        source: 'iTunes',
        title: (item.trackName || '').trim(),
        artist: (item.artistName || '').trim(),
        album: (item.collectionName || 'Single').trim(),
        albumArtist: (item.artistName || '').trim(),
        genre: (item.primaryGenreName || 'Music').trim(),
        year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
        trackNumber: typeof item.trackNumber === 'number' ? item.trackNumber : 0,
        previewArtUrl: thumb,
        artworkUrl: hiRes,
      };
      return {
        ...base,
        score: scoreCandidate(base, hints),
      };
    });
}

interface MusicBrainzRecording {
  id?: string;
  title?: string;
  'first-release-date'?: string;
  'artist-credit'?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>;
  releases?: Array<{
    id?: string;
    title?: string;
    date?: string;
    status?: string;
  }>;
  tags?: Array<{ name?: string; count?: number }>;
}

interface MusicBrainzSearchResponse {
  recordings?: MusicBrainzRecording[];
}

async function queryMusicBrainz(
  term: string,
  hints?: { title?: string; artist?: string; album?: string }
): Promise<OnlineMetadataCandidate[]> {
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(term)}&fmt=json&limit=5`;
  const data = await fetchJsonWithTimeout<MusicBrainzSearchResponse>(url, 8000);
  const recordings = Array.isArray(data.recordings) ? data.recordings : [];

  return recordings
    .filter((rec) => Boolean(rec.title))
    .map((rec, idx) => {
      const artistName =
        (rec['artist-credit'] || [])
          .map((c) => `${c.name || c.artist?.name || ''}${c.joinphrase || ''}`)
          .join('')
          .trim() || 'Unknown Artist';
      const preferredRelease =
        rec.releases?.find((r) => r.status === 'Official') ?? rec.releases?.[0];
      const releaseId = preferredRelease?.id;
      const rawYear =
        preferredRelease?.date?.slice(0, 4) ||
        rec['first-release-date']?.slice(0, 4) ||
        '';
      const topTag = rec.tags?.[0]?.name;
      const genre = topTag
        ? topTag.charAt(0).toUpperCase() + topTag.slice(1)
        : 'Music';
      const coverUrl = releaseId
        ? `https://coverartarchive.org/release/${releaseId}/front-500`
        : undefined;
      const base: Omit<OnlineMetadataCandidate, 'score'> = {
        id: `mb-${rec.id ?? idx}`,
        source: 'MusicBrainz',
        title: (rec.title || '').trim(),
        artist: artistName,
        album: (preferredRelease?.title || 'Single').trim(),
        albumArtist: artistName,
        genre,
        year: /^\d{4}$/.test(rawYear) ? rawYear : '',
        trackNumber: 0,
        previewArtUrl: releaseId
          ? `https://coverartarchive.org/release/${releaseId}/front-250`
          : undefined,
        artworkUrl: coverUrl,
      };
      return {
        ...base,
        score: scoreCandidate(base, hints),
      };
    });
}

export async function searchTrackMetadataOnline(
  query: string,
  hints?: { title?: string; artist?: string; album?: string }
): Promise<OnlineMetadataCandidate[]> {
  const cleanQ = cleanSearchToken(query);
  if (!cleanQ) return [];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet to fetch metadata.');
  }

  let itunesResults: OnlineMetadataCandidate[] = [];
  let mbResults: OnlineMetadataCandidate[] = [];
  let itunesFailed = false;
  let mbFailed = false;

  try {
    itunesResults = await queryITunes(cleanQ, hints);
  } catch {
    itunesFailed = true;
  }

  // Also query MusicBrainz if iTunes returned few/no matches
  if (itunesResults.length < 3) {
    try {
      mbResults = await queryMusicBrainz(cleanQ, hints);
    } catch {
      mbFailed = true;
    }
  }

  if (itunesResults.length === 0 && mbResults.length === 0 && itunesFailed && mbFailed) {
    throw new Error('Unable to reach online music metadata servers right now.');
  }

  const combined = [...itunesResults, ...mbResults].sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const deduped: OnlineMetadataCandidate[] = [];
  for (const item of combined) {
    const key = `${item.title.toLowerCase()}::${item.artist.toLowerCase()}::${item.album.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 8) break;
  }
  return deduped;
}

async function fetchArtworkAsDataUrl(url: string, fallbackUrl?: string): Promise<string | undefined> {
  const candidates = [url, ...(fallbackUrl && fallbackUrl !== url ? [fallbackUrl] : [])];
  for (const imgUrl of candidates) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(imgUrl, { signal: controller.signal });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/') && blob.size < 256) continue;
      return await resizeImageFileToDataUrl(blob, 600);
    } catch {
      // Try next URL
    } finally {
      window.clearTimeout(timer);
    }
  }
  return undefined;
}

export async function resolveCandidateToMetadataUpdate(
  candidate: OnlineMetadataCandidate,
  existingCoverArt?: string
): Promise<TrackMetadataUpdate> {
  let coverArt = existingCoverArt;
  if (candidate.artworkUrl) {
    const fetchedArt = await fetchArtworkAsDataUrl(
      candidate.artworkUrl,
      candidate.previewArtUrl
    );
    if (fetchedArt) {
      coverArt = fetchedArt;
    }
  }

  return {
    title: candidate.title,
    artist: candidate.artist,
    album: candidate.album,
    albumArtist: candidate.albumArtist || candidate.artist,
    genre: candidate.genre || 'Music',
    year: candidate.year || '',
    trackNumber: candidate.trackNumber || 0,
    coverArt,
  };
}

export async function fetchBestTrackMetadata(
  track: Track
): Promise<{ candidate: OnlineMetadataCandidate; update: TrackMetadataUpdate } | null> {
  const query = buildDefaultSearchQuery(track);
  const results = await searchTrackMetadataOnline(query, {
    title: track.title,
    artist: track.artist,
    album: track.album,
  });
  if (results.length === 0) return null;
  const best = results[0];
  const update = await resolveCandidateToMetadataUpdate(best, track.coverArt);
  return { candidate: best, update };
}
