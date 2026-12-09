import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Heart,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  PlusCircle,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatDuration } from '../lib/formatters';
import { Playlist, Track } from '../types/music';
import { CoverArt } from './CoverArt';

interface SongDeckViewProps {
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  playlists: Playlist[];
  onPlayTrack: (index: number) => void;
  onTogglePlay: () => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onEditTrack: (track: Track) => void;
  onFetchMetadata?: (track: Track) => void;
  onDeleteTrack: (trackId: string) => void;
}

interface ExitingCardState {
  seq: number;
  track: Track;
  direction: 'left' | 'right';
  fromX: number;
  fromY: number;
  isActive: boolean;
  released: boolean;
}

const DECK_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const DECK_TRANSITION = `transform 320ms ${DECK_EASING}, opacity 280ms ${DECK_EASING}`;

interface DeckStackListProps {
  tracks: Track[];
  safeIndex: number;
  currentTrackId: string | null;
  onSelectCard: (index: number) => void;
}

const DeckStackList = React.memo<DeckStackListProps>(
  ({ tracks, safeIndex, currentTrackId, onSelectCard }) => (
    <div
      data-no-pivot-swipe="true"
      className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto lg:max-h-[460px] pb-1 lg:pb-0 lg:pr-1"
    >
      {tracks.map((trk, idx) => {
        const isSelected = idx === safeIndex;
        const isCurrent = trk.id === currentTrackId;
        return (
          <button
            key={trk.id}
            type="button"
            onClick={() => onSelectCard(idx)}
            className={`shrink-0 w-44 lg:w-full min-h-[56px] p-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
              isSelected
                ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                : 'bg-zinc-50 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
            }`}
          >
            <CoverArt
              src={trk.coverArt}
              alt={trk.album}
              accentColor={trk.accentColor}
              className="w-10 h-10 rounded-lg"
              iconSize="w-4 h-4"
            />
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-semibold truncate ${
                  isCurrent ? 'text-[var(--accent-soft)]' : 'text-zinc-900 dark:text-white'
                }`}
              >
                {trk.title}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                {trk.artist} · {formatDuration(trk.duration)}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  )
);

DeckStackList.displayName = 'DeckStackList';

export const SongDeckView: React.FC<SongDeckViewProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  playlists,
  onPlayTrack,
  onTogglePlay,
  onPlayNext,
  onAddToQueue,
  onToggleFavorite,
  onAddToPlaylist,
  onEditTrack,
  onFetchMetadata,
  onDeleteTrack,
}) => {
  const [deckIndex, setDeckIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [exitingCard, setExitingCard] = useState<ExitingCardState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const frontCardRef = useRef<HTMLDivElement | null>(null);
  const secondCardRef = useRef<HTMLDivElement | null>(null);
  const dragXRef = useRef(0);
  const dragYRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const exitRaf1Ref = useRef<number | null>(null);
  const exitRaf2Ref = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const exitSeqRef = useRef(0);

  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastTime: number;
    vx: number;
    lockedAxis: 'x' | 'y' | null;
  } | null>(null);

  // Clamp deckIndex if tracks list shrinks (e.g. search/filter)
  const safeIndex = tracks.length > 0 ? Math.min(deckIndex, tracks.length - 1) : 0;

  useEffect(() => {
    if (deckIndex !== safeIndex) {
      setDeckIndex(safeIndex);
    }
  }, [deckIndex, safeIndex]);

  useEffect(() => {
    setMenuOpen(false);
  }, [safeIndex]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
      if (exitRaf1Ref.current !== null) window.cancelAnimationFrame(exitRaf1Ref.current);
      if (exitRaf2Ref.current !== null) window.cancelAnimationFrame(exitRaf2Ref.current);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  const commitCardTransition = useCallback(
    (nextIdx: number, direction?: 'left' | 'right', fromX = 0, fromY = 0) => {
      if (tracks.length === 0) return;
      const wrapped = ((nextIdx % tracks.length) + tracks.length) % tracks.length;
      if (wrapped === safeIndex) return;

      if (exitRaf1Ref.current !== null) {
        window.cancelAnimationFrame(exitRaf1Ref.current);
        exitRaf1Ref.current = null;
      }
      if (exitRaf2Ref.current !== null) {
        window.cancelAnimationFrame(exitRaf2Ref.current);
        exitRaf2Ref.current = null;
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }

      const outgoingTrack = tracks[safeIndex];
      if (direction && outgoingTrack) {
        const reducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const seq = ++exitSeqRef.current;

        if (reducedMotion) {
          setExitingCard(null);
        } else {
          setExitingCard({
            seq,
            track: outgoingTrack,
            direction,
            fromX,
            fromY,
            isActive: outgoingTrack.id === currentTrackId,
            released: false,
          });

          exitRaf1Ref.current = window.requestAnimationFrame(() => {
            exitRaf1Ref.current = null;
            exitRaf2Ref.current = window.requestAnimationFrame(() => {
              exitRaf2Ref.current = null;
              setExitingCard((prev) =>
                prev && prev.seq === seq ? { ...prev, released: true } : prev
              );
            });
          });

          exitTimerRef.current = window.setTimeout(() => {
            exitTimerRef.current = null;
            setExitingCard((prev) => (prev && prev.seq === seq ? null : prev));
          }, 340);
        }
      }

      setDeckIndex(wrapped);
    },
    [tracks, safeIndex, currentTrackId]
  );

  const handleSelectStackCard = useCallback(
    (idx: number) => {
      if (idx === safeIndex) {
        onPlayTrack(idx);
      } else {
        commitCardTransition(idx, idx > safeIndex ? 'left' : 'right');
      }
    },
    [safeIndex, onPlayTrack, commitCardTransition]
  );

  if (tracks.length === 0) {
    return null;
  }

  const handleNextCard = () => commitCardTransition(safeIndex + 1, 'left');
  const handlePrevCard = () => commitCardTransition(safeIndex - 1, 'right');

  const handleRandomCard = () => {
    if (tracks.length <= 1) return;
    let rand = safeIndex;
    while (rand === safeIndex) {
      rand = Math.floor(Math.random() * tracks.length);
    }
    commitCardTransition(rand, 'left');
  };

  const activePlayingIndex = currentTrackId
    ? tracks.findIndex((t) => t.id === currentTrackId)
    : -1;

  const frontTrack = tracks[safeIndex];
  const isFrontActive = frontTrack.id === currentTrackId;

  // Up to 3 visible cards in stack: front (0), middle (1), back (2)
  const visibleDepth = Math.min(3, tracks.length);
  const stackIndices = Array.from({ length: visibleDepth }, (_, offset) =>
    (safeIndex + offset) % tracks.length
  );

  const applyDragTransforms = () => {
    rafIdRef.current = null;
    const dx = dragXRef.current;
    const dy = dragYRef.current;
    const frontEl = frontCardRef.current;
    if (frontEl) {
      frontEl.style.transition = 'none';
      frontEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1) rotate(${dx * 0.04}deg)`;
      const fade = Math.max(0.76, 1 - Math.max(0, Math.abs(dx) - 120) / 380);
      frontEl.style.opacity = String(fade);
    }

    const secondEl = secondCardRef.current;
    if (secondEl && tracks.length > 1) {
      const progress = Math.min(1, Math.abs(dx) / 150);
      const nextY = 12 * (1 - 0.65 * progress);
      const nextScale = 0.955 + 0.03 * progress;
      const nextRotate = 2.2 * (1 - 0.6 * progress);
      const nextOpacity = 0.72 + 0.2 * progress;
      secondEl.style.transition = 'none';
      secondEl.style.transform = `translate3d(0px, ${nextY}px, 0) scale(${nextScale}) rotate(${nextRotate}deg)`;
      secondEl.style.opacity = String(nextOpacity);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
      setIsSettling(false);
    }
    const now = performance.now();
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      vx: 0,
      lockedAxis: null,
    };
    dragXRef.current = 0;
    dragYRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const rawDx = e.clientX - start.x;
    const rawDy = e.clientY - start.y;

    if (!start.lockedAxis) {
      if (Math.abs(rawDx) < 8 && Math.abs(rawDy) < 8) return;
      start.lockedAxis = Math.abs(rawDx) >= Math.abs(rawDy) ? 'x' : 'y';
      if (start.lockedAxis === 'x') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if unavailable
        }
        setIsDragging(true);
      } else {
        dragStartRef.current = null;
        return;
      }
    }

    if (start.lockedAxis === 'x') {
      const now = performance.now();
      const dt = now - start.lastTime;
      if (dt > 0) {
        const instVx = (e.clientX - start.lastX) / dt;
        start.vx = start.vx * 0.45 + instVx * 0.55;
        start.lastX = e.clientX;
        start.lastTime = now;
      }

      const effectiveDx = tracks.length > 1 ? rawDx : rawDx * 0.22;
      dragXRef.current = effectiveDx;
      dragYRef.current = Math.max(-18, Math.min(18, rawDy * 0.16));

      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(applyDragTransforms);
      }
    }
  };

  const snapBackCards = () => {
    dragXRef.current = 0;
    dragYRef.current = 0;
    setIsSettling(true);
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setIsSettling(false);
    }, 330);

    const frontEl = frontCardRef.current;
    if (frontEl) {
      frontEl.style.transition = DECK_TRANSITION;
      frontEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
      frontEl.style.opacity = '1';
    }
    const secondEl = secondCardRef.current;
    if (secondEl && tracks.length > 1) {
      secondEl.style.transition = DECK_TRANSITION;
      secondEl.style.transform = 'translate3d(0px, 12px, 0) scale(0.955) rotate(2.2deg)';
      secondEl.style.opacity = '0.72';
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (!start || start.lockedAxis !== 'x') {
      setIsDragging(false);
      dragXRef.current = 0;
      dragYRef.current = 0;
      return;
    }

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const dx = dragXRef.current;
    const dy = dragYRef.current;
    const vx = start.vx;
    const isCancel = e.type === 'pointercancel';

    setIsDragging(false);

    if (!isCancel && tracks.length > 1 && (Math.abs(dx) > 68 || Math.abs(vx) > 0.38)) {
      const direction: 'left' | 'right' =
        dx < 0 || (Math.abs(dx) <= 12 && vx < 0) ? 'left' : 'right';

      dragXRef.current = 0;
      dragYRef.current = 0;

      // Clear imperative transition override on front card before React promotes the next card
      if (frontCardRef.current) {
        frontCardRef.current.style.transition = '';
      }
      if (secondCardRef.current) {
        secondCardRef.current.style.transition = DECK_TRANSITION;
      }

      setIsSettling(true);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setIsSettling(false);
      }, 330);

      commitCardTransition(
        direction === 'left' ? safeIndex + 1 : safeIndex - 1,
        direction,
        dx,
        dy
      );
      return;
    }

    snapBackCards();
  };

  const shouldUseWillChange = isDragging || isSettling || exitingCard !== null;

  const renderCardBody = (
    trk: Track,
    isFrontInteractive: boolean,
    isActiveTrack: boolean,
    cardCounterText?: string
  ) => (
    <>
      {/* Artwork Half */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-zinc-100 dark:bg-[#0D0F14]">
        <CoverArt
          src={trk.coverArt}
          alt={trk.album}
          accentColor={trk.accentColor}
          className="w-full h-full rounded-none"
          iconSize="w-16 h-16"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-white via-white/25 dark:from-[#13161F] dark:via-[#13161F]/25 to-transparent" />

        {cardCounterText && (
          <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between text-xs font-mono-nums text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
            <span>{cardCounterText}</span>
            <span>{trk.format}</span>
          </div>
        )}
      </div>

      {/* Card Details & Direct Play Controls */}
      <div className="px-5 pt-2 pb-5 space-y-4 bg-white dark:bg-[#13161F]">
        <div className="min-w-0 space-y-1">
          <h2
            className={`font-display text-lg sm:text-xl font-bold truncate ${
              isActiveTrack ? 'text-[var(--accent-soft)]' : 'text-zinc-900 dark:text-white'
            }`}
          >
            {trk.title}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 truncate">
            {trk.artist} <span aria-hidden="true">·</span> {trk.album}
          </p>
          <p className="text-xs font-mono-nums text-zinc-500">
            {formatDuration(trk.duration)}
            {trk.bitrateKbps ? ` · ${trk.bitrateKbps} kbps` : ''}
            {trk.year ? ` · ${trk.year}` : ''}
          </p>
        </div>

        {isFrontInteractive && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(trk.id)}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors ${
                trk.isFavorite
                  ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                  : 'bg-black/[0.04] dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
              aria-label={trk.isFavorite ? 'Remove favorite' : 'Add favorite'}
            >
              <Heart className={`w-4 h-4 ${trk.isFavorite ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => (isActiveTrack ? onTogglePlay() : onPlayTrack(safeIndex))}
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              {isActiveTrack && isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Playing</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play Song</span>
                </>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.04] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                aria-label={`Actions for ${trk.title}`}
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
                  <div className="absolute right-0 bottom-12 z-50 w-52 rounded-xl bg-white dark:bg-[#161922] border border-zinc-200 dark:border-white/10 shadow-2xl p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPlayNext(trk);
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
                        onAddToQueue(trk);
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
                        onEditTrack(trk);
                      }}
                      className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2.5"
                    >
                      <Edit3 className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                      <span>Edit Track Info</span>
                    </button>
                    {onFetchMetadata && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onFetchMetadata(trk);
                        }}
                        className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2.5"
                      >
                        <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>Fetch Metadata & Art</span>
                      </button>
                    )}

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
                                onAddToPlaylist(pl.id, trk.id);
                              }}
                              className="w-full min-h-[36px] px-3 rounded-lg text-left text-xs text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] truncate"
                            >
                              {pl.name}
                            </button>
                          ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDeleteTrack(trk.id);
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
        )}
      </div>
    </>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Interactive Card Deck Stage */}
      <div className="lg:col-span-7 flex flex-col items-center space-y-5 py-2">
        <div
          data-no-pivot-swipe="true"
          className="relative w-full max-w-[380px] sm:max-w-[420px] pt-2 pb-4 px-2"
        >
          {/* Layered Card Stack */}
          <div className="relative w-full aspect-[4/5] sm:aspect-[10/11] touch-pan-y select-none">
            {[...stackIndices].reverse().map((trackIdx, revPos) => {
              const stackPos = stackIndices.length - 1 - revPos; // 0 = front, 1 = 2nd, 2 = 3rd
              const trk = tracks[trackIdx];
              const isFront = stackPos === 0;
              const isSecond = stackPos === 1;

              const baseTranslateY = stackPos * 12;
              const baseScale = 1 - stackPos * 0.045;
              const baseRotate = stackPos === 1 ? 2.2 : stackPos === 2 ? -2.4 : 0;
              const baseOpacity = stackPos === 0 ? 1 : stackPos === 1 ? 0.72 : 0.44;
              const isReenteringFromExit = Boolean(
                exitingCard && exitingCard.track.id === trk.id && stackPos > 0
              );

              return (
                <div
                  key={trk.id}
                  ref={isFront ? frontCardRef : isSecond ? secondCardRef : undefined}
                  onPointerDown={isFront ? handlePointerDown : undefined}
                  onPointerMove={isFront ? handlePointerMove : undefined}
                  onPointerUp={isFront ? finishDrag : undefined}
                  onPointerCancel={isFront ? finishDrag : undefined}
                  style={{
                    zIndex: 30 - stackPos * 10,
                    transform: `translate3d(0px, ${baseTranslateY}px, 0) scale(${baseScale}) rotate(${baseRotate}deg)`,
                    opacity: isReenteringFromExit
                      ? exitingCard?.released
                        ? baseOpacity
                        : 0
                      : baseOpacity,
                    willChange: shouldUseWillChange ? 'transform, opacity' : 'auto',
                    transition: isDragging
                      ? 'none'
                      : isReenteringFromExit
                        ? exitingCard?.released
                          ? `opacity 320ms ${DECK_EASING}`
                          : 'none'
                        : DECK_TRANSITION,
                  }}
                  className={`absolute inset-0 rounded-3xl overflow-hidden bg-white dark:bg-[#13161F] border ${
                    isFront && isFrontActive
                      ? 'border-[var(--accent-border)] shadow-[0_24px_54px_rgba(15,23,42,0.18)] dark:shadow-[0_24px_54px_rgba(0,0,0,0.65)]'
                      : 'border-zinc-200 dark:border-white/10 shadow-[0_20px_44px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_44px_rgba(0,0,0,0.55)]'
                  } flex flex-col ${isFront ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
                >
                  {renderCardBody(
                    trk,
                    isFront,
                    isFront && isFrontActive,
                    isFront ? `${safeIndex + 1} / ${tracks.length}` : undefined
                  )}
                </div>
              );
            })}

            {/* Outgoing Card Layer (glides gracefully off-screen without blocking input) */}
            {exitingCard && (
              <div
                key={`exit-${exitingCard.seq}`}
                aria-hidden="true"
                style={{
                  zIndex: 40,
                  transform: exitingCard.released
                    ? `translate3d(${exitingCard.direction === 'left' ? '-114%' : '114%'}, ${exitingCard.fromY + 14}px, 0) scale(0.94) rotate(${exitingCard.direction === 'left' ? -13 : 13}deg)`
                    : `translate3d(${exitingCard.fromX}px, ${exitingCard.fromY}px, 0) scale(1) rotate(${exitingCard.fromX * 0.04}deg)`,
                  opacity: exitingCard.released ? 0 : 1,
                  willChange: 'transform, opacity',
                  transition: exitingCard.released ? DECK_TRANSITION : 'none',
                }}
                className={`pointer-events-none absolute inset-0 rounded-3xl overflow-hidden bg-white dark:bg-[#13161F] border ${
                  exitingCard.isActive
                    ? 'border-[var(--accent-border)] shadow-[0_24px_54px_rgba(15,23,42,0.18)] dark:shadow-[0_24px_54px_rgba(0,0,0,0.65)]'
                    : 'border-zinc-200 dark:border-white/10 shadow-[0_20px_44px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_44px_rgba(0,0,0,0.55)]'
                } flex flex-col`}
              >
                {renderCardBody(exitingCard.track, false, exitingCard.isActive)}
              </div>
            )}
          </div>
        </div>

        {/* Deck Navigation Strip */}
        <div className="w-full max-w-[380px] sm:max-w-[420px] flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={handlePrevCard}
            disabled={tracks.length <= 1}
            className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 disabled:opacity-40 text-zinc-700 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            aria-label="Previous song card"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev Card</span>
          </button>

          <button
            type="button"
            onClick={handleRandomCard}
            disabled={tracks.length <= 1}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 disabled:opacity-40 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap"
            aria-label="Deal random card"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Draw</span>
          </button>

          <button
            type="button"
            onClick={handleNextCard}
            disabled={tracks.length <= 1}
            className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 disabled:opacity-40 text-zinc-700 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            aria-label="Next song card"
          >
            <span>Next Card</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-500 text-center">
          Swipe card left or right to browse your deck
        </p>
      </div>

      {/* Deck Stack Quick-Jump Column / Strip */}
      <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111318]/80 border border-zinc-200 dark:border-white/[0.07] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Deck Stack</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
              Card {safeIndex + 1} of {tracks.length}
            </p>
          </div>
          {activePlayingIndex >= 0 && activePlayingIndex !== safeIndex && (
            <button
              type="button"
              onClick={() => commitCardTransition(activePlayingIndex)}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-xs font-medium text-[var(--accent-soft)] hover:brightness-110 transition-colors whitespace-nowrap"
            >
              Jump to Playing
            </button>
          )}
        </div>

        <DeckStackList
          tracks={tracks}
          safeIndex={safeIndex}
          currentTrackId={currentTrackId}
          onSelectCard={handleSelectStackCard}
        />
      </div>
    </div>
  );
};
