import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Loader2, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import {
  fetchArtistImageAsDataUrl,
  OnlineArtistPhotoCandidate,
  searchArtistPhotosOnline,
} from '../lib/artistPhotoLookup';
import { resizeImageFileToDataUrl } from '../lib/metadataParser';
import { ArtistSummary, UiTheme } from '../types/music';
import { CoverArt } from './CoverArt';

interface ArtistPhotoModalProps {
  artist: ArtistSummary | null;
  customPhoto?: string;
  uiTheme?: UiTheme;
  onSave: (artistName: string, photoDataUrl?: string, source?: string) => Promise<void>;
  onClose: () => void;
}

export const ArtistPhotoModal: React.FC<ArtistPhotoModalProps> = ({
  artist,
  customPhoto,
  uiTheme = 'groover',
  onSave,
  onClose,
}) => {
  const isPivot = uiTheme === 'pivot';
  const [previewDataUrl, setPreviewDataUrl] = useState<string | undefined>(customPhoto);
  const [pendingSource, setPendingSource] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  const [lookupQuery, setLookupQuery] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [applyingCandidateId, setApplyingCandidateId] = useState<string | null>(null);
  const [appliedCandidateId, setAppliedCandidateId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<OnlineArtistPhotoCandidate[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (artist) {
      setPreviewDataUrl(customPhoto);
      setPendingSource(undefined);
      setLookupQuery(artist.name);
      setLookupResults([]);
      setLookupError(null);
      setAppliedCandidateId(null);
      setApplyingCandidateId(null);
      setIsLookingUp(false);
      setIsSaving(false);
    }
  }, [artist, customPhoto]);

  useEffect(() => {
    if (!artist) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [artist, onClose]);

  if (!artist) return null;

  const displaySrc = previewDataUrl || artist.coverArt;
  const hasPortrait = Boolean(previewDataUrl);

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const resized = await resizeImageFileToDataUrl(file, 500);
    setPreviewDataUrl(resized);
    setPendingSource('Custom Upload');
    setAppliedCandidateId(null);
    setLookupError(null);
    e.target.value = '';
  };

  const handleApplyCandidate = async (cand: OnlineArtistPhotoCandidate) => {
    setApplyingCandidateId(cand.id);
    setLookupError(null);
    try {
      const dataUrl = await fetchArtistImageAsDataUrl(cand.imageUrl, cand.previewUrl);
      if (!dataUrl) {
        setLookupError('Could not download that photo for offline storage. Try another match.');
        return;
      }
      setPreviewDataUrl(dataUrl);
      setPendingSource(cand.source);
      setAppliedCandidateId(cand.id);
    } finally {
      setApplyingCandidateId(null);
    }
  };

  const handleSearchOnline = async () => {
    const query = lookupQuery.trim() || artist.name;
    if (!query) return;
    setIsLookingUp(true);
    setLookupError(null);
    setAppliedCandidateId(null);
    try {
      const candidates = await searchArtistPhotosOnline(query, artist.name, artist.tracks);
      setLookupResults(candidates);
      if (candidates.length === 0) {
        setLookupError('No artist portraits found. Try editing the search name above.');
      } else if (candidates[0].score >= 55) {
        await handleApplyCandidate(candidates[0]);
      }
    } catch (err) {
      setLookupResults([]);
      setLookupError(
        err instanceof Error ? err.message : 'Unable to fetch artist photos right now.'
      );
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave(artist.name, previewDataUrl, pendingSource);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Artist photo for ${artist.name}`}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`w-full sm:max-w-lg bg-white dark:bg-[#12151C] border border-zinc-200 dark:border-white/15 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto pb-safe ${
          isPivot ? 'rounded-none' : 'rounded-t-3xl sm:rounded-2xl'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-white truncate">
              Artist Photo
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {artist.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.06] ${
              isPivot ? 'rounded-none' : 'rounded-xl'
            }`}
            aria-label="Close artist photo editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview + Upload / Reset */}
        <div className="flex items-center gap-4">
          <CoverArt
            src={displaySrc}
            alt={artist.name}
            className={`w-20 h-20 ${isPivot ? 'rounded-none' : 'rounded-full'}`}
            imageClassName={hasPortrait ? 'object-cover object-top' : 'object-cover'}
            iconSize="w-7 h-7"
          />
          <div className="space-y-2 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleUploadPhoto(e)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`min-h-[44px] px-3.5 bg-black/[0.05] dark:bg-white/[0.06] hover:bg-black/[0.09] dark:hover:bg-white/[0.1] border border-zinc-300 dark:border-white/15 text-xs font-medium text-zinc-900 dark:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <ImagePlus className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Upload Photo</span>
              </button>

              {hasPortrait && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDataUrl(undefined);
                    setPendingSource(undefined);
                    setAppliedCandidateId(null);
                  }}
                  className={`min-h-[44px] px-3 bg-black/[0.04] dark:bg-white/[0.05] hover:bg-black/[0.08] dark:hover:bg-white/[0.09] border border-zinc-300 dark:border-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Use Album Art</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {hasPortrait
                ? 'Portrait cached offline — saved separately from album covers.'
                : 'Currently falling back to album cover art.'}
            </p>
          </div>
        </div>

        {/* Online Artist Portrait Search */}
        <div
          className={`p-3.5 bg-zinc-50 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] space-y-2.5 ${
            isPivot ? 'rounded-none' : 'rounded-xl'
          }`}
        >
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                Search Artist Photo Online
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Fetches real singer portraits from Wikipedia &amp; TheAudioDB for offline use
              </p>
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
                    void handleSearchOnline();
                  }
                }}
                placeholder="Artist or singer name..."
                aria-label="Artist photo search query"
                className={`w-full min-h-[44px] pl-8 pr-3 bg-white dark:bg-[#12151C] border border-zinc-300 dark:border-white/15 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleSearchOnline()}
              disabled={isLookingUp}
              className={`min-h-[44px] px-3.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0 ${
                isPivot ? 'rounded-none' : 'rounded-xl'
              }`}
            >
              {isLookingUp ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Find Photo</span>
                </>
              )}
            </button>
          </div>

          {lookupError && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">{lookupError}</p>
          )}

          {lookupResults.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pt-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Portraits found (tap to preview before saving)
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
                    className={`w-full min-h-[52px] p-2 border text-left flex items-center gap-2.5 transition-colors ${
                      isPivot ? 'rounded-none' : 'rounded-xl'
                    } ${
                      isApplied
                        ? 'bg-[var(--accent-tint)] border-[var(--accent-border)]'
                        : 'bg-white dark:bg-[#12151C] border-zinc-200 dark:border-white/[0.07] hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    <CoverArt
                      src={cand.previewUrl}
                      alt={cand.name}
                      className={`w-11 h-11 shrink-0 ${isPivot ? 'rounded-none' : 'rounded-full'}`}
                      imageClassName="object-cover object-top"
                      iconSize="w-4 h-4"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                        {cand.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {cand.subtitle}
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

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[44px] px-4 bg-black/[0.05] dark:bg-white/[0.05] hover:bg-black/[0.09] dark:hover:bg-white/[0.09] text-sm font-medium text-zinc-700 dark:text-zinc-300 ${
              isPivot ? 'rounded-none' : 'rounded-xl'
            }`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || applyingCandidateId !== null}
            className={`min-h-[44px] px-5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-[var(--accent-contrast)] disabled:opacity-50 transition-colors ${
              isPivot ? 'rounded-none' : 'rounded-xl'
            }`}
          >
            {isSaving ? 'Saving...' : 'Save Photo'}
          </button>
        </div>
      </form>
    </div>
  );
};
