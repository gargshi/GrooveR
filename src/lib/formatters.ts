import { ArtistSummary, Track } from '../types/music';

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 100 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeDate(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isLosslessFormat(format: string): boolean {
  const upper = format.toUpperCase();
  return upper === 'FLAC' || upper === 'WAV' || upper === 'ALAC' || upper === 'AIFF';
}

const ARTIST_SPLIT_REGEX =
  /\s*(?:;|、|＆|\/|\s+&\s+|\s+\+\s+|,\s*(?!(?:Jr\.?|Sr\.?|II|III|Inc\.?|The)\b))\s*/i;

const PROTECTED_SLASH_ARTISTS: Array<{ pattern: RegExp; placeholder: string; value: string }> = [
  { pattern: /\bAC\s*\/\s*DC\b/gi, placeholder: '__PROTECTED_ACDC__', value: 'AC/DC' },
  { pattern: /\bK\s*\/\s*DA\b/gi, placeholder: '__PROTECTED_KDA__', value: 'K/DA' },
];

export function splitArtists(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  let normalized = raw;
  for (const item of PROTECTED_SLASH_ARTISTS) {
    normalized = normalized.replace(item.pattern, item.placeholder);
  }
  normalized = normalized.replace(
    /[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^\)\]]+)[\)\]]/gi,
    ' ; $1 '
  );
  normalized = normalized.replace(
    /\s+(?:feat\.?|ft\.?|featuring|with|vs\.?|x|×)\s+/gi,
    ' ; '
  );

  const parts = normalized.split(ARTIST_SPLIT_REGEX);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    let restored = part;
    for (const item of PROTECTED_SLASH_ARTISTS) {
      restored = restored.replace(new RegExp(item.placeholder, 'g'), item.value);
    }
    const cleaned = restored
      .replace(/^[\s,;(\[]+|[\s,;)\]]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

export function getAlbumArtistEntries(albumArtist?: string, artist?: string): string[] {
  const fromArtist = splitArtists(artist);
  const fromAlbumArtist = splitArtists(albumArtist).filter(
    (name) => !(name.toLowerCase() === 'various artists' && fromArtist.length > 0)
  );

  const seen = new Set<string>();
  const combined: string[] = [];
  for (const name of [...fromAlbumArtist, ...fromArtist]) {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(name);
    }
  }
  return combined.length > 0 ? combined : ['Unknown Artist'];
}

export function buildArtistSummaries(tracks: Track[]): ArtistSummary[] {
  const map = new Map<
    string,
    { name: string; tracks: Track[]; albums: Set<string>; coverArt?: string; totalDuration: number }
  >();
  for (const trk of tracks) {
    const parsed = splitArtists(trk.artist);
    const individualArtists = parsed.length > 0 ? parsed : ['Unknown Artist'];
    for (const name of individualArtists) {
      const key = name.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name,
          tracks: [trk],
          albums: new Set([trk.album]),
          coverArt: trk.coverArt,
          totalDuration: trk.duration,
        });
      } else if (!existing.tracks.some((t) => t.id === trk.id)) {
        existing.tracks.push(trk);
        existing.albums.add(trk.album);
        existing.totalDuration += trk.duration;
        if (!existing.coverArt && trk.coverArt) existing.coverArt = trk.coverArt;
      }
    }
  }
  return Array.from(map.values())
    .map((a) => ({
      name: a.name,
      tracks: a.tracks,
      albumCount: a.albums.size,
      coverArt: a.coverArt,
      totalDuration: a.totalDuration,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
