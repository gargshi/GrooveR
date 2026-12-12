import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  ChevronDown,
  Clock,
  Cpu,
  Gauge,
  Info,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  Mic2,
  Monitor,
  Moon,
  MoveHorizontal,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Type,
  X,
  Zap,
} from 'lucide-react';
import {
  BUTTON_COLOR_PRESETS,
  FONT_PRESETS,
  SWIPE_SPEED_PRESETS,
  UI_SCALE_PRESETS,
} from '../lib/fonts';
import {
  ArtistsDisplayMode,
  ButtonColorScheme,
  ColorMode,
  FontOption,
  PauseStandbyTimeoutMinutes,
  SongsDisplayMode,
  SwipeSpeedOption,
  UiScaleOption,
  UiTheme,
} from '../types/music';

interface SettingsModalProps {
  isOpen: boolean;
  fontFamily: FontOption;
  uiScale: UiScaleOption;
  lockscreenWidget: boolean;
  shuffleRepeatPlayed: boolean;
  songsDisplayMode: SongsDisplayMode;
  artistsDisplayMode: ArtistsDisplayMode;
  uiTheme: UiTheme;
  colorMode: ColorMode;
  buttonColorScheme: ButtonColorScheme;
  swipeSpeed: SwipeSpeedOption;
  playbackRate: number;
  activeTrackBitrateKbps?: number;
  artistCount: number;
  missingArtistPhotoCount: number;
  cachedArtistPhotoCount: number;
  isFetchingArtistPhotos: boolean;
  artistPhotoProgressText: string | null;
  onSelectFont: (font: FontOption) => void;
  onSelectUiScale: (scale: UiScaleOption) => void;
  onToggleLockscreenWidget: (enabled: boolean) => void;
  onToggleShuffleRepeatPlayed: (enabled: boolean) => void;
  onSelectSongsDisplayMode: (mode: SongsDisplayMode) => void;
  onSelectArtistsDisplayMode: (mode: ArtistsDisplayMode) => void;
  onSelectUiTheme: (theme: UiTheme) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onSelectButtonColorScheme: (scheme: ButtonColorScheme) => void;
  onSelectSwipeSpeed: (speed: SwipeSpeedOption) => void;
  onChangePlaybackRate: (rate: number) => void;
  reduceVisualEffects: boolean;
  onToggleReduceVisualEffects: (enabled: boolean) => void;
  hardwareAudioBypass: boolean;
  onToggleHardwareAudioBypass: (enabled: boolean) => void;
  pauseStandbyTimeoutMinutes: PauseStandbyTimeoutMinutes;
  onChangePauseStandbyTimeoutMinutes: (minutes: PauseStandbyTimeoutMinutes) => void;
  backgroundPlaybackWakeLock: boolean;
  onToggleBackgroundPlaybackWakeLock: (enabled: boolean) => void;
  preloadNextTrack: boolean;
  onTogglePreloadNextTrack: (enabled: boolean) => void;
  onFetchMissingArtistPhotos: () => void;
  onReverifyArtistPhotos: () => void;
  onCancelFetchArtistPhotos: () => void;
  onOpenEq: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  fontFamily,
  uiScale,
  lockscreenWidget,
  shuffleRepeatPlayed,
  songsDisplayMode,
  artistsDisplayMode,
  uiTheme,
  colorMode,
  buttonColorScheme,
  swipeSpeed,
  playbackRate,
  activeTrackBitrateKbps,
  artistCount,
  missingArtistPhotoCount,
  cachedArtistPhotoCount,
  isFetchingArtistPhotos,
  artistPhotoProgressText,
  onSelectFont,
  onSelectUiScale,
  onToggleLockscreenWidget,
  onToggleShuffleRepeatPlayed,
  onSelectSongsDisplayMode,
  onSelectArtistsDisplayMode,
  onSelectUiTheme,
  onSelectColorMode,
  onSelectButtonColorScheme,
  onSelectSwipeSpeed,
  onChangePlaybackRate,
  reduceVisualEffects,
  onToggleReduceVisualEffects,
  hardwareAudioBypass,
  onToggleHardwareAudioBypass,
  pauseStandbyTimeoutMinutes,
  onChangePauseStandbyTimeoutMinutes,
  backgroundPlaybackWakeLock,
  onToggleBackgroundPlaybackWakeLock,
  preloadNextTrack,
  onTogglePreloadNextTrack,
  onFetchMissingArtistPhotos,
  onReverifyArtistPhotos,
  onCancelFetchArtistPhotos,
  onOpenEq,
  onClose,
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const dragStartRef = useRef<{ y: number; time: number } | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDragY(0);
      setIsDragging(false);
      setIsClosing(false);
    }
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen]);

  const dismissAnimated = useCallback(() => {
    if (isClosing) return;
    setIsDragging(false);
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 180);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissAnimated();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, dismissAnimated]);

  if (!isOpen) return null;

  const handleHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    dragStartRef.current = { y: e.clientY, time: Date.now() };
    setIsDragging(true);
  };

  const handleHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !isDragging) return;
    const dy = e.clientY - dragStartRef.current.y;
    setDragY(dy > 0 ? dy : dy * 0.15);
  };

  const handleHandlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const dt = Math.max(1, Date.now() - dragStartRef.current.time);
    const dy = e.clientY - dragStartRef.current.y;
    const velocityY = dy / dt;

    dragStartRef.current = null;
    setIsDragging(false);

    if (dy > 85 || (velocityY > 0.45 && dy > 20)) {
      dismissAnimated();
    } else {
      setDragY(0);
    }
  };

  const baseBps = Math.max(32_000, (activeTrackBitrateKbps || 320) * 1000);
  const minBps = Math.round(baseBps * 0.5);
  const maxBps = Math.round(baseBps * 2.0);
  const stepBps = Math.max(1000, Math.round(baseBps * 0.01));
  const currentBps = Math.round(baseBps * playbackRate);

  const backdropOpacity = isClosing
    ? 0
    : Math.max(0.15, 0.75 * (1 - Math.max(0, dragY) / 380));

  const sheetTransform = isClosing
    ? 'translate3d(0, 100%, 0)'
    : `translate3d(0, ${Math.max(-12, dragY)}px, 0)`;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) dismissAnimated();
      }}
      style={{
        backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})`,
        transition: isDragging ? 'none' : 'background-color 180ms ease',
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="App Settings"
    >
      <div
        style={{
          transform: sheetTransform,
          opacity: isClosing ? 0 : 1,
          transition: isDragging
            ? 'none'
            : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease',
        }}
        className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-white/10 px-5 sm:px-6 pb-5 sm:pb-6 pt-0 shadow-2xl space-y-5 max-h-[88vh] overflow-y-auto pb-safe ${
          uiTheme === 'pivot' ? 'bg-white dark:bg-black' : 'bg-white dark:bg-[#12151C]'
        }`}
      >
        {/* Slide-to-dismiss top handle bar + header drag zone */}
        <div
          onPointerDown={handleHandlePointerDown}
          onPointerMove={handleHandlePointerMove}
          onPointerUp={handleHandlePointerEnd}
          onPointerCancel={handleHandlePointerEnd}
          className={`sticky top-0 z-10 -mx-5 sm:-mx-6 px-5 sm:px-6 pt-3 pb-2 touch-none select-none cursor-grab active:cursor-grabbing border-b border-zinc-200 dark:border-white/[0.06] ${
            uiTheme === 'pivot' ? 'bg-white dark:bg-black' : 'bg-white dark:bg-[#12151C]'
          }`}
        >
          <div
            className="w-12 h-1.5 bg-zinc-400/80 dark:bg-white/85 rounded-full mx-auto mb-3 shadow-sm"
            aria-label="Slide down to close settings"
          />

          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-white">Settings</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Appearance, Theme, Speed, Typography & Lockscreen
              </p>
            </div>
            <button
              type="button"
              onClick={dismissAnimated}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
              aria-label="Close settings"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Appearance Mode (Light / Dark / System Radio Buttons) */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {colorMode === 'light' ? (
              <Sun className="w-4 h-4 text-[var(--accent-primary)]" />
            ) : colorMode === 'system' ? (
              <Monitor className="w-4 h-4 text-[var(--accent-primary)]" />
            ) : (
              <Moon className="w-4 h-4 text-[var(--accent-primary)]" />
            )}
            <span>Appearance Mode</span>
          </div>
          <div role="radiogroup" aria-label="Appearance Mode" className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'light', label: 'Light', sub: 'Daylight' },
                { id: 'dark', label: 'Dark', sub: 'OLED dark' },
                { id: 'system', label: 'System', sub: 'Follow OS' },
              ] as const
            ).map((opt) => {
              const selected = colorMode === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`min-h-[52px] px-3 py-2 rounded-xl flex items-center gap-2 border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                      : 'bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
                  }`}
                >
                  <input
                    type="radio"
                    name="modal-color-mode"
                    value={opt.id}
                    checked={selected}
                    onChange={() => onSelectColorMode(opt.id)}
                    className="w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight">{opt.label}</p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">{opt.sub}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Interface Theme Dropdown */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-ui-theme"
            className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Interface Theme</span>
          </label>
          <div className="relative">
            <select
              id="modal-ui-theme"
              value={uiTheme}
              onChange={(e) => onSelectUiTheme(e.target.value as UiTheme)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
            >
              <option value="groover" className="bg-white dark:bg-[#111318]">
                GrooveR Modern — Rounded cards & bottom tabs
              </option>
              <option value="pivot" className="bg-white dark:bg-[#111318]">
                Metro Pivot — Swipe headers & A–Z tiles
              </option>
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Swipe Animation Speed Dropdown */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-swipe-speed"
            className="flex items-center justify-between gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <span className="flex items-center gap-2">
              <MoveHorizontal className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Swipe Animation Speed</span>
            </span>
            <span className="text-[11px] font-mono-nums text-[var(--accent-soft)]">
              {SWIPE_SPEED_PRESETS.find((p) => p.id === swipeSpeed)?.durationMs ?? 460} ms
            </span>
          </label>
          <div className="relative">
            <select
              id="modal-swipe-speed"
              value={swipeSpeed}
              onChange={(e) => onSelectSwipeSpeed(e.target.value as SwipeSpeedOption)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
            >
              {SWIPE_SPEED_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                  {preset.label} — {preset.description}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Button Color Scheme Dropdown */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-button-scheme"
            className="flex items-center justify-between gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <span className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Button Color Scheme</span>
            </span>
            <span
              className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 shrink-0"
              style={{
                backgroundColor:
                  BUTTON_COLOR_PRESETS.find((p) => p.id === buttonColorScheme)?.primary ?? '#2E8BFF',
              }}
              aria-hidden="true"
            />
          </label>
          <div className="relative">
            <select
              id="modal-button-scheme"
              value={buttonColorScheme}
              onChange={(e) => onSelectButtonColorScheme(e.target.value as ButtonColorScheme)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
            >
              {BUTTON_COLOR_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                  {preset.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Songs Screen Display Dropdown */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-songs-display"
            className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <Layers className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Songs Screen Display</span>
          </label>
          <div className="relative">
            <select
              id="modal-songs-display"
              value={songsDisplayMode}
              onChange={(e) => onSelectSongsDisplayMode(e.target.value as SongsDisplayMode)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
            >
              <option value="list" className="bg-white dark:bg-[#111318]">
                Song List — Compact rows
              </option>
              <option value="deck" className="bg-white dark:bg-[#111318]">
                Deck of Cards — Swipeable stack
              </option>
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Artists Page Layout Toggle (List vs Grid) */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Mic2 className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Artists Layout</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {artistsDisplayMode === 'grid'
                  ? 'Displaying artists as portrait grid tiles'
                  : 'Displaying artists as a compact list (default)'}
              </p>
            </div>
          </div>
          <div
            role="radiogroup"
            aria-label="Artists layout mode"
            className={`inline-flex items-center p-1 border shrink-0 ${
              uiTheme === 'pivot'
                ? 'rounded-none bg-white dark:bg-black border-zinc-300 dark:border-white/20'
                : 'rounded-xl bg-white dark:bg-[#12151C] border-zinc-200 dark:border-white/[0.08]'
            }`}
          >
            <button
              type="button"
              role="radio"
              aria-checked={artistsDisplayMode === 'list'}
              onClick={() => onSelectArtistsDisplayMode('list')}
              className={`min-h-[38px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                uiTheme === 'pivot' ? 'rounded-none' : 'rounded-lg'
              } ${
                artistsDisplayMode === 'list'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={artistsDisplayMode === 'grid'}
              onClick={() => onSelectArtistsDisplayMode('grid')}
              className={`min-h-[38px] px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                uiTheme === 'pivot' ? 'rounded-none' : 'rounded-lg'
              } ${
                artistsDisplayMode === 'grid'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
          </div>
        </div>

        {/* Artist Photos Library Controls */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] space-y-3">
          <div className="flex items-start gap-3 min-w-0">
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Artist Photos</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {isFetchingArtistPhotos && artistPhotoProgressText
                  ? artistPhotoProgressText
                  : artistCount === 0
                    ? 'Add music to your library to fetch artist portraits online'
                    : missingArtistPhotoCount > 0
                      ? `${cachedArtistPhotoCount} cached · ${missingArtistPhotoCount} missing portraits`
                      : `All ${cachedArtistPhotoCount} artist portraits cached`}
              </p>
            </div>
          </div>

          {artistCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {isFetchingArtistPhotos ? (
                <button
                  type="button"
                  onClick={onCancelFetchArtistPhotos}
                  className={`min-h-[38px] px-3.5 bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-2 whitespace-nowrap ${
                    uiTheme === 'pivot' ? 'rounded-none' : 'rounded-lg'
                  }`}
                >
                  <Square className="w-3 h-3 fill-current text-[var(--accent-primary)]" />
                  <span>Stop</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={missingArtistPhotoCount === 0}
                    onClick={onFetchMissingArtistPhotos}
                    className={`min-h-[38px] px-3 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      uiTheme === 'pivot' ? 'rounded-none' : 'rounded-lg'
                    } ${
                      missingArtistPhotoCount > 0
                        ? 'bg-white dark:bg-[#12151C] hover:bg-zinc-50 dark:hover:bg-white/[0.08] border-zinc-300 dark:border-white/15 text-zinc-900 dark:text-white'
                        : 'bg-white/60 dark:bg-[#12151C]/50 border-zinc-200 dark:border-white/[0.06] text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>
                      {missingArtistPhotoCount > 0
                        ? `Fetch Missing (${missingArtistPhotoCount})`
                        : 'All Cached'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={cachedArtistPhotoCount === 0}
                    onClick={onReverifyArtistPhotos}
                    className={`min-h-[38px] px-3 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      uiTheme === 'pivot' ? 'rounded-none' : 'rounded-lg'
                    } ${
                      cachedArtistPhotoCount > 0
                        ? 'bg-white dark:bg-[#12151C] hover:bg-zinc-50 dark:hover:bg-white/[0.08] border-zinc-300 dark:border-white/15 text-zinc-900 dark:text-white'
                        : 'bg-white/60 dark:bg-[#12151C]/50 border-zinc-200 dark:border-white/[0.06] text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>Re-verify All</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Global Song Speed (bits/sec) Setting Slider */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Gauge className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Global Song Speed</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono-nums text-[var(--accent-soft)]">
                {currentBps.toLocaleString()} bps · {playbackRate.toFixed(2)}×
              </span>
              {Math.abs(playbackRate - 1) > 0.005 && (
                <button
                  type="button"
                  onClick={() => onChangePlaybackRate(1)}
                  className="min-h-[28px] px-2 rounded-lg bg-black/[0.06] dark:bg-white/[0.06] hover:bg-black/[0.12] dark:hover:bg-white/[0.12] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors"
                  aria-label="Reset song speed to 1.00x"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative h-9 flex items-center">
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-2.5 rounded-full bg-zinc-300 dark:bg-[#2E3545] border border-zinc-400/40 dark:border-white/20 overflow-hidden pointer-events-none">
              <div
                className="h-full bg-[var(--accent-primary)] rounded-full"
                style={{
                  width: `${Math.min(100, Math.max(0, ((playbackRate - 0.5) / 1.5) * 100))}%`,
                }}
              />
            </div>
            <div
              className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-zinc-700/75 dark:bg-white/75 rounded-full pointer-events-none"
              style={{ left: '33.3333%' }}
              aria-hidden="true"
            />
            <input
              type="range"
              min={minBps}
              max={maxBps}
              step={stepBps}
              value={currentBps}
              onChange={(e) => onChangePlaybackRate(Number(e.target.value) / baseBps)}
              aria-label="Global song speed in bits per second"
              className="groover-range relative z-10 w-full h-9"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-nums text-zinc-500 dark:text-zinc-400">
            <span className="whitespace-nowrap">0.50× · {Math.round(minBps / 1000)}k</span>
            <span className="whitespace-nowrap">1.00× · {Math.round(baseBps / 1000)}k</span>
            <span className="whitespace-nowrap">2.00× · {Math.round(maxBps / 1000)}k</span>
          </div>
        </div>

        {/* UI Scaling Setting */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Maximize2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>UI Scaling</span>
            </div>
            <span className="text-xs font-mono-nums text-[var(--accent-soft)]">
              {Math.round(uiScale * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {UI_SCALE_PRESETS.map((preset) => {
              const selected = uiScale === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onSelectUiScale(preset.value)}
                  className={`min-h-[48px] px-2 py-2 rounded-xl flex flex-col items-center justify-center border transition-colors ${
                    selected
                      ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                      : 'bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
                  }`}
                >
                  <span className="text-xs font-semibold font-mono-nums">{preset.percentLabel}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Lockscreen Player Widget Toggle */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Smartphone className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Lockscreen Player Widget</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Standard OS MediaSession playback controls on lockscreen & earbuds
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={lockscreenWidget}
            onClick={() => onToggleLockscreenWidget(!lockscreenWidget)}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              lockscreenWidget ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
            }`}
            aria-label="Toggle lockscreen player widget"
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                lockscreenWidget ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Shuffle Repeat Played Tracks Toggle */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Shuffle className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Repeat Heard Songs in Shuffle</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {shuffleRepeatPlayed
                  ? 'Randomly picks from all tracks, allowing already heard songs to repeat'
                  : 'Plays every song in the shuffled list once before repeating'}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={shuffleRepeatPlayed}
            onClick={() => onToggleShuffleRepeatPlayed(!shuffleRepeatPlayed)}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              shuffleRepeatPlayed ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
            }`}
            aria-label="Toggle repeat heard songs in shuffle"
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                shuffleRepeatPlayed ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Battery & Performance */}
        <div className="p-3.5 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.07] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <BatteryCharging className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Battery &amp; Performance</span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/80 dark:border-white/[0.06]">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Keep Playback Awake While Locked
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Prevents Android from stopping music after 1–2 songs while locked and keeps headphone buttons working. Stops immediately when paused for zero standby drain.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={backgroundPlaybackWakeLock}
              onClick={() => onToggleBackgroundPlaybackWakeLock(!backgroundPlaybackWakeLock)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                backgroundPlaybackWakeLock ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
              }`}
              aria-label="Toggle keep playback awake while locked"
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  backgroundPlaybackWakeLock ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/80 dark:border-white/[0.06]">
            <div className="flex items-start gap-2.5 min-w-0">
              <Zap className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Seamless Next-Song Preload
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Prepares the next song in advance so tracks change instantly with the screen off, avoiding Android background pauses.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preloadNextTrack}
              onClick={() => onTogglePreloadNextTrack(!preloadNextTrack)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                preloadNextTrack ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
              }`}
              aria-label="Toggle seamless next-song preload"
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  preloadNextTrack ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="pt-2 border-t border-zinc-200/80 dark:border-white/[0.06] space-y-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Paused Lockscreen Standby
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Clears the lockscreen card after staying paused to save standby battery. Once cleared, headphone Play won&apos;t resume until you reopen GrooveR—use 15m/30m or Off for longer breaks.
                </p>
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Paused lockscreen standby timeout"
              className="grid grid-cols-4 gap-1.5"
            >
              {(
                [
                  { value: 0, label: 'Off' },
                  { value: 5, label: '5m' },
                  { value: 15, label: '15m' },
                  { value: 30, label: '30m' },
                ] as const
              ).map((opt) => {
                const selected = pauseStandbyTimeoutMinutes === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangePauseStandbyTimeoutMinutes(opt.value)}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold font-mono-nums border transition-colors ${
                      selected
                        ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                        : 'bg-white dark:bg-[#12151C] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/80 dark:border-white/[0.06]">
            <div className="flex items-start gap-2.5 min-w-0">
              <Cpu className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Hardware Audio Offload
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Uses your phone&apos;s low-power audio chip whenever Equalizer is Flat and Visualizer is closed—no sound quality loss.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hardwareAudioBypass}
              onClick={() => onToggleHardwareAudioBypass(!hardwareAudioBypass)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                hardwareAudioBypass ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
              }`}
              aria-label="Toggle hardware audio offload"
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  hardwareAudioBypass ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200/80 dark:border-white/[0.06]">
            <div className="flex items-start gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Reduce Glass Blur Effects
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Replaces live frosted-glass blur with solid panels to save graphics battery while scrolling.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reduceVisualEffects}
              onClick={() => onToggleReduceVisualEffects(!reduceVisualEffects)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                reduceVisualEffects ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
              }`}
              aria-label="Toggle reduce glass blur effects"
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  reduceVisualEffects ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="p-2.5 rounded-lg bg-white dark:bg-[#12151C] border border-zinc-200 dark:border-white/[0.06] flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
              <strong className="font-semibold text-zinc-900 dark:text-white">Still stopping while locked?</strong> In phone Settings → Apps → GrooveR → Battery usage, choose <strong className="font-semibold text-zinc-900 dark:text-white">Unrestricted / Allow background activity</strong>.
            </p>
          </div>
        </div>

        {/* Typography Dropdown */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-typography"
            className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <Type className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Typography</span>
          </label>
          <div className="relative">
            <select
              id="modal-typography"
              value={fontFamily}
              onChange={(e) => onSelectFont(e.target.value as FontOption)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
            >
              {FONT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                  {preset.label} — {preset.description}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Audio DSP Shortcut */}
        <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              dismissAnimated();
              onOpenEq();
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-zinc-100 dark:bg-white/[0.05] hover:bg-zinc-200 dark:hover:bg-white/[0.09] border border-zinc-200 dark:border-white/[0.08] text-sm font-medium text-zinc-900 dark:text-white flex items-center justify-between transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>5-Band Equalizer</span>
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">Open DSP</span>
          </button>
        </div>
      </div>
    </div>
  );
};
