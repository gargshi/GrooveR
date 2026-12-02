import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Loader2, Search, Sparkles, X } from 'lucide-react';
import {
  buildDefaultSearchQuery,
  OnlineMetadataCandidate,
  resolveCandidateToMetadataUpdate,
  searchTrackMetadataOnline,
} from '../lib/metadataLookup';
import { resizeImageFileToDataUrl } from '../lib/metadataParser';
import { Track, TrackMetadataUpdate } from '../types/music';
import { CoverArt } from './CoverArt';

interface TrackEditorModalProps {
  track: Track | null;
  onSave: (trackId: string, update: TrackMetadataUpdate) => Promise<void>;
  onClose: () => void;
}

export const TrackEditorModal: React.FC<TrackEditorModalProps> = ({
  track,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [trackNumber, setTrackNumber] = useState('0');
  const [coverArt, setCoverArt] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  // On-demand online metadata lookup state
  const [lookupQuery, setLookupQuery] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [applyingCandidateId, setApplyingCandidateId] = useState<string | null>(null);
  const [appliedCandidateId, setAppliedCandidateId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<OnlineMetadataCandidate[]>([]);

  const artInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (track) {
      setTitle(track.title);
      setArtist(track.artist);
      setAlbum(track.album);
      setAlbumArtist(track.albumArtist || track.artist);
      setGenre(track.genre || '');
      setYear(track.year || '');
      setTrackNumber(String(track.trackNumber || 0));
      setCoverArt(track.coverArt);
      setLookupQuery(buildDefaultSearchQuery(track));
      setLookupResults([]);
      setLookupError(null);
      setAppliedCandidateId(null);
      setApplyingCandidateId(null);
    }
  }, [track]);

  if (!track) return null;

  const handleArtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const resized = await resizeImageFileToDataUrl(file, 600);
    setCoverArt(resized);
  };

  const handleApplyCandidate = async (candidate: OnlineMetadataCandidate) => {
    setApplyingCandidateId(candidate.id);
    setLookupError(null);
    try {
      const resolved = await resolveCandidateToMetadataUpdate(candidate, coverArt);
      setTitle(resolved.title);
      setArtist(resolved.artist);
      setAlbum(resolved.album);
      setAlbumArtist(resolved.albumArtist);
      setGenre(resolved.genre);
      setYear(resolved.year);
      setTrackNumber(String(resolved.trackNumber || 0));
      if (resolved.coverArt) {
        setCoverArt(resolved.coverArt);
      }
      setAppliedCandidateId(candidate.id);
    } finally {
      setApplyingCandidateId(null);
    }
  };

  const handleFetchOnline = async () => {
    const query = lookupQuery.trim() || buildDefaultSearchQuery(track);
    if (!query) return;
    setIsLookingUp(true);
    setLookupError(null);
    setAppliedCandidateId(null);
    try {
      const candidates = await searchTrackMetadataOnline(query, {
        title,
        artist,
        album,
      });
      setLookupResults(candidates);
      if (candidates.length === 0) {
        setLookupError('No matching tracks found online. Try editing the search keywords above.');
      } else {
        // Automatically preview-apply the top match so one tap populates art + singer immediately
        await handleApplyCandidate(candidates[0]);
      }
    } catch (err) {
      setLookupResults([]);
      setLookupError(
        err instanceof Error ? err.message : 'Unable to fetch online metadata right now.'
      );
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave(track.id, {
        title: title.trim() || track.title,
        artist: artist.trim() || 'Unknown Artist',
        album: album.trim() || 'Local Collection',
        albumArtist: albumArtist.trim() || artist.trim() || 'Unknown Artist',
        genre: genre.trim() || 'Local Audio',
        year: year.trim(),
        trackNumber: parseInt(trackNumber, 10) || 0,
        coverArt,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Track Metadata"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#12151C] border border-zinc-200 dark:border-white/10 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto pb-safe"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-white">Edit Track Info</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[260px]">{track.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.06]"
            aria-label="Close editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cover Art Picker */}
        <div className="flex items-center gap-4">
          <CoverArt
            src={coverArt}
            alt={album}
            accentColor={track.accentColor}
            className="w-20 h-20 rounded-xl"
            iconSize="w-7 h-7"
          />
          <div className="space-y-2">
            <input
              ref={artInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleArtUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => artInputRef.current?.click()}
              className="min-h-[40px] px-3.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] hover:bg-black/[0.09] dark:hover:bg-white/[0.1] border border-zinc-300 dark:border-white/10 text-xs font-medium text-zinc-900 dark:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Change Album Art</span>
            </button>
            {coverArt && (
              <button
                type="button"
                onClick={() => setCoverArt(undefined)}
                className="block text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                Remove artwork
              </button>
            )}
          </div>
        </div>

        {/* On-Demand Online Metadata Lookup */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Auto-Fetch Metadata & Album Art
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Search iTunes & MusicBrainz to fill singer, album, year & cover art
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleFetchOnline();
                  }
                }}
                placeholder="Song title or singer name..."
                aria-label="Metadata search query"
                className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-white dark:bg-[#12151C] border border-zinc-300 dark:border-white/10 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleFetchOnline()}
              disabled={isLookingUp}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
            >
              {isLookingUp ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Fetching...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Fetch Online</span>
                </>
              )}
            </button>
          </div>

          {lookupError && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">{lookupError}</p>
          )}

          {lookupResults.length > 0 && (
            <div className="space-y-1.5 max-h-44 overflow-y-auto pt-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Matches found (tap to apply before saving)
              </p>
              {lookupResults.map((cand) => {
                const isApplied = appliedCandidateId === cand.id;
                const isBusy = applyingCandidateId === cand.id;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => void handleApplyCandidate(cand)}
                    disabled={isBusy}
                    className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      isApplied
                        ? 'bg-[var(--accent-tint)] border-[var(--accent-border)]'
                        : 'bg-white dark:bg-[#12151C] border-zinc-200 dark:border-white/[0.07] hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    <CoverArt
                      src={cand.previewArtUrl || cand.artworkUrl}
                      alt={cand.album}
                      className="w-10 h-10 rounded-lg shrink-0"
                      iconSize="w-4 h-4"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                        {cand.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {cand.artist} · {cand.album}
                        {cand.year ? ` (${cand.year})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono-nums text-zinc-400 dark:text-zinc-500">
                        {cand.source}
                      </span>
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)]" />
                      ) : isApplied ? (
                        <Check className="w-4 h-4 text-[var(--accent-primary)]" />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="sm:col-span-2 block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Artist</span>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Album</span>
            <input
              type="text"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Album Artist</span>
            <input
              type="text"
              value={albumArtist}
              onChange={(e) => setAlbumArtist(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Genre</span>
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Year</span>
            <input
              type="text"
              maxLength={4}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono-nums focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Track Number</span>
            <input
              type="number"
              min={0}
              max={999}
              value={trackNumber}
              onChange={(e) => setTrackNumber(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#090A0D] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono-nums focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-black/[0.05] dark:bg-white/[0.05] hover:bg-black/[0.09] dark:hover:bg-white/[0.09] text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-[var(--accent-contrast)] disabled:opacity-50 transition-colors"
          >
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
