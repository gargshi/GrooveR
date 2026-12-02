import React, { useState } from 'react';
import {
  Edit3,
  Heart,
  ListPlus,
  MoreVertical,
  Play,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import { formatDuration } from '../lib/formatters';
import { Playlist, Track } from '../types/music';
import { CoverArt } from './CoverArt';

interface TrackRowProps {
  track: Track;
  index: number;
  isActive: boolean;
  isPlaying: boolean;
  playlists: Playlist[];
  onPlay: () => void;
  onPlayNext: () => void;
  onAddToQueue: () => void;
  onToggleFavorite: () => void;
  onAddToPlaylist: (playlistId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  removeFromPlaylistLabel?: string;
  onRemoveFromPlaylist?: () => void;
  isPivot?: boolean;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  isActive,
  isPlaying,
  playlists,
  onPlay,
  onPlayNext,
  onAddToQueue,
  onToggleFavorite,
  onAddToPlaylist,
  onEdit,
  onDelete,
  removeFromPlaylistLabel,
  onRemoveFromPlaylist,
  isPivot = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={`group relative flex items-center gap-3 px-3 sm:px-4 min-h-[64px] py-2 transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_64px] ${
        isPivot ? 'rounded-none' : 'rounded-xl'
      } ${
        isActive
          ? 'bg-[var(--accent-tint)]'
          : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
      }`}
    >
      {/* Index / Play button */}
      {!isPivot && (
        <button
          type="button"
          onClick={onPlay}
          className="hidden sm:flex w-8 h-8 items-center justify-center rounded-lg text-xs font-mono-nums text-zinc-500 hover:text-zinc-900 dark:hover:text-white shrink-0"
          aria-label={`Play ${track.title}`}
        >
          {isActive && isPlaying ? (
            <span className="text-[var(--accent-primary)] font-semibold">▶</span>
          ) : (
            <span className="group-hover:hidden">{index + 1}</span>
          )}
          {!(isActive && isPlaying) && (
            <Play className="hidden group-hover:block w-3.5 h-3.5 fill-current text-zinc-900 dark:text-white" />
          )}
        </button>
      )}

      {/* Main clickable row area */}
      <button
        type="button"
        onClick={onPlay}
        className="flex items-center gap-3.5 min-w-0 flex-1 text-left py-1 focus-visible:outline-none"
      >
        <div className={`relative shrink-0 overflow-hidden ${isPivot ? 'rounded-none' : 'rounded-xl'}`}>
          <CoverArt
            src={track.coverArt}
            alt={track.album}
            accentColor={track.accentColor}
            className={isPivot ? 'w-14 h-14 rounded-none' : 'w-11 h-11 rounded-xl'}
            iconSize={isPivot ? 'w-5 h-5' : 'w-4 h-4'}
          />
          {isActive && (
            <div
              className={`absolute inset-0 bg-black/40 flex items-center justify-center ${
                isPivot ? '' : 'sm:hidden'
              }`}
              aria-hidden="true"
            >
              <div
                className={`w-7 h-7 rounded-full border-2 border-white bg-black/75 flex items-center justify-center shadow-md ${
                  isPlaying ? 'opacity-100' : 'opacity-85'
                }`}
              >
                <Play className="w-3 h-3 fill-white text-white ml-0.5" />
              </div>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={`truncate ${
              isPivot ? 'text-base font-normal leading-snug' : 'text-sm font-semibold'
            } ${
              isActive
                ? 'text-[var(--accent-soft)]'
                : 'text-zinc-900 dark:text-white'
            }`}
          >
            {track.title}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
            {track.artist} <span aria-hidden="true">·</span> {track.album}
          </p>
        </div>
      </button>

      {/* Desktop format & duration */}
      <div className="hidden md:flex items-center gap-3 text-xs font-mono-nums text-zinc-500 shrink-0">
        <span>{track.format}</span>
        <span className="w-12 text-right text-zinc-500 dark:text-zinc-400">{formatDuration(track.duration)}</span>
      </div>

      {/* Mobile duration */}
      <span className="md:hidden text-xs font-mono-nums text-zinc-500 shrink-0">
        {formatDuration(track.duration)}
      </span>

      {/* Quick actions */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onToggleFavorite}
          className={`min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors ${
            track.isFavorite
              ? 'text-[var(--accent-primary)]'
              : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
          }`}
          aria-label={track.isFavorite ? 'Remove favorite' : 'Add favorite'}
        >
          <Heart className={`w-4 h-4 ${track.isFavorite ? 'fill-current' : ''}`} />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.06]"
            aria-label={`Actions for ${track.title}`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 top-11 z-50 w-52 rounded-xl bg-white dark:bg-[#161922] border border-zinc-200 dark:border-white/10 shadow-2xl p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onPlayNext();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2.5"
                >
                  <ListPlus className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                  <span>Play Next</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onAddToQueue();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2.5"
                >
                  <PlusCircle className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                  <span>Add to Queue</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2.5"
                >
                  <Edit3 className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                  <span>Edit Track Info</span>
                </button>

                {playlists.some((pl) => !pl.isSmart) && (
                  <div className="pt-1 mt-1 border-t border-zinc-200 dark:border-white/[0.08]">
                    <p className="px-3 py-1 text-[11px] font-medium text-zinc-500">
                      Add to Playlist
                    </p>
                    {playlists
                      .filter((pl) => !pl.isSmart)
                      .map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onAddToPlaylist(pl.id);
                          }}
                          className="w-full min-h-[36px] px-3 rounded-lg text-left text-xs text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] truncate"
                        >
                          {pl.name}
                        </button>
                      ))}
                  </div>
                )}

                {onRemoveFromPlaylist && removeFromPlaylistLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRemoveFromPlaylist();
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 flex items-center gap-2.5 border-t border-zinc-200 dark:border-white/[0.08] mt-1 pt-1"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{removeFromPlaylistLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 border-t border-zinc-200 dark:border-white/[0.08] mt-1 pt-1"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete from Vault</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
