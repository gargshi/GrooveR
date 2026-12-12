import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BatteryCharging,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Download,
  Folder,
  FolderPlus,
  Gauge,
  HardDrive,
  Headphones,
  Heart,
  Info,
  Layers,
  LayoutGrid,
  List,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Monitor,
  Moon,
  MoreHorizontal,
  MoveHorizontal,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { isLookupEligibleArtist, normalizeArtistKey } from '../lib/artistPhotoLookup';
import {
  BUTTON_COLOR_PRESETS,
  FONT_PRESETS,
  getSwipeDurationMs,
  SWIPE_SPEED_PRESETS,
  UI_SCALE_PRESETS,
} from '../lib/fonts';
import {
  buildArtistSummaries,
  formatBytes,
  formatDuration,
  isLosslessFormat,
  splitArtists,
} from '../lib/formatters';
import { describeSmartRules, resolvePlaylistTracks } from '../lib/smartPlaylists';
import {
  AlbumSummary,
  ArtistsDisplayMode,
  ArtistSummary,
  AutoScanInterval,
  ButtonColorScheme,
  ColorMode,
  FontOption,
  LibraryView,
  PauseStandbyTimeoutMinutes,
  Playlist,
  SongFilter,
  SongsDisplayMode,
  SortDirection,
  SortField,
  StorageEstimateInfo,
  SwipeSpeedOption,
  Track,
  UiScaleOption,
  UiTheme,
} from '../types/music';
import { CoverArt } from './CoverArt';
import { OfflineIndicator } from './OfflineIndicator';
import { PIVOT_TABS, PivotHeader } from './PivotHeader';
import { PWAInstallButton } from './PWAInstallButton';
import { SongDeckView } from './SongDeckView';
import { TrackRow } from './TrackRow';

const PIVOT_ALPHA_KEYS = [
  '#',
  'a', 'b', 'c', 'd', 'e', 'f', 'g',
  'h', 'i', 'j', 'k', 'l', 'm', 'n',
  'o', 'p', 'q', 'r', 's', 't', 'u',
  'v', 'w', 'x', 'y', 'z',
] as const;

function getGroupLetter(value: string): string {
  const cleaned = value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ch = cleaned.charAt(0).toUpperCase();
  return /^[A-Z]$/.test(ch) ? ch.toLowerCase() : '#';
}

function groupAlphabetically<T>(
  items: T[],
  getLabel: (item: T) => string
): Array<{ letter: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const letter = getGroupLetter(getLabel(item));
    const bucket = map.get(letter);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(letter, [item]);
    }
  }
  return Array.from(map.entries()).map(([letter, list]) => ({ letter, items: list }));
}

interface LibraryViewsProps {
  activeView: LibraryView;
  tracks: Track[];
  playlists: Playlist[];
  activePlaylistId: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  storageStats: StorageEstimateInfo;
  isImporting: boolean;
  importProgressText: string | null;
  onSelectView: (view: LibraryView) => void;
  onSelectPlaylist: (id: string | null) => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  scanFolderName: string | null;
  lastScanAt: number | null;
  autoScanIntervalMinutes: AutoScanInterval;
  scanOnStartup: boolean;
  onScanNow: () => void;
  onChangeAutoScanInterval: (interval: AutoScanInterval) => void;
  onToggleScanOnStartup: (enabled: boolean) => void;
  onClearScanFolder: () => void;
  onPlayTrackList: (list: Track[], startIndex: number) => void;
  onShuffleTrackList: (list: Track[]) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onCreatePlaylist: () => void;
  onOpenSmartPlaylistModal: (editing?: Playlist) => void;
  onRenamePlaylist: (playlist: Playlist) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onEditTrack: (track: Track) => void;
  onFetchTrackMetadata: (track: Track) => void;
  onDeleteTrack: (trackId: string) => void;
  artistPhotos: Record<string, string>;
  isFetchingArtistPhotos: boolean;
  artistPhotoProgressText: string | null;
  onFetchAllArtistPhotos: (artists: ArtistSummary[], refreshAll?: boolean) => void;
  onCancelFetchArtistPhotos: () => void;
  onEditArtistPhoto: (artist: ArtistSummary) => void;
  onExportManifest: () => void;
  onClearLibrary: () => Promise<void>;
  onOpenEq: () => void;
  onOpenSettings: () => void;
  fontFamily: FontOption;
  onSelectFont: (font: FontOption) => void;
  uiScale: UiScaleOption;
  onSelectUiScale: (scale: UiScaleOption) => void;
  lockscreenWidget: boolean;
  onToggleLockscreenWidget: (enabled: boolean) => void;
  shuffleRepeatPlayed: boolean;
  onToggleShuffleRepeatPlayed: (enabled: boolean) => void;
  songsDisplayMode: SongsDisplayMode;
  onSelectSongsDisplayMode: (mode: SongsDisplayMode) => void;
  artistsDisplayMode: ArtistsDisplayMode;
  onSelectArtistsDisplayMode: (mode: ArtistsDisplayMode) => void;
  uiTheme: UiTheme;
  onSelectUiTheme: (theme: UiTheme) => void;
  colorMode: ColorMode;
  onSelectColorMode: (mode: ColorMode) => void;
  buttonColorScheme: ButtonColorScheme;
  onSelectButtonColorScheme: (scheme: ButtonColorScheme) => void;
  swipeSpeed: SwipeSpeedOption;
  onSelectSwipeSpeed: (speed: SwipeSpeedOption) => void;
  playbackRate: number;
  activeTrackBitrateKbps?: number;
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
  onTogglePlay: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

export const LibraryViews: React.FC<LibraryViewsProps> = ({
  activeView,
  tracks,
  playlists,
  activePlaylistId,
  currentTrackId,
  isPlaying,
  storageStats,
  isImporting,
  importProgressText,
  onSelectView,
  onSelectPlaylist,
  onImportFiles,
  onImportFolder,
  scanFolderName,
  lastScanAt,
  autoScanIntervalMinutes,
  scanOnStartup,
  onScanNow,
  onChangeAutoScanInterval,
  onToggleScanOnStartup,
  onClearScanFolder,
  onPlayTrackList,
  onShuffleTrackList,
  onPlayNext,
  onAddToQueue,
  onToggleFavorite,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onCreatePlaylist,
  onOpenSmartPlaylistModal,
  onRenamePlaylist,
  onDeletePlaylist,
  onEditTrack,
  onFetchTrackMetadata,
  onDeleteTrack,
  artistPhotos,
  isFetchingArtistPhotos,
  artistPhotoProgressText,
  onFetchAllArtistPhotos,
  onCancelFetchArtistPhotos,
  onEditArtistPhoto,
  onExportManifest,
  onClearLibrary,
  onOpenEq,
  onOpenSettings,
  fontFamily,
  onSelectFont,
  uiScale,
  onSelectUiScale,
  lockscreenWidget,
  onToggleLockscreenWidget,
  shuffleRepeatPlayed,
  onToggleShuffleRepeatPlayed,
  songsDisplayMode,
  onSelectSongsDisplayMode,
  artistsDisplayMode,
  onSelectArtistsDisplayMode,
  uiTheme,
  onSelectUiTheme,
  colorMode,
  onSelectColorMode,
  buttonColorScheme,
  onSelectButtonColorScheme,
  swipeSpeed,
  onSelectSwipeSpeed,
  playbackRate,
  activeTrackBitrateKbps,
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
  onTogglePlay,
  backHandlerRef,
}) => {
  const isPivot = uiTheme === 'pivot';
  const swipeDurationMs = getSwipeDurationMs(swipeSpeed);
  const [searchQuery, setSearchQuery] = useState('');
  const [pivotSongsSearch, setPivotSongsSearch] = useState('');
  const [pivotAlbumsSearch, setPivotAlbumsSearch] = useState('');
  const [pivotPlaylistsSearch, setPivotPlaylistsSearch] = useState('');
  const [pivotArtistsSearch, setPivotArtistsSearch] = useState('');
  const [songFilter, setSongFilter] = useState<SongFilter>('all');
  const [sortField, setSortField] = useState<SortField>('addedAt');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [selectedSmartMix, setSelectedSmartMix] = useState<'recent' | 'most-played' | 'favorites' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [infoStatusMsg, setInfoStatusMsg] = useState<string | null>(null);
  const [artistPhotoMenuOpen, setArtistPhotoMenuOpen] = useState(false);
  const artistPhotoMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeView !== 'artists' || isFetchingArtistPhotos || selectedArtistName !== null) {
      setArtistPhotoMenuOpen(false);
    }
  }, [activeView, isFetchingArtistPhotos, selectedArtistName]);

  useEffect(() => {
    if (!artistPhotoMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (artistPhotoMenuRef.current && !artistPhotoMenuRef.current.contains(e.target as Node)) {
        setArtistPhotoMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArtistPhotoMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [artistPhotoMenuOpen]);

  // Metro Pivot horizontal swipe & quick-jump state
  const [pivotSwipeX, setPivotSwipeX] = useState(0);
  const [isPivotSwiping, setIsPivotSwiping] = useState(false);
  const [pivotSettlingSide, setPivotSettlingSide] = useState<'prev' | 'next' | null>(null);
  const [pivotCommitState, setPivotCommitState] = useState<{
    direction: 1 | -1;
    targetView: LibraryView;
  } | null>(null);
  const [skipHeaderSlide, setSkipHeaderSlide] = useState(false);
  const [pivotContainerWidth, setPivotContainerWidth] = useState(390);
  const [pivotJumpOpen, setPivotJumpOpen] = useState<'albums' | 'songs' | 'artists' | null>(null);
  const pivotSectionRef = useRef<HTMLDivElement | null>(null);
  const pivotTapEnterRef = useRef<HTMLDivElement | null>(null);
  const pivotSuppressClickRef = useRef(false);
  const pivotCommitTimerRef = useRef<number | null>(null);
  const pivotSettleTimerRef = useRef<number | null>(null);
  const commitJustCompletedRef = useRef(false);
  const prevPivotViewRef = useRef<LibraryView>(activeView);
  const pivotDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    minDragX: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);
  const pivotContainerWidthRef = useRef(pivotContainerWidth);
  const swipeDurationMsRef = useRef(swipeDurationMs);
  pivotContainerWidthRef.current = pivotContainerWidth;
  swipeDurationMsRef.current = swipeDurationMs;

  const prevSelectedArtistRef = useRef<string | null>(null);
  const savedArtistsScrollTopRef = useRef<number | null>(null);
  const lastSelectedArtistNameRef = useRef<string | null>(null);

  const handleSelectArtist = useCallback((artistName: string) => {
    const mainEl = pivotSectionRef.current?.closest('main');
    savedArtistsScrollTopRef.current = mainEl ? mainEl.scrollTop : null;
    lastSelectedArtistNameRef.current = artistName;
    setSelectedArtistName(artistName);
  }, []);

  const resetDrilldowns = useCallback(() => {
    setSelectedAlbumKey(null);
    setSelectedArtistName(null);
    setSelectedSmartMix(null);
    if (activePlaylistId !== null) {
      onSelectPlaylist(null);
    }
  }, [activePlaylistId, onSelectPlaylist]);

  useEffect(() => {
    if (!isPivot || !pivotSectionRef.current || typeof ResizeObserver === 'undefined') return;
    const el = pivotSectionRef.current;
    setPivotContainerWidth(el.clientWidth || 390);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setPivotContainerWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPivot]);

  // Cleanup pending swipe timers on unmount
  useEffect(() => {
    return () => {
      if (pivotCommitTimerRef.current !== null) {
        window.clearTimeout(pivotCommitTimerRef.current);
      }
      if (pivotSettleTimerRef.current !== null) {
        window.clearTimeout(pivotSettleTimerRef.current);
      }
    };
  }, []);

  // Reset jump overlay & transient swipe state when switching views or theme
  useEffect(() => {
    if (pivotCommitTimerRef.current !== null) {
      window.clearTimeout(pivotCommitTimerRef.current);
      pivotCommitTimerRef.current = null;
    }
    if (pivotSettleTimerRef.current !== null) {
      window.clearTimeout(pivotSettleTimerRef.current);
      pivotSettleTimerRef.current = null;
    }
    setPivotCommitState(null);
    setPivotSettlingSide(null);
    setPivotSwipeX(0);
    setIsPivotSwiping(false);
    setPivotJumpOpen(null);
    if (activeView !== 'artists') {
      savedArtistsScrollTopRef.current = null;
      lastSelectedArtistNameRef.current = null;
    }
  }, [activeView, uiTheme]);

  // Smooth slide-in animation ONLY when switching Metro Pivot tabs via header tap, wheel, or nav bar
  useLayoutEffect(() => {
    const prevView = prevPivotViewRef.current;
    prevPivotViewRef.current = activeView;

    const pane = pivotTapEnterRef.current;
    if (pane) {
      pane.style.transition = '';
      pane.style.transform = '';
      pane.style.opacity = '';
    }

    if (!isPivot || prevView === activeView) return;

    const mainEl = pivotSectionRef.current?.closest('main');
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTop = 0;
    }

    if (commitJustCompletedRef.current) {
      commitJustCompletedRef.current = false;
      return;
    }
    if (!pane) return;

    const prevIdx = Math.max(0, PIVOT_TABS.findIndex((t) => t.id === prevView));
    const nextIdx = Math.max(0, PIVOT_TABS.findIndex((t) => t.id === activeView));
    const total = PIVOT_TABS.length;
    const forwardDist = (nextIdx - prevIdx + total) % total;
    const backwardDist = (prevIdx - nextIdx + total) % total;
    const enterSign = forwardDist <= backwardDist ? 1 : -1;
    const distance = Math.min(132, Math.max(72, pivotContainerWidthRef.current * 0.32));
    const duration = swipeDurationMsRef.current;

    if (typeof pane.animate === 'function') {
      const anim = pane.animate(
        [
          { transform: `translate3d(${enterSign * distance}px, 0, 0)`, opacity: 0.65 },
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
        ],
        {
          duration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'none',
          composite: 'replace',
        }
      );
      return () => {
        anim.cancel();
      };
    }
  }, [activeView, isPivot]);

  // Keep scroll at top when opening an artist subpage, and restore back to that artist when returning
  useLayoutEffect(() => {
    const prevArtist = prevSelectedArtistRef.current;
    prevSelectedArtistRef.current = selectedArtistName;

    const mainEl = pivotSectionRef.current?.closest('main');
    if (prevArtist === null && selectedArtistName !== null) {
      if (mainEl) {
        mainEl.scrollTop = 0;
      }
      return;
    }

    if (prevArtist !== null && selectedArtistName === null && activeView === 'artists') {
      const targetName = lastSelectedArtistNameRef.current ?? prevArtist;
      const savedTop = savedArtistsScrollTopRef.current;
      savedArtistsScrollTopRef.current = null;
      lastSelectedArtistNameRef.current = null;

      if (mainEl && savedTop !== null) {
        mainEl.scrollTop = savedTop;
      }

      const targetKey = normalizeArtistKey(targetName);
      const scopeEl = pivotTapEnterRef.current ?? pivotSectionRef.current;
      const artistEl = scopeEl
        ? Array.from(scopeEl.querySelectorAll<HTMLElement>('[data-artist-item]')).find(
            (el) => el.dataset.artistItem === targetKey
          )
        : undefined;

      if (artistEl) {
        if (!mainEl || savedTop === null) {
          artistEl.scrollIntoView({ block: 'center', behavior: 'auto' });
        } else {
          const containerRect = mainEl.getBoundingClientRect();
          const elRect = artistEl.getBoundingClientRect();
          const topMargin = isPivot ? 108 : 16;
          const bottomMargin = 96;
          if (
            elRect.top < containerRect.top + topMargin ||
            elRect.bottom > containerRect.bottom - bottomMargin
          ) {
            artistEl.scrollIntoView({ block: 'center', behavior: 'auto' });
          }
        }
      }
    }
  }, [selectedArtistName, activeView, isPivot]);

  const activeSongsQuery = isPivot ? pivotSongsSearch : searchQuery;
  const activeAlbumsQuery = isPivot ? pivotAlbumsSearch : searchQuery;
  const activeArtistsQuery = isPivot ? pivotArtistsSearch : searchQuery;
  const activePlaylistsQuery = isPivot ? pivotPlaylistsSearch : '';

  const filteredSongs = useMemo(() => {
    const q = activeSongsQuery.trim().toLowerCase();
    let list = tracks.filter((t) => {
      if (songFilter === 'favorites' && !t.isFavorite) return false;
      if (songFilter === 'lossless' && !isLosslessFormat(t.format)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortField === 'artist') cmp = a.artist.localeCompare(b.artist);
      else if (sortField === 'album') cmp = a.album.localeCompare(b.album);
      else if (sortField === 'duration') cmp = a.duration - b.duration;
      else if (sortField === 'playCount') cmp = a.playCount - b.playCount;
      else cmp = a.addedAt - b.addedAt;
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [tracks, activeSongsQuery, songFilter, sortField, sortDir]);

  const albums = useMemo<AlbumSummary[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        album: string;
        year: string;
        coverArt?: string;
        tracks: Track[];
        totalDuration: number;
        totalSize: number;
        albumArtists: string[];
        albumArtistKeys: Set<string>;
        trackArtists: string[];
        trackArtistKeys: Set<string>;
      }
    >();
    const q = activeAlbumsQuery.trim().toLowerCase();

    for (const trk of tracks) {
      const albumTitle = (trk.album || 'Local Collection').trim() || 'Local Collection';
      const key = albumTitle.toLowerCase();
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          album: albumTitle,
          year: trk.year || '',
          coverArt: trk.coverArt,
          tracks: [],
          totalDuration: 0,
          totalSize: 0,
          albumArtists: [],
          albumArtistKeys: new Set<string>(),
          trackArtists: [],
          trackArtistKeys: new Set<string>(),
        };
        map.set(key, entry);
      }

      if (!entry.tracks.some((t) => t.id === trk.id)) {
        entry.tracks.push(trk);
        entry.totalDuration += trk.duration;
        entry.totalSize += trk.fileSize;
        if (!entry.coverArt && trk.coverArt) entry.coverArt = trk.coverArt;
        if (!entry.year && trk.year) entry.year = trk.year;
      }

      for (const name of splitArtists(trk.albumArtist)) {
        const lower = name.toLowerCase();
        if (lower === 'various artists') continue;
        if (!entry.albumArtistKeys.has(lower)) {
          entry.albumArtistKeys.add(lower);
          entry.albumArtists.push(name);
        }
      }

      for (const name of splitArtists(trk.artist)) {
        const lower = name.toLowerCase();
        if (!entry.trackArtistKeys.has(lower)) {
          entry.trackArtistKeys.add(lower);
          entry.trackArtists.push(name);
        }
      }
    }

    const list: AlbumSummary[] = Array.from(map.values()).map((entry) => {
      let displayArtist = 'Unknown Artist';
      if (entry.albumArtists.length > 0 && entry.albumArtists.length <= 3) {
        displayArtist = entry.albumArtists.join(', ');
      } else if (entry.trackArtists.length > 0 && entry.trackArtists.length <= 3) {
        displayArtist = entry.trackArtists.join(', ');
      } else if (entry.albumArtists.length > 3 || entry.trackArtists.length > 3) {
        displayArtist = 'Various Artists';
      }

      return {
        key: entry.key,
        album: entry.album,
        albumArtist: displayArtist,
        year: entry.year,
        coverArt: entry.coverArt,
        tracks: [...entry.tracks].sort(
          (x, y) =>
            (x.trackNumber || 999) - (y.trackNumber || 999) ||
            x.title.localeCompare(y.title)
        ),
        totalDuration: entry.totalDuration,
        totalSize: entry.totalSize,
      };
    });

    return list
      .filter(
        (a) =>
          !q ||
          a.album.toLowerCase().includes(q) ||
          a.albumArtist.toLowerCase().includes(q) ||
          a.tracks.some((t) => t.artist.toLowerCase().includes(q))
      )
      .sort((a, b) => a.album.localeCompare(b.album));
  }, [tracks, activeAlbumsQuery]);

  const allArtists = useMemo<ArtistSummary[]>(() => buildArtistSummaries(tracks), [tracks]);

  const artists = useMemo<ArtistSummary[]>(() => {
    const q = activeArtistsQuery.trim().toLowerCase();
    return q ? allArtists.filter((a) => a.name.toLowerCase().includes(q)) : allArtists;
  }, [allArtists, activeArtistsQuery]);

  const filteredPlaylists = useMemo(() => {
    const q = activePlaylistsQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((pl) => {
      const smartDesc = pl.isSmart && pl.smartRules ? describeSmartRules(pl.smartRules) : '';
      return (
        pl.name.toLowerCase().includes(q) ||
        (pl.description || '').toLowerCase().includes(q) ||
        smartDesc.toLowerCase().includes(q)
      );
    });
  }, [playlists, activePlaylistsQuery]);

  const missingArtistPhotoCount = useMemo(
    () =>
      artists.filter(
        (a) => isLookupEligibleArtist(a.name) && !artistPhotos[normalizeArtistKey(a.name)]
      ).length,
    [artists, artistPhotos]
  );

  const cachedArtistPhotoCount = useMemo(
    () =>
      artists.filter(
        (a) => isLookupEligibleArtist(a.name) && Boolean(artistPhotos[normalizeArtistKey(a.name)])
      ).length,
    [artists, artistPhotos]
  );

  const allMissingArtistPhotoCount = useMemo(
    () =>
      allArtists.filter(
        (a) => isLookupEligibleArtist(a.name) && !artistPhotos[normalizeArtistKey(a.name)]
      ).length,
    [allArtists, artistPhotos]
  );

  const allCachedArtistPhotoCount = useMemo(
    () =>
      allArtists.filter(
        (a) => isLookupEligibleArtist(a.name) && Boolean(artistPhotos[normalizeArtistKey(a.name)])
      ).length,
    [allArtists, artistPhotos]
  );

  const formatBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; bytes: number }>();
    for (const t of tracks) {
      const cur = map.get(t.format) ?? { count: 0, bytes: 0 };
      cur.count += 1;
      cur.bytes += t.fileSize;
      map.set(t.format, cur);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].bytes - a[1].bytes);
  }, [tracks]);

  const activeAlbum = albums.find((a) => a.key === selectedAlbumKey) ?? null;
  const activeArtist = artists.find((a) => a.name === selectedArtistName) ?? null;
  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? null;

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (pivotJumpOpen !== null) {
        setPivotJumpOpen(null);
        return true;
      }
      if (activeView === 'albums' && activeAlbum) {
        setSelectedAlbumKey(null);
        return true;
      }
      if (activeView === 'artists' && activeArtist) {
        setSelectedArtistName(null);
        return true;
      }
      if (activeView === 'playlists' && activePlaylist) {
        onSelectPlaylist(null);
        return true;
      }
      if (activeView === 'playlists' && selectedSmartMix !== null) {
        setSelectedSmartMix(null);
        return true;
      }
      if (isPivot) {
        if (activeView === 'albums' && pivotAlbumsSearch) {
          setPivotAlbumsSearch('');
          return true;
        }
        if (activeView === 'songs' && pivotSongsSearch) {
          setPivotSongsSearch('');
          return true;
        }
        if (activeView === 'playlists' && pivotPlaylistsSearch) {
          setPivotPlaylistsSearch('');
          return true;
        }
        if (activeView === 'artists' && pivotArtistsSearch) {
          setPivotArtistsSearch('');
          return true;
        }
      }
      if (activeView === 'offline' && confirmClear) {
        setConfirmClear(false);
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) {
        backHandlerRef.current = null;
      }
    };
  }, [
    backHandlerRef,
    pivotJumpOpen,
    isPivot,
    pivotAlbumsSearch,
    pivotSongsSearch,
    pivotPlaylistsSearch,
    pivotArtistsSearch,
    activeView,
    activeAlbum,
    activeArtist,
    activePlaylist,
    selectedSmartMix,
    confirmClear,
    onSelectPlaylist,
  ]);

  const smartMixTracks = useMemo(() => {
    if (selectedSmartMix === 'favorites') {
      return tracks.filter((t) => t.isFavorite);
    }
    if (selectedSmartMix === 'most-played') {
      return [...tracks].sort((a, b) => b.playCount - a.playCount).slice(0, 25);
    }
    if (selectedSmartMix === 'recent') {
      return [...tracks].sort((a, b) => b.addedAt - a.addedAt).slice(0, 25);
    }
    return [];
  }, [selectedSmartMix, tracks]);

  const pivotAlbumGroups = useMemo(
    () => groupAlphabetically(albums, (alb) => alb.album),
    [albums]
  );

  const pivotArtistGroups = useMemo(
    () => groupAlphabetically(artists, (art) => art.name),
    [artists]
  );

  const isAlphaSortedSongs =
    sortField === 'title' || sortField === 'artist' || sortField === 'album';

  const pivotSongGroups = useMemo(() => {
    if (!isAlphaSortedSongs) return [];
    return groupAlphabetically(filteredSongs, (trk) => {
      if (sortField === 'artist') return trk.artist;
      if (sortField === 'album') return trk.album;
      return trk.title;
    });
  }, [filteredSongs, isAlphaSortedSongs, sortField]);

  const pivotJumpLetters = useMemo(() => {
    if (pivotJumpOpen === 'albums') {
      return new Set(pivotAlbumGroups.map((g) => g.letter));
    }
    if (pivotJumpOpen === 'artists') {
      return new Set(pivotArtistGroups.map((g) => g.letter));
    }
    if (pivotJumpOpen === 'songs') {
      return new Set(pivotSongGroups.map((g) => g.letter));
    }
    return new Set<string>();
  }, [pivotJumpOpen, pivotAlbumGroups, pivotArtistGroups, pivotSongGroups]);

  const isInDrilldown = Boolean(
    activeAlbum || activeArtist || activePlaylist || selectedSmartMix
  );

  const handlePivotPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isPivot || pivotJumpOpen || Boolean(pivotCommitState)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, select, textarea, option, [data-no-pivot-swipe="true"]'
        )
      ) {
        return;
      }
      if (pivotSettleTimerRef.current !== null) {
        window.clearTimeout(pivotSettleTimerRef.current);
        pivotSettleTimerRef.current = null;
        setPivotSettlingSide(null);
      }
      const startedInHeader = Boolean(target?.closest('header'));
      pivotDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        minDragX: startedInHeader ? 22 : 14,
        locked: 'none',
      };
    },
    [isPivot, pivotJumpOpen, pivotCommitState]
  );

  const handlePivotPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = pivotDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      const deltaX = e.clientX - drag.startX;
      const deltaY = e.clientY - drag.startY;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (drag.locked === 'none') {
        if (absX < drag.minDragX && absY < 14) return;
        if (absY > absX * 1.1) {
          drag.locked = 'vertical';
          return;
        }
        drag.locked = 'horizontal';
        setIsPivotSwiping(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
      }

      if (drag.locked === 'horizontal') {
        const maxOffset = Math.max(240, pivotContainerWidth);
        setPivotSwipeX(Math.max(-maxOffset, Math.min(maxOffset, deltaX)));
      }
    },
    [pivotContainerWidth]
  );

  const cancelPivotSwipe = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = pivotDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (drag.locked === 'horizontal' && pivotSwipeX !== 0) {
        setPivotSettlingSide(pivotSwipeX < 0 ? 'next' : 'prev');
        pivotSettleTimerRef.current = window.setTimeout(() => {
          setPivotSettlingSide(null);
          pivotSettleTimerRef.current = null;
        }, swipeDurationMs + 10);
      }
      pivotDragRef.current = null;
      setPivotSwipeX(0);
      setIsPivotSwiping(false);
    },
    [pivotSwipeX, swipeDurationMs]
  );

  const finishPivotSwipe = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = pivotDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      const deltaX = e.clientX - drag.startX;
      const dt = Math.max(16, performance.now() - drag.startTime);
      const velocityX = deltaX / dt;
      pivotDragRef.current = null;

      if (drag.locked !== 'horizontal') {
        setPivotSwipeX(0);
        setIsPivotSwiping(false);
        return;
      }

      pivotSuppressClickRef.current = true;
      window.setTimeout(() => {
        pivotSuppressClickRef.current = false;
      }, 150);

      const threshold = Math.min(82, Math.max(48, pivotContainerWidth * 0.18));
      const shouldCommit =
        Math.abs(deltaX) > threshold || Math.abs(velocityX) > 0.34;

      if (shouldCommit && deltaX !== 0) {
        const currentPivotIdx = Math.max(
          0,
          PIVOT_TABS.findIndex((t) => t.id === activeView)
        );
        const step: 1 | -1 = deltaX < 0 ? 1 : -1;
        const nextIdx =
          (currentPivotIdx + step + PIVOT_TABS.length) % PIVOT_TABS.length;
        const targetView = PIVOT_TABS[nextIdx].id;
        const settleSide: 'next' | 'prev' = step === 1 ? 'next' : 'prev';
        const slideTargetX = step === 1 ? -pivotContainerWidth : pivotContainerWidth;

        setPivotCommitState({ direction: step, targetView });
        setPivotSettlingSide(settleSide);
        setIsPivotSwiping(false);
        setPivotSwipeX(slideTargetX);

        pivotCommitTimerRef.current = window.setTimeout(() => {
          pivotCommitTimerRef.current = null;
          commitJustCompletedRef.current = true;
          setSkipHeaderSlide(true);
          setPivotCommitState(null);
          setPivotSettlingSide(null);
          setPivotSwipeX(0);
          resetDrilldowns();
          onSelectView(targetView);
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => setSkipHeaderSlide(false));
          });
        }, swipeDurationMs + 10);
        return;
      }

      // Snap back smoothly to resting center
      if (deltaX !== 0) {
        setPivotSettlingSide(deltaX < 0 ? 'next' : 'prev');
        pivotSettleTimerRef.current = window.setTimeout(() => {
          setPivotSettlingSide(null);
          pivotSettleTimerRef.current = null;
        }, swipeDurationMs + 10);
      }
      setPivotSwipeX(0);
      setIsPivotSwiping(false);
    },
    [activeView, onSelectView, pivotContainerWidth, resetDrilldowns, swipeDurationMs]
  );

  const handleJumpToLetter = useCallback(
    (letter: string) => {
      const scope = pivotJumpOpen;
      setPivotJumpOpen(null);
      if (!scope) return;
      window.requestAnimationFrame(() => {
        const targetEl = document.getElementById(`pivot-group-${scope}-${letter}`);
        targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    },
    [pivotJumpOpen]
  );

  // Empty Library Onboarding Hero
  if (tracks.length === 0 && activeView !== 'offline' && activeView !== 'settings' && activeView !== 'info') {
    return (
      <div
        ref={pivotSectionRef}
        onPointerDown={handlePivotPointerDown}
        onPointerMove={handlePivotPointerMove}
        onPointerUp={finishPivotSwipe}
        onPointerCancel={cancelPivotSwipe}
        onClickCapture={(e) => {
          if (pivotSuppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`px-4 sm:px-8 max-w-5xl mx-auto space-y-6 overflow-x-clip ${
          isPivot ? 'pt-0 pb-5 touch-pan-y select-none' : 'py-5'
        }`}
      >
        {isPivot ? (
          <PivotHeader
            activeView={activeView}
            swipeOffsetX={pivotSwipeX}
            isSwiping={isPivotSwiping}
            containerWidth={pivotContainerWidth}
            isInDrilldown={isInDrilldown}
            skipHeaderSlide={skipHeaderSlide}
            swipeDurationMs={swipeDurationMs}
            onSelectView={(v) => {
              resetDrilldowns();
              onSelectView(v);
            }}
            onResetDrilldown={resetDrilldowns}
          />
        ) : (
          <div className="flex items-center justify-between gap-4 lg:hidden">
            <span className="font-display text-xl font-bold text-zinc-900 dark:text-white">GrooveR</span>
            <div className="flex items-center gap-1.5">
              <OfflineIndicator />
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => onSelectView('info')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.05] dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
                aria-label="App info"
              >
                <Info className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.05] dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
                aria-label="Open settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <section
          className={`relative overflow-hidden border ${
            isPivot
              ? 'rounded-none border-zinc-200 dark:border-white/15 bg-white dark:bg-black'
              : 'rounded-3xl border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111318]'
          }`}
        >
          <div className="relative h-56 sm:h-72 w-full overflow-hidden">
            <img
              src="/src/assets/images/empty_library_backdrop_1795158173389.jpg"
              alt="High-fidelity dark studio turntable and planar headphones"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div
              className={`absolute inset-0 bg-gradient-to-t ${
                isPivot
                  ? 'from-white via-white/80 dark:from-black dark:via-black/70'
                  : 'from-white via-white/75 dark:from-[#111318] dark:via-[#111318]/65'
              } to-transparent`}
            />
          </div>

          <div className="px-6 sm:px-10 pb-8 -mt-12 relative z-10 space-y-5">
            <div className="space-y-2 max-w-2xl">
              <h1 className="font-display text-2xl sm:text-4xl font-bold text-zinc-900 dark:text-white tracking-tight text-balance">
                Your offline OnePlus 15R music vault
              </h1>
              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Import local MP3, FLAC, M4A, WAV, or OGG tracks directly onto your device. Artwork, ID3 tags, 5-band EQ, and playlists work 100% offline.
              </p>
            </div>

            {isImporting && importProgressText && (
              <p className="text-xs font-mono-nums text-[var(--accent-soft)]">{importProgressText}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onImportFiles}
                disabled={isImporting}
                className={`min-h-[48px] px-5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Import Music Files</span>
              </button>

              <button
                type="button"
                onClick={onImportFolder}
                disabled={isImporting}
                className={`min-h-[48px] px-5 bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.1] border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <FolderPlus className="w-4 h-4 shrink-0 text-zinc-600 dark:text-zinc-300" />
                <span>Scan Music Folder</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const activePivotIdx = Math.max(
    0,
    PIVOT_TABS.findIndex((t) => t.id === activeView)
  );
  const previewSide: 'prev' | 'next' | null =
    pivotSwipeX < 0
      ? 'next'
      : pivotSwipeX > 0
      ? 'prev'
      : pivotSettlingSide;
  const previewViewId: LibraryView | null = !isPivot
    ? null
    : pivotCommitState?.targetView ??
      (previewSide === 'next'
        ? PIVOT_TABS[(activePivotIdx + 1) % PIVOT_TABS.length].id
        : previewSide === 'prev'
        ? PIVOT_TABS[(activePivotIdx - 1 + PIVOT_TABS.length) % PIVOT_TABS.length].id
        : null);
  const previewOffsetX =
    previewSide === 'next'
      ? pivotSwipeX + pivotContainerWidth
      : previewSide === 'prev'
      ? pivotSwipeX - pivotContainerWidth
      : 0;

  const renderPivotSectionSearch = (
    value: string,
    onChange: (next: string) => void,
    placeholder: string,
    ariaLabel: string
  ) => (
    <div className="relative" data-no-pivot-swipe="true">
      <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full min-h-[42px] pl-10 pr-10 rounded-none bg-white dark:bg-black border border-zinc-300 dark:border-white/25 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-primary)]"
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={`Clear ${ariaLabel.toLowerCase()}`}
          className="min-h-[38px] min-w-[38px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );

  const renderTabView = (view: LibraryView, isPreview = false) => (
    <>
      {/* SONGS VIEW */}
      {view === 'songs' && (
        <section className="space-y-3">
          {isPivot &&
            renderPivotSectionSearch(
              pivotSongsSearch,
              setPivotSongsSearch,
              'Search songs, artists, albums, or genres...',
              'Search songs'
            )}

          {/* Summary & Primary Playback Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              {!isPivot && (
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                  My Music
                </h1>
              )}
              <p className={`text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 font-mono-nums truncate ${isPivot ? '' : 'mt-0.5'}`}>
                {filteredSongs.length} {filteredSongs.length === 1 ? 'song' : 'songs'} ·{' '}
                {formatDuration(filteredSongs.reduce((s, t) => s + t.duration, 0))}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={filteredSongs.length === 0}
                onClick={() => onPlayTrackList(filteredSongs, 0)}
                className={`min-h-[44px] px-3.5 disabled:opacity-40 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>
              <button
                type="button"
                disabled={filteredSongs.length === 0}
                onClick={() => onShuffleTrackList(filteredSongs)}
                className={`min-h-[44px] px-3.5 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] disabled:opacity-40 text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isPivot ? 'rounded-none border border-zinc-300 dark:border-white/20' : 'rounded-xl'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Shuffle</span>
              </button>
            </div>
          </div>

          {/* Unified Filter, Display Mode & Sort Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            {/* Filter Tabs */}
            <div
              className={`grid grid-cols-3 md:inline-flex items-center gap-1 p-1 border ${
                isPivot
                  ? 'rounded-none bg-zinc-50 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/15'
                  : 'rounded-xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              {(
                [
                  { id: 'all', label: 'All Songs' },
                  { id: 'favorites', label: 'Favorites' },
                  { id: 'lossless', label: 'Lossless' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSongFilter(tab.id)}
                  className={`min-h-[38px] px-3 text-xs font-medium text-center transition-colors whitespace-nowrap ${
                    isPivot ? 'rounded-none' : 'rounded-lg'
                  } ${
                    songFilter === tab.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* View & Sort Dropdowns */}
            <div className="flex flex-wrap items-center justify-between md:justify-end gap-2">
              {!isPivot && (
                <button
                  type="button"
                  onClick={() => onSelectView('artists')}
                  className="lg:hidden min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.07] text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Mic2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                  <span>Artists</span>
                </button>
              )}

              {/* View Dropdown (List / Deck) */}
              <div
                className={`inline-flex items-center border overflow-hidden ${
                  isPivot
                    ? 'rounded-none bg-zinc-50 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/15'
                    : 'rounded-xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <span className="pl-2.5 pr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1 pointer-events-none select-none whitespace-nowrap">
                  {songsDisplayMode === 'deck' ? (
                    <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  ) : (
                    <List className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  )}
                  <span>View</span>
                </span>
                <select
                  aria-label="Songs view mode"
                  value={songsDisplayMode}
                  onChange={(e) => onSelectSongsDisplayMode(e.target.value as SongsDisplayMode)}
                  className="min-h-[44px] md:min-h-[40px] pl-1 pr-2.5 bg-transparent text-xs font-medium text-zinc-800 dark:text-zinc-100 focus:outline-none cursor-pointer"
                >
                  <option value="list" className="bg-white dark:bg-[#111318]">List</option>
                  <option value="deck" className="bg-white dark:bg-[#111318]">Deck</option>
                </select>
              </div>

              {/* Unified Sort Dropdown (Date, Alphabet, Artist, Album, Duration, Plays) */}
              <div
                className={`inline-flex items-center border overflow-hidden min-w-0 ${
                  isPivot
                    ? 'rounded-none bg-zinc-50 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/15'
                    : 'rounded-xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <span className="pl-2.5 pr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1 pointer-events-none select-none whitespace-nowrap">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Sort</span>
                </span>
                <select
                  aria-label="Sort songs"
                  value={`${sortField}:${sortDir}`}
                  onChange={(e) => {
                    const [field, dir] = e.target.value.split(':') as [SortField, SortDirection];
                    setSortField(field);
                    setSortDir(dir);
                  }}
                  className="min-h-[44px] md:min-h-[40px] pl-1 pr-2.5 bg-transparent text-xs font-medium text-zinc-800 dark:text-zinc-100 focus:outline-none cursor-pointer"
                >
                  <option value="addedAt:desc" className="bg-white dark:bg-[#111318]">Date Added (Newest)</option>
                  <option value="addedAt:asc" className="bg-white dark:bg-[#111318]">Date Added (Oldest)</option>
                  <option value="title:asc" className="bg-white dark:bg-[#111318]">Alphabetical (A–Z)</option>
                  <option value="title:desc" className="bg-white dark:bg-[#111318]">Alphabetical (Z–A)</option>
                  <option value="artist:asc" className="bg-white dark:bg-[#111318]">Artist (A–Z)</option>
                  <option value="artist:desc" className="bg-white dark:bg-[#111318]">Artist (Z–A)</option>
                  <option value="album:asc" className="bg-white dark:bg-[#111318]">Album (A–Z)</option>
                  <option value="duration:desc" className="bg-white dark:bg-[#111318]">Duration (Longest)</option>
                  <option value="duration:asc" className="bg-white dark:bg-[#111318]">Duration (Shortest)</option>
                  <option value="playCount:desc" className="bg-white dark:bg-[#111318]">Most Played</option>
                </select>
              </div>
            </div>
          </div>

          {/* Track List or Deck of Cards */}
          {filteredSongs.length === 0 ? (
            <div
              className={`py-16 text-center border ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.06]'
              }`}
            >
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No matching tracks</p>
              <p className="text-xs text-zinc-500 mt-1">
                Try clearing your search or switching filters.
              </p>
              {activeSongsQuery.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => (isPivot ? setPivotSongsSearch('') : setSearchQuery(''))}
                  className={`mt-4 min-h-[38px] px-4 bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/15 text-xs font-semibold text-zinc-900 dark:text-white ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  Clear search
                </button>
              )}
            </div>
          ) : songsDisplayMode === 'deck' ? (
            <SongDeckView
              tracks={filteredSongs}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              playlists={playlists}
              onPlayTrack={(idx) => onPlayTrackList(filteredSongs, idx)}
              onTogglePlay={onTogglePlay}
              onPlayNext={onPlayNext}
              onAddToQueue={onAddToQueue}
              onToggleFavorite={onToggleFavorite}
              onAddToPlaylist={onAddToPlaylist}
              onEditTrack={onEditTrack}
              onFetchMetadata={onFetchTrackMetadata}
              onDeleteTrack={onDeleteTrack}
            />
          ) : isPivot && isAlphaSortedSongs ? (
            <div className="space-y-4">
              {pivotSongGroups.map((group) => (
                <div
                  key={group.letter}
                  id={isPreview ? undefined : `pivot-group-songs-${group.letter}`}
                  className="space-y-1.5 scroll-mt-32"
                >
                  <button
                    type="button"
                    onClick={() => setPivotJumpOpen('songs')}
                    className="w-11 h-11 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-2xl font-light lowercase flex items-end justify-start pl-2 pb-1 rounded-none transition"
                    aria-label={`Jump to letter from ${group.letter}`}
                  >
                    {group.letter}
                  </button>
                  <div className="space-y-0.5">
                    {group.items.map((trk) => {
                      const flatIndex = filteredSongs.findIndex((item) => item.id === trk.id);
                      return (
                        <TrackRow
                          key={trk.id}
                          track={trk}
                          index={flatIndex >= 0 ? flatIndex : 0}
                          isActive={trk.id === currentTrackId}
                          isPlaying={isPlaying}
                          isPivot
                          playlists={playlists}
                          onPlay={() => onPlayTrackList(filteredSongs, flatIndex >= 0 ? flatIndex : 0)}
                          onPlayNext={() => onPlayNext(trk)}
                          onAddToQueue={() => onAddToQueue(trk)}
                          onToggleFavorite={() => onToggleFavorite(trk.id)}
                          onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                          onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                          onDelete={() => onDeleteTrack(trk.id)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : isPivot ? (
            <div className="space-y-0.5">
              {filteredSongs.map((trk, idx) => (
                <TrackRow
                  key={trk.id}
                  track={trk}
                  index={idx}
                  isActive={trk.id === currentTrackId}
                  isPlaying={isPlaying}
                  isPivot
                  playlists={playlists}
                  onPlay={() => onPlayTrackList(filteredSongs, idx)}
                  onPlayNext={() => onPlayNext(trk)}
                  onAddToQueue={() => onAddToQueue(trk)}
                  onToggleFavorite={() => onToggleFavorite(trk.id)}
                  onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                  onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                  onDelete={() => onDeleteTrack(trk.id)}
                />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.04] rounded-2xl bg-white dark:bg-[#111318]/60 border border-zinc-200 dark:border-white/[0.06] p-1.5">
              {filteredSongs.map((trk, idx) => (
                <TrackRow
                  key={trk.id}
                  track={trk}
                  index={idx}
                  isActive={trk.id === currentTrackId}
                  isPlaying={isPlaying}
                  playlists={playlists}
                  onPlay={() => onPlayTrackList(filteredSongs, idx)}
                  onPlayNext={() => onPlayNext(trk)}
                  onAddToQueue={() => onAddToQueue(trk)}
                  onToggleFavorite={() => onToggleFavorite(trk.id)}
                  onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                  onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                  onDelete={() => onDeleteTrack(trk.id)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ALBUMS VIEW */}
      {view === 'albums' && (
        <section className="space-y-5">
          {!isPreview && activeAlbum ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => setSelectedAlbumKey(null)}
                className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>All Albums</span>
              </button>

              <div
                className={`flex flex-col sm:flex-row sm:items-end gap-5 p-5 border ${
                  isPivot
                    ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                    : 'rounded-3xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <CoverArt
                  src={activeAlbum.coverArt}
                  alt={activeAlbum.album}
                  className={`w-36 h-36 sm:w-44 sm:h-44 shadow-xl ${
                    isPivot ? 'rounded-none' : 'rounded-2xl'
                  }`}
                  iconSize="w-12 h-12"
                />
                <div className="space-y-3 min-w-0 flex-1">
                  <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white truncate">
                      {activeAlbum.album}
                    </h1>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-1">
                      {activeAlbum.albumArtist}
                      {activeAlbum.year ? ` · ${activeAlbum.year}` : ''}
                      {' · '}
                      <span className="font-mono-nums">
                        {activeAlbum.tracks.length} tracks · {formatDuration(activeAlbum.totalDuration)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onPlayTrackList(activeAlbum.tracks, 0)}
                      className={`min-h-[44px] px-5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                        isPivot ? 'rounded-none' : 'rounded-xl'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play Album</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onShuffleTrackList(activeAlbum.tracks)}
                      className={`min-h-[44px] px-4 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-2 ${
                        isPivot ? 'rounded-none border border-zinc-300 dark:border-white/20' : 'rounded-xl'
                      }`}
                    >
                      <Shuffle className="w-4 h-4" />
                      <span>Shuffle</span>
                    </button>
                  </div>
                </div>
              </div>

              <div
                className={
                  isPivot
                    ? 'space-y-0.5'
                    : 'divide-y divide-zinc-200/70 dark:divide-white/[0.04] rounded-2xl bg-white dark:bg-[#111318]/60 border border-zinc-200 dark:border-white/[0.06] p-1.5'
                }
              >
                {activeAlbum.tracks.map((trk, idx) => (
                  <TrackRow
                    key={trk.id}
                    track={trk}
                    index={idx}
                    isActive={trk.id === currentTrackId}
                    isPlaying={isPlaying}
                    isPivot={isPivot}
                    playlists={playlists}
                    onPlay={() => onPlayTrackList(activeAlbum.tracks, idx)}
                    onPlayNext={() => onPlayNext(trk)}
                    onAddToQueue={() => onAddToQueue(trk)}
                    onToggleFavorite={() => onToggleFavorite(trk.id)}
                    onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                    onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                    onDelete={() => onDeleteTrack(trk.id)}
                  />
                ))}
              </div>
            </div>
          ) : isPivot ? (
            <div className="space-y-4">
              {renderPivotSectionSearch(
                pivotAlbumsSearch,
                setPivotAlbumsSearch,
                'Search albums or artists...',
                'Search albums'
              )}
              {albums.length === 0 ? (
                <div className="py-16 text-center border border-zinc-200 dark:border-white/15 bg-white dark:bg-black">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No albums match</p>
                  {pivotAlbumsSearch.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPivotAlbumsSearch('')}
                      className="mt-4 min-h-[38px] px-4 rounded-none bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                {pivotAlbumGroups.map((group) => (
                  <div
                    key={group.letter}
                    id={isPreview ? undefined : `pivot-group-albums-${group.letter}`}
                    className="space-y-2.5 scroll-mt-32"
                  >
                    <button
                      type="button"
                      onClick={() => setPivotJumpOpen('albums')}
                      className="w-11 h-11 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-2xl font-light lowercase flex items-end justify-start pl-2 pb-1 rounded-none transition"
                      aria-label={`Jump to album letter from ${group.letter}`}
                    >
                      {group.letter}
                    </button>

                    <div className="space-y-3">
                      {group.items.map((alb) => {
                        const containsActiveTrack = alb.tracks.some((t) => t.id === currentTrackId);
                        return (
                          <button
                            key={alb.key}
                            type="button"
                            onClick={() => setSelectedAlbumKey(alb.key)}
                            className="w-full flex items-center gap-4 py-1 text-left group"
                          >
                            <div className="relative w-16 h-16 shrink-0">
                              <CoverArt
                                src={alb.coverArt}
                                alt={alb.album}
                                className="w-16 h-16 rounded-none"
                                iconSize="w-7 h-7"
                              />
                              {containsActiveTrack && (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1 right-1 w-6 h-6 rounded-full border-2 border-white bg-black/80 flex items-center justify-center shadow"
                                >
                                  <Play className="w-2.5 h-2.5 text-white fill-current ml-0.5" />
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-xl font-normal leading-snug text-zinc-900 dark:text-white group-hover:text-[var(--accent-soft)] transition-colors line-clamp-2">
                                {alb.album}
                              </p>
                              <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {alb.albumArtist}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                  Albums
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 font-mono-nums">
                  {albums.length} {albums.length === 1 ? 'album' : 'albums'} stored offline
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {albums.map((alb) => (
                  <button
                    key={alb.key}
                    type="button"
                    onClick={() => setSelectedAlbumKey(alb.key)}
                    className="group text-left rounded-2xl p-3 bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.06] hover:border-zinc-300 dark:hover:border-white/15 hover:bg-zinc-50 dark:hover:bg-[#161922] transition-colors"
                  >
                    <CoverArt
                      src={alb.coverArt}
                      alt={alb.album}
                      className="w-full aspect-square rounded-xl mb-3"
                      iconSize="w-10 h-10"
                    />
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[var(--accent-soft)] transition-colors">
                      {alb.album}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">{alb.albumArtist}</p>
                    <p className="text-[11px] font-mono-nums text-zinc-500 mt-1">
                      {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* ARTISTS VIEW */}
      {view === 'artists' && (
        <section className="space-y-5">
          {!isPreview && activeArtist ? (
            (() => {
              const activeArtistPhoto = artistPhotos[normalizeArtistKey(activeArtist.name)];
              return (
                <div className="space-y-5">
                  <button
                    type="button"
                    onClick={() => setSelectedArtistName(null)}
                    className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>All Artists</span>
                  </button>

                  <div
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 border ${
                      isPivot
                        ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                        : 'rounded-3xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <CoverArt
                        src={activeArtistPhoto || activeArtist.coverArt}
                        alt={activeArtist.name}
                        className={`w-20 h-20 ${isPivot ? 'rounded-none' : 'rounded-full'}`}
                        imageClassName={activeArtistPhoto ? 'object-cover object-top' : 'object-cover'}
                        iconSize="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white truncate">
                          {activeArtist.name}
                        </h1>
                        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 font-mono-nums">
                          {activeArtist.albumCount} {activeArtist.albumCount === 1 ? 'album' : 'albums'} ·{' '}
                          {activeArtist.tracks.length} tracks · {formatDuration(activeArtist.totalDuration)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditArtistPhoto(activeArtist)}
                        className={`min-h-[44px] px-4 bg-black/[0.05] dark:bg-white/[0.07] hover:bg-black/[0.09] dark:hover:bg-white/[0.12] border border-zinc-300 dark:border-white/15 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        <Camera className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>Artist Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayTrackList(activeArtist.tracks, 0)}
                        className={`min-h-[44px] px-5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Play All</span>
                      </button>
                    </div>
                  </div>

                  <div
                    className={
                      isPivot
                        ? 'space-y-0.5'
                        : 'divide-y divide-zinc-200/70 dark:divide-white/[0.04] rounded-2xl bg-white dark:bg-[#111318]/60 border border-zinc-200 dark:border-white/[0.06] p-1.5'
                    }
                  >
                    {activeArtist.tracks.map((trk, idx) => (
                      <TrackRow
                        key={trk.id}
                        track={trk}
                        index={idx}
                        isActive={trk.id === currentTrackId}
                        isPlaying={isPlaying}
                        isPivot={isPivot}
                        playlists={playlists}
                        onPlay={() => onPlayTrackList(activeArtist.tracks, idx)}
                        onPlayNext={() => onPlayNext(trk)}
                        onAddToQueue={() => onAddToQueue(trk)}
                        onToggleFavorite={() => onToggleFavorite(trk.id)}
                        onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                        onEdit={() => onEditTrack(trk)}
                        onFetchMetadata={() => onFetchTrackMetadata(trk)}
                        onDelete={() => onDeleteTrack(trk.id)}
                      />
                    ))}
                  </div>
                </div>
              );
            })()
          ) : isPivot ? (
            <div className="space-y-4">
              {renderPivotSectionSearch(
                pivotArtistsSearch,
                setPivotArtistsSearch,
                'Search artists...',
                'Search artists'
              )}
              {artists.length === 0 ? (
                <div className="py-16 text-center border border-zinc-200 dark:border-white/15 bg-white dark:bg-black">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No artists match</p>
                  {pivotArtistsSearch.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPivotArtistsSearch('')}
                      className="mt-4 min-h-[38px] px-4 rounded-none bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                {!isPreview && (
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-white/15">
                    <p className="text-xs font-mono-nums text-zinc-500 dark:text-zinc-400 truncate">
                      {isFetchingArtistPhotos && artistPhotoProgressText
                        ? artistPhotoProgressText
                        : `${artists.length} ${artists.length === 1 ? 'artist' : 'artists'}`}
                    </p>
                    {isFetchingArtistPhotos ? (
                      <button
                        type="button"
                        data-no-pivot-swipe="true"
                        onClick={onCancelFetchArtistPhotos}
                        className="min-h-[38px] px-3 rounded-none bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3 h-3 fill-current text-[var(--accent-primary)]" />
                        <span>Stop</span>
                      </button>
                    ) : (missingArtistPhotoCount > 0 || cachedArtistPhotoCount > 0) ? (
                      <div
                        ref={artistPhotoMenuRef}
                        data-no-pivot-swipe="true"
                        className="relative flex items-center gap-1.5 shrink-0"
                      >
                        {missingArtistPhotoCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onFetchAllArtistPhotos(artists, false)}
                            className="min-h-[38px] px-3 rounded-none bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                            <span>{`Fetch (${missingArtistPhotoCount})`}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setArtistPhotoMenuOpen((open) => !open)}
                          aria-label="More artist photo actions"
                          aria-expanded={artistPhotoMenuOpen}
                          aria-haspopup="menu"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-none text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {artistPhotoMenuOpen && (
                          <div
                            role="menu"
                            aria-label="Artist photo options"
                            className="absolute right-0 top-full mt-1.5 z-30 w-56 rounded-none bg-white dark:bg-[#0D0F14] border border-zinc-300 dark:border-white/20 shadow-xl py-1"
                          >
                            {missingArtistPhotoCount > 0 && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setArtistPhotoMenuOpen(false);
                                  onFetchAllArtistPhotos(artists, false);
                                }}
                                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-zinc-900 dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span>{`Fetch missing (${missingArtistPhotoCount})`}</span>
                              </button>
                            )}
                            {cachedArtistPhotoCount > 0 && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setArtistPhotoMenuOpen(false);
                                  onFetchAllArtistPhotos(artists, true);
                                }}
                                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-zinc-900 dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 transition-colors"
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span>
                                  {missingArtistPhotoCount > 0
                                    ? 'Re-verify all photos'
                                    : 'Refresh all photos'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {pivotArtistGroups.map((group) => (
                  <div
                    key={group.letter}
                    id={isPreview ? undefined : `pivot-group-artists-${group.letter}`}
                    className="space-y-2.5 scroll-mt-32"
                  >
                    <button
                      type="button"
                      onClick={() => setPivotJumpOpen('artists')}
                      className="w-11 h-11 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-2xl font-light lowercase flex items-end justify-start pl-2 pb-1 rounded-none transition"
                      aria-label={`Jump to artist letter from ${group.letter}`}
                    >
                      {group.letter}
                    </button>

                    {artistsDisplayMode === 'grid' ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                        {group.items.map((art) => {
                          const containsActiveTrack = art.tracks.some((t) => t.id === currentTrackId);
                          const artistKey = normalizeArtistKey(art.name);
                          const customPhoto = artistPhotos[artistKey];
                          return (
                            <button
                              key={art.name}
                              type="button"
                              data-artist-item={!isPreview ? artistKey : undefined}
                              onClick={() => handleSelectArtist(art.name)}
                              className="text-left group"
                            >
                              <div className="relative w-full aspect-square">
                                <CoverArt
                                  src={customPhoto || art.coverArt}
                                  alt={art.name}
                                  className="w-full h-full rounded-none"
                                  imageClassName={customPhoto ? 'object-cover object-top' : 'object-cover'}
                                  iconSize="w-9 h-9"
                                />
                                {containsActiveTrack && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute bottom-2 right-2 w-6 h-6 rounded-full border-2 border-white bg-black/80 flex items-center justify-center shadow"
                                  >
                                    <Play className="w-3 h-3 text-white fill-current ml-0.5" />
                                  </span>
                                )}
                              </div>
                              <p className="text-base font-normal leading-snug text-zinc-900 dark:text-white group-hover:text-[var(--accent-soft)] transition-colors truncate mt-2">
                                {art.name}
                              </p>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums truncate mt-0.5">
                                {art.tracks.length} {art.tracks.length === 1 ? 'song' : 'songs'} · {art.albumCount}{' '}
                                {art.albumCount === 1 ? 'album' : 'albums'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {group.items.map((art) => {
                          const containsActiveTrack = art.tracks.some((t) => t.id === currentTrackId);
                          const artistKey = normalizeArtistKey(art.name);
                          const customPhoto = artistPhotos[artistKey];
                          return (
                            <button
                              key={art.name}
                              type="button"
                              data-artist-item={!isPreview ? artistKey : undefined}
                              onClick={() => handleSelectArtist(art.name)}
                              className="w-full flex items-center gap-4 py-1 text-left group"
                            >
                              <div className="relative w-14 h-14 shrink-0">
                                <CoverArt
                                  src={customPhoto || art.coverArt}
                                  alt={art.name}
                                  className="w-14 h-14 rounded-none"
                                  imageClassName={customPhoto ? 'object-cover object-top' : 'object-cover'}
                                  iconSize="w-6 h-6"
                                />
                                {containsActiveTrack && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute bottom-1 right-1 w-5 h-5 rounded-full border-2 border-white bg-black/80 flex items-center justify-center shadow"
                                  >
                                    <Play className="w-2.5 h-2.5 text-white fill-current ml-0.5" />
                                  </span>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-xl font-normal leading-snug text-zinc-900 dark:text-white group-hover:text-[var(--accent-soft)] transition-colors truncate">
                                  {art.name}
                                </p>
                                <p className="text-sm text-zinc-500 dark:text-zinc-400 font-mono-nums truncate mt-0.5">
                                  {art.tracks.length} {art.tracks.length === 1 ? 'song' : 'songs'} · {art.albumCount}{' '}
                                  {art.albumCount === 1 ? 'album' : 'albums'}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                    Artists
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 font-mono-nums">
                    {isFetchingArtistPhotos && artistPhotoProgressText
                      ? artistPhotoProgressText
                      : `${artists.length} ${artists.length === 1 ? 'artist' : 'artists'} in library`}
                  </p>
                </div>

                {!isPreview && artists.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isFetchingArtistPhotos ? (
                      <button
                        type="button"
                        onClick={onCancelFetchArtistPhotos}
                        className="min-h-[40px] px-3.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-2 whitespace-nowrap"
                      >
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
                        <span>Stop</span>
                      </button>
                    ) : (missingArtistPhotoCount > 0 || cachedArtistPhotoCount > 0) ? (
                      <div ref={artistPhotoMenuRef} className="relative flex items-center gap-1.5">
                        {missingArtistPhotoCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onFetchAllArtistPhotos(artists, false)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#111318] hover:bg-zinc-50 dark:hover:bg-[#161922] border border-zinc-200 dark:border-white/[0.08] text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                            <span>{`Fetch (${missingArtistPhotoCount})`}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setArtistPhotoMenuOpen((open) => !open)}
                          aria-label="More artist photo actions"
                          aria-expanded={artistPhotoMenuOpen}
                          aria-haspopup="menu"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-[#111318] hover:bg-zinc-50 dark:hover:bg-[#161922] border border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {artistPhotoMenuOpen && (
                          <div
                            role="menu"
                            aria-label="Artist photo options"
                            className="absolute right-0 top-full mt-1.5 z-30 w-56 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/10 shadow-xl py-1.5"
                          >
                            {missingArtistPhotoCount > 0 && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setArtistPhotoMenuOpen(false);
                                  onFetchAllArtistPhotos(artists, false);
                                }}
                                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-zinc-900 dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span>{`Fetch missing (${missingArtistPhotoCount})`}</span>
                              </button>
                            )}
                            {cachedArtistPhotoCount > 0 && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setArtistPhotoMenuOpen(false);
                                  onFetchAllArtistPhotos(artists, true);
                                }}
                                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-zinc-900 dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors"
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                                <span>
                                  {missingArtistPhotoCount > 0
                                    ? 'Re-verify all photos'
                                    : 'Refresh all photos'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {artistsDisplayMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {artists.map((art) => {
                    const artistKey = normalizeArtistKey(art.name);
                    const customPhoto = artistPhotos[artistKey];
                    return (
                      <button
                        key={art.name}
                        type="button"
                        data-artist-item={!isPreview ? artistKey : undefined}
                        onClick={() => handleSelectArtist(art.name)}
                        className="group text-left rounded-2xl p-3 bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.06] hover:border-zinc-300 dark:hover:border-white/15 hover:bg-zinc-50 dark:hover:bg-[#161922] transition-colors"
                      >
                        <CoverArt
                          src={customPhoto || art.coverArt}
                          alt={art.name}
                          className="w-full aspect-square rounded-full mb-3"
                          imageClassName={customPhoto ? 'object-cover object-top' : 'object-cover'}
                          iconSize="w-10 h-10"
                        />
                        <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[var(--accent-soft)] transition-colors">
                          {art.name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums truncate mt-0.5">
                          {art.tracks.length} {art.tracks.length === 1 ? 'track' : 'tracks'} · {art.albumCount}{' '}
                          {art.albumCount === 1 ? 'album' : 'albums'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {artists.map((art) => {
                    const artistKey = normalizeArtistKey(art.name);
                    const customPhoto = artistPhotos[artistKey];
                    return (
                      <button
                        key={art.name}
                        type="button"
                        data-artist-item={!isPreview ? artistKey : undefined}
                        onClick={() => handleSelectArtist(art.name)}
                        className="flex items-center gap-4 p-3.5 rounded-2xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.06] hover:border-zinc-300 dark:hover:border-white/15 hover:bg-zinc-50 dark:hover:bg-[#161922] text-left transition-colors"
                      >
                        <CoverArt
                          src={customPhoto || art.coverArt}
                          alt={art.name}
                          className="w-14 h-14 rounded-full"
                          imageClassName={customPhoto ? 'object-cover object-top' : 'object-cover'}
                          iconSize="w-6 h-6"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{art.name}</p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                            {art.tracks.length} {art.tracks.length === 1 ? 'track' : 'tracks'} · {art.albumCount}{' '}
                            {art.albumCount === 1 ? 'album' : 'albums'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* PLAYLISTS VIEW */}
      {view === 'playlists' && (
        <section className="space-y-6">
          {!isPreview && activePlaylist ? (
            (() => {
              const plTracks = resolvePlaylistTracks(activePlaylist, tracks);
              const smartSummary =
                activePlaylist.isSmart && activePlaylist.smartRules
                  ? describeSmartRules(activePlaylist.smartRules)
                  : null;
              return (
                <div className="space-y-5">
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(null)}
                    className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>All Playlists</span>
                  </button>

                  <div
                    className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 p-5 border ${
                      isPivot
                        ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                        : 'rounded-3xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                    }`}
                  >
                    <div className="min-w-0">
                      {activePlaylist.isSmart && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-soft)] mb-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Smart Playlist</span>
                        </div>
                      )}
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white">
                        {activePlaylist.name}
                      </h1>
                      {(activePlaylist.description || smartSummary) && (
                        <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-1">
                          {activePlaylist.description || smartSummary}
                        </p>
                      )}
                      {smartSummary && activePlaylist.description && activePlaylist.description !== smartSummary && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{smartSummary}</p>
                      )}
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 font-mono-nums">
                        {plTracks.length} {plTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                        {formatDuration(plTracks.reduce((s, t) => s + t.duration, 0))}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={plTracks.length === 0}
                        onClick={() => onPlayTrackList(plTracks, 0)}
                        className={`min-h-[44px] px-4 disabled:opacity-40 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        disabled={plTracks.length === 0}
                        onClick={() => onShuffleTrackList(plTracks)}
                        className={`min-h-[44px] px-4 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] disabled:opacity-40 text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-2 ${
                          isPivot ? 'rounded-none border border-zinc-300 dark:border-white/15' : 'rounded-xl'
                        }`}
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>Shuffle</span>
                      </button>
                      {activePlaylist.isSmart && (
                        <button
                          type="button"
                          onClick={() => onOpenSmartPlaylistModal(activePlaylist)}
                          className={`min-h-[44px] px-4 bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-soft)] text-xs font-medium inline-flex items-center gap-1.5 ${
                            isPivot ? 'rounded-none' : 'rounded-xl'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Edit Rules</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRenamePlaylist(activePlaylist)}
                        className={`min-h-[44px] px-4 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] text-zinc-800 dark:text-zinc-200 text-xs font-medium ${
                          isPivot ? 'rounded-none border border-zinc-300 dark:border-white/15' : 'rounded-xl'
                        }`}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeletePlaylist(activePlaylist.id);
                          onSelectPlaylist(null);
                        }}
                        className={`min-h-[44px] px-3.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-medium ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {plTracks.length === 0 ? (
                    <div
                      className={`py-12 text-center border ${
                        isPivot
                          ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                          : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.06]'
                      }`}
                    >
                      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                        {activePlaylist.isSmart ? 'No matching tracks yet' : 'Playlist is empty'}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        {activePlaylist.isSmart
                          ? 'Adjust smart rules or import matching songs to populate this playlist automatically.'
                          : 'Open the menu on any song to add it here.'}
                      </p>
                    </div>
                  ) : (
                    <div
                      className={
                        isPivot
                          ? 'space-y-0.5'
                          : 'divide-y divide-zinc-200/70 dark:divide-white/[0.04] rounded-2xl bg-white dark:bg-[#111318]/60 border border-zinc-200 dark:border-white/[0.06] p-1.5'
                      }
                    >
                      {plTracks.map((trk, idx) => (
                        <TrackRow
                          key={`${trk.id}-${idx}`}
                          track={trk}
                          index={idx}
                          isActive={trk.id === currentTrackId}
                          isPlaying={isPlaying}
                          isPivot={isPivot}
                          playlists={playlists}
                          onPlay={() => onPlayTrackList(plTracks, idx)}
                          onPlayNext={() => onPlayNext(trk)}
                          onAddToQueue={() => onAddToQueue(trk)}
                          onToggleFavorite={() => onToggleFavorite(trk.id)}
                          onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                          onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                          onDelete={() => onDeleteTrack(trk.id)}
                          removeFromPlaylistLabel={
                            activePlaylist.isSmart ? undefined : 'Remove from Playlist'
                          }
                          onRemoveFromPlaylist={
                            activePlaylist.isSmart
                              ? undefined
                              : () => onRemoveFromPlaylist(activePlaylist.id, trk.id)
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          ) : !isPreview && selectedSmartMix ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => setSelectedSmartMix(null)}
                className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>All Playlists</span>
              </button>

              <div
                className={`flex items-center justify-between gap-4 p-5 border ${
                  isPivot
                    ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                    : 'rounded-3xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <div>
                  <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">
                    {selectedSmartMix === 'favorites'
                      ? 'Favorites Mix'
                      : selectedSmartMix === 'most-played'
                      ? 'Most Played'
                      : 'Recently Added'}
                  </h1>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 font-mono-nums">
                    {smartMixTracks.length} tracks
                  </p>
                </div>
                <button
                  type="button"
                  disabled={smartMixTracks.length === 0}
                  onClick={() => onPlayTrackList(smartMixTracks, 0)}
                  className={`min-h-[44px] px-5 disabled:opacity-40 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play Mix</span>
                </button>
              </div>

              <div
                className={
                  isPivot
                    ? 'space-y-0.5'
                    : 'divide-y divide-zinc-200/70 dark:divide-white/[0.04] rounded-2xl bg-white dark:bg-[#111318]/60 border border-zinc-200 dark:border-white/[0.06] p-1.5'
                }
              >
                {smartMixTracks.map((trk, idx) => (
                  <TrackRow
                    key={trk.id}
                    track={trk}
                    index={idx}
                    isActive={trk.id === currentTrackId}
                    isPlaying={isPlaying}
                    isPivot={isPivot}
                    playlists={playlists}
                    onPlay={() => onPlayTrackList(smartMixTracks, idx)}
                    onPlayNext={() => onPlayNext(trk)}
                    onAddToQueue={() => onAddToQueue(trk)}
                    onToggleFavorite={() => onToggleFavorite(trk.id)}
                    onAddToPlaylist={(plId) => onAddToPlaylist(plId, trk.id)}
                    onEdit={() => onEditTrack(trk)}
onFetchMetadata={() => onFetchTrackMetadata(trk)}
                    onDelete={() => onDeleteTrack(trk.id)}
                  />
                ))}
              </div>
            </div>
          ) : (
            (() => {
              const pq = activePlaylistsQuery.trim().toLowerCase();
              const showFavoritesMix = !pq || 'favorites mix'.includes(pq);
              const showRecentMix = !pq || 'recently added'.includes(pq);
              const showMostPlayedMix = !pq || 'most played'.includes(pq);
              const hasVisibleSmartMix = showFavoritesMix || showRecentMix || showMostPlayedMix;

              return (
                <>
                  {isPivot &&
                    renderPivotSectionSearch(
                      pivotPlaylistsSearch,
                      setPivotPlaylistsSearch,
                      'Search playlists & smart mixes...',
                      'Search playlists'
                    )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {!isPivot && (
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                          Playlists
                        </h1>
                      )}
                      <p className={`text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 ${isPivot ? '' : 'mt-1'}`}>
                        Smart offline mixes and custom collections
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSmartPlaylistModal()}
                        className={`min-h-[44px] px-4 bg-[var(--accent-tint)] hover:brightness-110 border border-[var(--accent-border)] text-[var(--accent-soft)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Generate Smart Playlist</span>
                      </button>
                      <button
                        type="button"
                        onClick={onCreatePlaylist}
                        className={`min-h-[44px] px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                          isPivot ? 'rounded-none' : 'rounded-xl'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        <span>New Playlist</span>
                      </button>
                    </div>
                  </div>

                  {/* Smart Mixes */}
                  {hasVisibleSmartMix && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {showFavoritesMix && (
                        <button
                          type="button"
                          onClick={() => setSelectedSmartMix('favorites')}
                          className={`p-4 border text-left transition-colors space-y-2 ${
                            isPivot
                              ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15 hover:border-[var(--accent-primary)]'
                              : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07] hover:border-zinc-300 dark:hover:border-white/20'
                          }`}
                        >
                          <Heart className="w-5 h-5 text-[var(--accent-primary)]" />
                          <div>
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white">Favorites Mix</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                              {tracks.filter((t) => t.isFavorite).length} tracks
                            </p>
                          </div>
                        </button>
                      )}

                      {showRecentMix && (
                        <button
                          type="button"
                          onClick={() => setSelectedSmartMix('recent')}
                          className={`p-4 border text-left transition-colors space-y-2 ${
                            isPivot
                              ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15 hover:border-[var(--accent-primary)]'
                              : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07] hover:border-zinc-300 dark:hover:border-white/20'
                          }`}
                        >
                          <ListMusic className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                          <div>
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white">Recently Added</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                              Latest {Math.min(25, tracks.length)} imports
                            </p>
                          </div>
                        </button>
                      )}

                      {showMostPlayedMix && (
                        <button
                          type="button"
                          onClick={() => setSelectedSmartMix('most-played')}
                          className={`p-4 border text-left transition-colors space-y-2 ${
                            isPivot
                              ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15 hover:border-[var(--accent-primary)]'
                              : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07] hover:border-zinc-300 dark:hover:border-white/20'
                          }`}
                        >
                          <Play className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                          <div>
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white">Most Played</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                              Top rotation offline
                            </p>
                          </div>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Saved Smart & Custom Playlists */}
                  <div className="space-y-3">
                    <h2 className="font-display text-base font-semibold text-zinc-800 dark:text-zinc-200">
                      Your Playlists
                    </h2>
                    {playlists.length === 0 ? (
                      <div
                        className={`p-8 border text-center ${
                          isPivot
                            ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                            : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.06]'
                        }`}
                      >
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">No custom or smart playlists saved yet</p>
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenSmartPlaylistModal()}
                            className={`min-h-[40px] px-4 bg-[var(--accent-tint)] border border-[var(--accent-border)] text-xs font-medium text-[var(--accent-soft)] inline-flex items-center gap-1.5 ${
                              isPivot ? 'rounded-none' : 'rounded-xl'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Generate Smart Playlist</span>
                          </button>
                          <button
                            type="button"
                            onClick={onCreatePlaylist}
                            className={`min-h-[40px] px-4 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] text-xs font-medium text-zinc-900 dark:text-white ${
                              isPivot ? 'rounded-none' : 'rounded-xl'
                            }`}
                          >
                            Create blank playlist
                          </button>
                        </div>
                      </div>
                    ) : filteredPlaylists.length === 0 ? (
                      <div
                        className={`p-8 border text-center ${
                          isPivot
                            ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                            : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.06]'
                        }`}
                      >
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">No playlists match</p>
                        <button
                          type="button"
                          onClick={() => setPivotPlaylistsSearch('')}
                          className={`mt-3 min-h-[38px] px-4 bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white ${
                            isPivot ? 'rounded-none' : 'rounded-xl'
                          }`}
                        >
                          Clear search
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {filteredPlaylists.map((pl) => {
                          const plTracks = resolvePlaylistTracks(pl, tracks);
                          const firstTrack = plTracks[0];
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => onSelectPlaylist(pl.id)}
                              className={`flex items-center gap-3.5 p-3.5 border text-left transition-colors ${
                                isPivot
                                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15 hover:border-[var(--accent-primary)]'
                                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.06] hover:border-zinc-300 dark:hover:border-white/20'
                              }`}
                            >
                              <CoverArt
                                src={firstTrack?.coverArt}
                                alt={pl.name}
                                className={`w-14 h-14 ${isPivot ? 'rounded-none' : 'rounded-xl'}`}
                                iconSize="w-6 h-6"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {pl.isSmart && (
                                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                                  )}
                                  <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{pl.name}</p>
                                </div>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                  {pl.description ||
                                    (pl.isSmart && pl.smartRules
                                      ? describeSmartRules(pl.smartRules)
                                      : 'Offline playlist')}
                                </p>
                                <p className="text-[11px] font-mono-nums text-zinc-500 mt-1">
                                  {plTracks.length} {plTracks.length === 1 ? 'track' : 'tracks'}
                                  {pl.isSmart ? ' · Auto-updated' : ''}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              );
            })()
          )}
        </section>
      )}

      {/* OFFLINE VAULT VIEW */}
      {view === 'offline' && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              {!isPivot && (
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                  Offline Vault
                </h1>
              )}
              <p className={`text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 ${isPivot ? '' : 'mt-1'}`}>
                Manage local device audio storage, format breakdown, and backups
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2" data-no-pivot-swipe="true">
              <button
                type="button"
                onClick={onImportFiles}
                disabled={isImporting}
                className={`min-h-[44px] px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>Import Files</span>
              </button>
              <button
                type="button"
                onClick={onImportFolder}
                disabled={isImporting}
                className={`min-h-[44px] px-4 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] border border-zinc-300 dark:border-white/10 text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <FolderPlus className="w-4 h-4" />
                <span>Scan Folder</span>
              </button>
              {isPivot && (
                <>
                  <PWAInstallButton compact />
                  <OfflineIndicator />
                </>
              )}
            </div>
          </div>

          {/* Storage Quota Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div
              className={`md:col-span-2 p-5 border space-y-4 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <HardDrive className="w-5 h-5 text-[var(--accent-primary)]" />
                  <span className="text-sm font-semibold text-zinc-900 dark:text-white">Device IndexedDB Vault</span>
                </div>
                <span className="text-xs font-mono-nums text-zinc-500 dark:text-zinc-400">
                  {formatBytes(storageStats.totalAudioBytes)} audio ·{' '}
                  {formatBytes(storageStats.quotaBytes)} available
                </span>
              </div>

              <div className={`w-full h-2.5 bg-zinc-200 dark:bg-white/[0.07] overflow-hidden ${isPivot ? 'rounded-none' : 'rounded-full'}`}>
                <div
                  className={`h-full bg-[var(--accent-primary)] transition-[width] duration-300 ${
                    isPivot ? 'rounded-none' : 'rounded-full'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        storageStats.totalAudioBytes > 0 ? 2 : 0,
                        (storageStats.usageBytes / Math.max(1, storageStats.quotaBytes)) * 100
                      )
                    )}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                <div>
                  <p className="text-xs text-zinc-500">Offline Tracks</p>
                  <p className="text-lg font-bold font-mono-nums text-zinc-900 dark:text-white mt-0.5">
                    {storageStats.trackCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">Vault Size</p>
                  <p className="text-lg font-bold font-mono-nums text-zinc-900 dark:text-white mt-0.5">
                    {formatBytes(storageStats.totalAudioBytes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">Playlists</p>
                  <p className="text-lg font-bold font-mono-nums text-zinc-900 dark:text-white mt-0.5">
                    {playlists.length}
                  </p>
                </div>
              </div>
            </div>

            <div
              className={`p-5 border flex flex-col justify-between gap-4 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Library Backup</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Export track metadata and playlists as a local JSON manifest.
                </p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onExportManifest}
                  disabled={tracks.length === 0}
                  className={`w-full min-h-[42px] px-3.5 bg-zinc-100 dark:bg-white/[0.05] hover:bg-zinc-200 dark:hover:bg-white/[0.09] disabled:opacity-40 text-xs font-medium text-zinc-800 dark:text-zinc-100 flex items-center justify-center gap-2 ${
                    isPivot ? 'rounded-none border border-zinc-300 dark:border-white/15' : 'rounded-xl'
                  }`}
                >
                  <Download className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Export Library JSON</span>
                </button>
              </div>
            </div>
          </div>

          {/* Music Folder Scanner & Auto-Scan */}
          <div
            className={`p-5 border space-y-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Folder className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Music Folder Scanner
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                    {scanFolderName ? (
                      <>
                        Folder: <span className="font-medium text-zinc-800 dark:text-zinc-200">{scanFolderName}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono-nums">
                          {lastScanAt
                            ? `Last scanned ${new Date(lastScanAt).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : 'Ready to scan'}
                        </span>
                      </>
                    ) : (
                      'No scan folder configured yet'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0" data-no-pivot-swipe="true">
                <button
                  type="button"
                  onClick={onImportFolder}
                  disabled={isImporting}
                  className={`min-h-[44px] px-3.5 bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.1] disabled:opacity-40 border border-zinc-300 dark:border-white/15 text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <FolderPlus className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>{scanFolderName ? 'Change Folder' : 'Set Folder'}</span>
                </button>

                {scanFolderName && (
                  <button
                    type="button"
                    onClick={onClearScanFolder}
                    disabled={isImporting}
                    className={`min-h-[44px] px-3 bg-transparent hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] disabled:opacity-40 border border-zinc-300 dark:border-white/15 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white text-xs font-medium whitespace-nowrap transition-colors ${
                      isPivot ? 'rounded-none' : 'rounded-xl'
                    }`}
                  >
                    Unlink
                  </button>
                )}

                <button
                  type="button"
                  onClick={onScanNow}
                  disabled={isImporting}
                  className={`min-h-[44px] px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <RefreshCw className={`w-4 h-4 ${isImporting ? 'animate-spin' : ''}`} />
                  <span>{isImporting ? 'Scanning...' : 'Scan Now'}</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                    Auto-Scan Interval
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Automatically check the set folder for new songs while GrooveR is open
                  </p>
                </div>
              </div>

              <select
                aria-label="Auto-scan interval"
                value={autoScanIntervalMinutes}
                onChange={(e) =>
                  onChangeAutoScanInterval(Number(e.target.value) as AutoScanInterval)
                }
                className={`min-h-[44px] px-3.5 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-300 dark:border-white/15 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <option value={0} className="bg-white dark:bg-[#111318]">Off (Manual only)</option>
                <option value={5} className="bg-white dark:bg-[#111318]">Every 5 minutes</option>
                <option value={15} className="bg-white dark:bg-[#111318]">Every 15 minutes</option>
                <option value={30} className="bg-white dark:bg-[#111318]">Every 30 minutes</option>
                <option value={60} className="bg-white dark:bg-[#111318]">Every 1 hour</option>
                <option value={360} className="bg-white dark:bg-[#111318]">Every 6 hours</option>
              </select>
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Zap className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                    Scan on App Startup
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Automatically scan the linked folder once whenever GrooveR starts
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={scanOnStartup}
                onClick={() => onToggleScanOnStartup(!scanOnStartup)}
                className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                  scanOnStartup ? 'bg-[var(--accent-primary)]' : 'bg-zinc-300 dark:bg-white/15'
                }`}
                aria-label="Toggle scan folder on app startup"
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    scanOnStartup ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Audio Formats Breakdown */}
          {formatBreakdown.length > 0 && (
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Stored Audio Formats</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {formatBreakdown.map(([fmt, info]) => (
                  <div
                    key={fmt}
                    className={`p-3.5 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.06] ${
                      isPivot ? 'rounded-none' : 'rounded-xl'
                    }`}
                  >
                    <p className="text-xs font-mono-nums font-semibold text-[var(--accent-soft)]">{fmt}</p>
                    <p className="text-base font-bold font-mono-nums text-zinc-900 dark:text-white mt-1">
                      {info.count} {info.count === 1 ? 'file' : 'files'}
                    </p>
                    <p className="text-xs font-mono-nums text-zinc-500 mt-0.5">
                      {formatBytes(info.bytes)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Danger Zone: Clear Vault */}
          {tracks.length > 0 && (
            <div
              className={`p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Reset Offline Vault</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Removes cached audio blobs and playlists from browser storage on this device.
                </p>
              </div>
              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[42px] px-4 rounded-xl bg-zinc-200 dark:bg-white/[0.06] text-xs font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClear(false);
                      void onClearLibrary();
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Clear</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-600 dark:text-rose-300 whitespace-nowrap"
                >
                  Clear All Offline Tracks
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* SETTINGS VIEW */}
      {view === 'settings' && (
        <section className="space-y-6">
          <div>
            {!isPivot && (
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                Settings
              </h1>
            )}
            <p className={`text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 ${isPivot ? '' : 'mt-1'}`}>
              Appearance, theme, swipe speed, playback speed, typography & lockscreen
            </p>
          </div>

          {/* Appearance Mode (Light / Dark / System Radio Buttons) */}
          <div
            className={`p-5 border space-y-3.5 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {colorMode === 'light' ? (
                <Sun className="w-4 h-4 text-[var(--accent-primary)]" />
              ) : colorMode === 'system' ? (
                <Monitor className="w-4 h-4 text-[var(--accent-primary)]" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--accent-primary)]" />
              )}
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Appearance Mode</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Choose Light, Dark, or follow your device System appearance
                </p>
              </div>
            </div>

            <div role="radiogroup" aria-label="Appearance Mode" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'light', label: 'Light', desc: 'Crisp daylight contrast', Icon: Sun },
                  { id: 'dark', label: 'Dark', desc: 'Obsidian & OLED dark', Icon: Moon },
                  { id: 'system', label: 'System', desc: 'Matches device theme', Icon: Monitor },
                ] as const
              ).map(({ id, label, desc, Icon }) => {
                const selected = colorMode === id;
                return (
                  <label
                    key={id}
                    className={`min-h-[54px] px-3.5 py-2.5 border cursor-pointer transition-colors flex items-center gap-3 ${
                      isPivot ? 'rounded-none' : 'rounded-xl'
                    } ${
                      selected
                        ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                        : 'bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="settings-color-mode"
                      value={id}
                      checked={selected}
                      onChange={() => onSelectColorMode(id)}
                      className="w-4 h-4 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
                    />
                    <Icon className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-tight">{label}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">{desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Dropdown Controls Grid: Interface Theme, Swipe Speed, Button Color Scheme, Songs Display, Typography */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Interface Theme Dropdown */}
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <label htmlFor="settings-ui-theme" className="flex items-start gap-2.5 cursor-pointer">
                <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Interface Theme</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Switch between GrooveR Modern cards or Metro Pivot swipe headers
                  </span>
                </div>
              </label>

              <div className="relative">
                <select
                  id="settings-ui-theme"
                  value={uiTheme}
                  onChange={(e) => onSelectUiTheme(e.target.value as UiTheme)}
                  className={`w-full min-h-[46px] appearance-none pl-3.5 pr-10 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.1] text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <option value="groover" className="bg-white dark:bg-[#111318]">
                    GrooveR Modern — Modern deck & rounded cards
                  </option>
                  <option value="pivot" className="bg-white dark:bg-[#111318]">
                    Metro Pivot — Panoramic swipe headers & A–Z tiles
                  </option>
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Swipe Animation Speed Dropdown */}
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label htmlFor="settings-swipe-speed" className="flex items-start gap-2.5 cursor-pointer">
                  <MoveHorizontal className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <div>
                    <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Swipe Animation Speed</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      Control how smoothly tabs glide in Metro Pivot
                    </span>
                  </div>
                </label>
                <span className="text-xs font-mono-nums text-[var(--accent-soft)] shrink-0">
                  {swipeDurationMs} ms
                </span>
              </div>

              <div className="relative">
                <select
                  id="settings-swipe-speed"
                  value={swipeSpeed}
                  onChange={(e) => onSelectSwipeSpeed(e.target.value as SwipeSpeedOption)}
                  className={`w-full min-h-[46px] appearance-none pl-3.5 pr-10 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.1] text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  {SWIPE_SPEED_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                      {preset.label} — {preset.description}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Button Color Scheme Dropdown */}
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label htmlFor="settings-button-color" className="flex items-start gap-2.5 cursor-pointer">
                  <Palette className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <div>
                    <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Button Color Scheme</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      Accent tint for buttons, toggles & active controls
                    </span>
                  </div>
                </label>
                <span
                  className="w-5 h-5 rounded-full border border-black/15 dark:border-white/25 shrink-0 mt-0.5"
                  style={{
                    backgroundColor:
                      BUTTON_COLOR_PRESETS.find((p) => p.id === buttonColorScheme)?.primary ?? '#2E8BFF',
                  }}
                  aria-hidden="true"
                />
              </div>

              <div className="relative">
                <select
                  id="settings-button-color"
                  value={buttonColorScheme}
                  onChange={(e) => onSelectButtonColorScheme(e.target.value as ButtonColorScheme)}
                  className={`w-full min-h-[46px] appearance-none pl-3.5 pr-10 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.1] text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  {BUTTON_COLOR_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                      {preset.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Songs Screen Display Dropdown */}
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <label htmlFor="settings-songs-display" className="flex items-start gap-2.5 cursor-pointer">
                <Layers className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Songs Screen Display</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Choose compact rows or a swipeable deck of cards
                  </span>
                </div>
              </label>

              <div className="relative">
                <select
                  id="settings-songs-display"
                  value={songsDisplayMode}
                  onChange={(e) => onSelectSongsDisplayMode(e.target.value as SongsDisplayMode)}
                  className={`w-full min-h-[46px] appearance-none pl-3.5 pr-10 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.1] text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                    isPivot ? 'rounded-none' : 'rounded-xl'
                  }`}
                >
                  <option value="list" className="bg-white dark:bg-[#111318]">
                    Song List — Compact rows
                  </option>
                  <option value="deck" className="bg-white dark:bg-[#111318]">
                    Deck of Cards — Swipeable stack
                  </option>
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Typography Dropdown */}
          <div
            className={`p-5 border space-y-3 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="settings-typography" className="flex items-start gap-2.5 cursor-pointer">
                <Type className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Typography</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Choose your preferred app typeface across titles and lists
                  </span>
                </div>
              </label>
              <span className="text-xs text-[var(--accent-soft)] font-medium">
                {FONT_PRESETS.find((p) => p.id === fontFamily)?.label ?? 'System Default'}
              </span>
            </div>

            <div className="relative">
              <select
                id="settings-typography"
                value={fontFamily}
                onChange={(e) => onSelectFont(e.target.value as FontOption)}
                className={`w-full min-h-[46px] appearance-none pl-3.5 pr-10 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.1] text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                {FONT_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id} className="bg-white dark:bg-[#111318]">
                    {preset.label} — {preset.description}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* UI Scaling & Lockscreen Widget Settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Maximize2 className="w-4 h-4 text-[var(--accent-primary)]" />
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">UI Scaling</h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Adjust overall interface size</p>
                  </div>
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
                      className={`min-h-[48px] px-2 py-1.5 flex flex-col items-center justify-center border transition-colors ${
                        isPivot ? 'rounded-none' : 'rounded-xl'
                      } ${
                        selected
                          ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                          : 'bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
                      }`}
                    >
                      <span className="text-xs font-semibold font-mono-nums">
                        {preset.percentLabel}
                      </span>
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className={`p-5 border flex items-center justify-between gap-4 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <Smartphone className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Lockscreen Player Widget</h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Show artwork & transport controls on the OnePlus 15R lockscreen and notification shade via standard OS MediaSession.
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
          </div>

          {/* Shuffle Repeat Played Songs Setting */}
          <div
            className={`p-5 border flex items-center justify-between gap-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <Shuffle className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Repeat Heard Songs in Shuffle
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {shuffleRepeatPlayed
                    ? 'On: Songs in the shuffled list are picked freely at random and already heard tracks may repeat.'
                    : 'Off: Every song in the shuffled list plays once without repeating. Stops at the end unless Repeat All is enabled.'}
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

          {/* Artists Page Layout Toggle (List vs Grid) */}
          <div
            className={`p-5 border flex flex-wrap items-center justify-between gap-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <Mic2 className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Artists Page Layout
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {artistsDisplayMode === 'grid'
                    ? 'Grid: Displays artists in multi-column portrait tiles.'
                    : 'List: Displays artists in compact horizontal rows (default).'}
                </p>
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Artists page layout"
              className={`inline-flex items-center p-1 border shrink-0 ${
                isPivot
                  ? 'rounded-none bg-zinc-100 dark:bg-[#0D0F14] border-zinc-300 dark:border-white/20'
                  : 'rounded-xl bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={artistsDisplayMode === 'list'}
                onClick={() => onSelectArtistsDisplayMode('list')}
                className={`min-h-[40px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isPivot ? 'rounded-none' : 'rounded-lg'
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
                className={`min-h-[40px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isPivot ? 'rounded-none' : 'rounded-lg'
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

          {/* Battery & Performance Optimizations */}
          <div
            className={`p-5 border space-y-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <BatteryCharging className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Battery &amp; Performance
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Balance uninterrupted locked-screen listening, headphone controls, and all-day battery life
                </p>
              </div>
            </div>

            {/* Keep Playback Awake While Locked */}
            <div className="flex items-center justify-between gap-4 pt-2 border-t border-zinc-200/80 dark:border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Keep Playback Awake While Locked
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Keeps your phone&apos;s audio system awake only while music is actively playing, so songs don&apos;t stop after 1–2 tracks and headphone buttons keep working with the screen off. Turns off immediately when you pause, using zero extra standby battery.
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

            {/* Seamless Next-Song Preload */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-200/80 dark:border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                <Zap className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Seamless Next-Song Preload
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Gets only the very next song ready ahead of time so tracks switch instantly with the screen locked. Prevents the brief silent pause where Android may stop background playback.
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

            {/* Paused Lockscreen Standby Timeout */}
            <div className="pt-3 border-t border-zinc-200/80 dark:border-white/[0.06] space-y-2.5">
              <div className="flex items-start gap-3 min-w-0">
                <Clock className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Paused Lockscreen Standby
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Automatically clears the lockscreen player after music stays paused for this long so your phone can fully sleep. <strong className="font-semibold text-zinc-700 dark:text-zinc-200">Headphone tip:</strong> once cleared, pressing your headphone Play button won&apos;t resume until you reopen GrooveR—pick 15 or 30 min (or Off) if you often take longer breaks on headphones.
                  </p>
                </div>
              </div>
              <div
                role="radiogroup"
                aria-label="Paused lockscreen standby timeout"
                className="grid grid-cols-4 gap-2"
              >
                {(
                  [
                    { value: 0, label: 'Off' },
                    { value: 5, label: '5 min' },
                    { value: 15, label: '15 min' },
                    { value: 30, label: '30 min' },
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
                      className={`min-h-[40px] px-2.5 py-2 text-xs font-semibold font-mono-nums border transition-colors ${
                        isPivot ? 'rounded-none' : 'rounded-xl'
                      } ${
                        selected
                          ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-zinc-900 dark:text-white'
                          : 'bg-zinc-100 dark:bg-[#0D0F14] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/15'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hardware Audio Offload (Auto-Detach EQ) */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-200/80 dark:border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                <Cpu className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Hardware Audio Offload (Auto-Detach EQ)
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Lets your phone&apos;s built-in audio chip play music directly at lower power whenever the Equalizer is Flat and Visualizer is closed—no change to sound quality.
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

            {/* Reduce Glass Blur Effects */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-200/80 dark:border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                <Sparkles className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    Reduce Glass Blur Effects
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Uses crisp solid panels instead of live frosted-glass blur so browsing your library uses less graphics battery. Does not affect audio.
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

            {/* Phone OS Battery Tip */}
            <div
              className={`p-3.5 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200/80 dark:border-white/[0.06] flex items-start gap-2.5 ${
                isPivot ? 'rounded-none' : 'rounded-xl'
              }`}
            >
              <Info className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                <strong className="font-semibold text-zinc-900 dark:text-white">Phone stopping music after a few minutes locked?</strong> Some phones aggressively close background apps by default. Open your phone&apos;s <strong className="font-semibold text-zinc-900 dark:text-white">Settings → Apps → GrooveR → Battery usage</strong> and pick <strong className="font-semibold text-zinc-900 dark:text-white">Unrestricted / Allow background activity</strong>.
              </p>
            </div>
          </div>

          {/* Artist Photos Library Controls */}
          <div
            className={`p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <Sparkles className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Artist Photos</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {isFetchingArtistPhotos && artistPhotoProgressText
                    ? artistPhotoProgressText
                    : allArtists.length === 0
                      ? 'Add music to your library to fetch artist portraits online.'
                      : allMissingArtistPhotoCount > 0
                        ? `${allCachedArtistPhotoCount} cached · ${allMissingArtistPhotoCount} missing portraits`
                        : `All ${allCachedArtistPhotoCount} artist portraits cached`}
                </p>
              </div>
            </div>

            {allArtists.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isFetchingArtistPhotos ? (
                  <button
                    type="button"
                    onClick={onCancelFetchArtistPhotos}
                    className={`min-h-[42px] px-4 bg-black/[0.05] dark:bg-white/[0.08] border border-zinc-300 dark:border-white/20 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center gap-2 whitespace-nowrap ${
                      isPivot ? 'rounded-none' : 'rounded-xl'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5 fill-current text-[var(--accent-primary)]" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={allMissingArtistPhotoCount === 0}
                      onClick={() => onFetchAllArtistPhotos(allArtists, false)}
                      className={`min-h-[42px] px-3.5 border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                        isPivot ? 'rounded-none' : 'rounded-xl'
                      } ${
                        allMissingArtistPhotoCount > 0
                          ? 'bg-zinc-100 dark:bg-[#0D0F14] hover:bg-zinc-200 dark:hover:bg-white/[0.08] border-zinc-300 dark:border-white/15 text-zinc-900 dark:text-white'
                          : 'bg-zinc-100/60 dark:bg-[#0D0F14]/60 border-zinc-200 dark:border-white/[0.06] text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>
                        {allMissingArtistPhotoCount > 0
                          ? `Fetch Missing (${allMissingArtistPhotoCount})`
                          : 'All Cached'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={allCachedArtistPhotoCount === 0}
                      onClick={() => onFetchAllArtistPhotos(allArtists, true)}
                      className={`min-h-[42px] px-3.5 border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                        isPivot ? 'rounded-none' : 'rounded-xl'
                      } ${
                        allCachedArtistPhotoCount > 0
                          ? 'bg-zinc-100 dark:bg-[#0D0F14] hover:bg-zinc-200 dark:hover:bg-white/[0.08] border-zinc-300 dark:border-white/15 text-zinc-900 dark:text-white'
                          : 'bg-zinc-100/60 dark:bg-[#0D0F14]/60 border-zinc-200 dark:border-white/[0.06] text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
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
          {(() => {
            const baseBps = Math.max(32_000, (activeTrackBitrateKbps || 320) * 1000);
            const minBps = Math.round(baseBps * 0.5);
            const maxBps = Math.round(baseBps * 2.0);
            const stepBps = Math.max(1000, Math.round(baseBps * 0.01));
            const currentBps = Math.round(baseBps * playbackRate);

            return (
              <div
                className={`p-5 border space-y-3 ${
                  isPivot
                    ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                    : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Gauge className="w-4 h-4 text-[var(--accent-primary)]" />
                    <div>
                      <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Global Song Speed (bits/sec)</h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Adjust playback speed across all songs ({activeTrackBitrateKbps ? 'calibrated to active track' : '320,000 bps reference'})
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono-nums text-[var(--accent-soft)]">
                      {currentBps.toLocaleString()} bps · {playbackRate.toFixed(2)}×
                    </span>
                    {Math.abs(playbackRate - 1) > 0.005 && (
                      <button
                        type="button"
                        onClick={() => onChangePlaybackRate(1)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-zinc-200/80 dark:bg-white/[0.06] hover:bg-zinc-300/80 dark:hover:bg-white/[0.12] text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative h-9 flex items-center" data-no-pivot-swipe="true">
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
                  <span className="whitespace-nowrap">0.50× · {minBps.toLocaleString()} bps</span>
                  <span className="whitespace-nowrap">1.00× · {baseBps.toLocaleString()} bps</span>
                  <span className="whitespace-nowrap">2.00× · {maxBps.toLocaleString()} bps</span>
                </div>
              </div>
            );
          })()}

          {/* Equalizer DSP Shortcut */}
          <div
            className={`p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <SlidersHorizontal className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">5-Band Equalizer</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Configure audio DSP presets, preamp, and custom frequency bands
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenEq}
              className={`min-h-[44px] px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                isPivot ? 'rounded-none' : 'rounded-xl'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Open Equalizer</span>
            </button>
          </div>
        </section>
      )}

      {/* INFO VIEW */}
      {view === 'info' && (
        <section className="space-y-6">
          <div>
            {!isPivot && (
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
                Info
              </h1>
            )}
            <p className={`text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 ${isPivot ? '' : 'mt-1'}`}>
              App version, developer credit & release highlights
            </p>
          </div>

          {/* Hero App Identity Card */}
          <div
            className={`p-5 sm:p-6 border space-y-5 ${
              isPivot
                ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className={`w-16 h-16 shrink-0 overflow-hidden border border-zinc-200 dark:border-white/15 bg-zinc-950 flex items-center justify-center ${
                    isPivot ? 'rounded-none' : 'rounded-2xl'
                  }`}
                >
                  <img
                    src="/pwa-192x192.png"
                    alt="GrooveR app icon"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white tracking-tight">
                      GrooveR
                    </h2>
                    <span className="text-xs font-mono-nums font-semibold text-[var(--accent-soft)]">
                      v1.0.0
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 mt-1">
                    Pure offline hi-fi audio vault crafted for lossless playback, tactile gesture themes, and zero-cloud freedom.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const shareText =
                    'Listening offline with GrooveR — local hi-fi music vault with 5-band EQ & Metro Pivot UI.';
                  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                    void navigator
                      .share({
                        title: 'GrooveR — Offline Music Vault',
                        text: shareText,
                      })
                      .catch(() => {});
                  } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(shareText).then(() => {
                      setInfoStatusMsg('App summary copied to clipboard');
                    });
                  }
                }}
                className={`min-h-[44px] px-4 bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.1] border border-zinc-200 dark:border-white/[0.08] text-zinc-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <Share2 className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Share GrooveR</span>
              </button>
            </div>

            {infoStatusMsg && (
              <p className="text-xs font-medium text-[var(--accent-soft)] flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{infoStatusMsg}</span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                className={`p-4 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.06] ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <p className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">App Version</p>
                <p className="text-base font-bold font-mono-nums text-zinc-900 dark:text-white mt-1">
                  1.0.0
                </p>
              </div>
              <div
                className={`p-4 bg-zinc-100 dark:bg-[#0D0F14] border border-zinc-200 dark:border-white/[0.06] ${
                  isPivot ? 'rounded-none' : 'rounded-xl'
                }`}
              >
                <p className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Developer</p>
                <p className="text-base font-bold text-zinc-900 dark:text-white mt-1 truncate">
                  Shivam Garg
                </p>
              </div>
            </div>
          </div>

          {/* Release Highlights & Offline Privacy Manifesto */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">What&apos;s New in v1.0.0</h2>
              </div>
              <ul className="space-y-2 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                <li className="flex items-start gap-2">
                  <Headphones className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <span>Dual UI architecture: GrooveR Modern deck mode & Metro Pivot panoramic gestures with adjustable glide speed.</span>
                </li>
                <li className="flex items-start gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <span>5-Band parametric WebAudio equalizer with preamp gain and bitrate-calibrated global playback speed.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FolderPlus className="w-3.5 h-3.5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <span>Persistent music folder scanner with deduplicated incremental auto-scans on schedule.</span>
                </li>
              </ul>
            </div>

            <div
              className={`p-5 border space-y-3 ${
                isPivot
                  ? 'rounded-none bg-white dark:bg-black border-zinc-200 dark:border-white/15'
                  : 'rounded-2xl bg-white dark:bg-[#111318] border-zinc-200 dark:border-white/[0.07]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Zero-Cloud Privacy Pledge</h2>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                GrooveR runs 100% locally on your device. No account sign-in, no background analytics, no ads, and no audio uploads leave your phone or computer.
              </p>
              <div className="pt-1 text-xs font-mono-nums text-zinc-500 dark:text-zinc-400">
                Vault status: {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} · {formatBytes(storageStats.totalAudioBytes)} stored locally
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );

  const isRestingAtCenter =
    !isPivotSwiping &&
    !pivotCommitState &&
    !pivotSettlingSide &&
    pivotSwipeX === 0;

  return (
    <div
      ref={pivotSectionRef}
      onPointerDown={handlePivotPointerDown}
      onPointerMove={handlePivotPointerMove}
      onPointerUp={finishPivotSwipe}
      onPointerCancel={cancelPivotSwipe}
      onClickCapture={(e) => {
        if (pivotSuppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      className={`px-4 sm:px-8 max-w-7xl mx-auto space-y-5 ${
        isPivot ? 'pt-0 pb-5 sm:pb-7 touch-pan-y select-none' : 'py-5 sm:py-7'
      }`}
    >
      {isPivot ? (
        <PivotHeader
          activeView={activeView}
          swipeOffsetX={pivotSwipeX}
          isSwiping={isPivotSwiping}
          containerWidth={pivotContainerWidth}
          isInDrilldown={isInDrilldown}
          skipHeaderSlide={skipHeaderSlide}
          swipeDurationMs={swipeDurationMs}
          onSelectView={(v) => {
            resetDrilldowns();
            onSelectView(v);
          }}
          onResetDrilldown={resetDrilldowns}
        />
      ) : (
        <>
          {/* Mobile Compact Header */}
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <span className="font-display text-xl font-bold text-zinc-900 dark:text-white">GrooveR</span>
            <div className="flex items-center gap-1.5">
              <OfflineIndicator />
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={onOpenEq}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.05] dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
                aria-label="Open equalizer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[var(--accent-primary)]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDrilldowns();
                  onSelectView('info');
                }}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                  activeView === 'info'
                    ? 'bg-[var(--accent-tint)] text-[var(--accent-primary)]'
                    : 'bg-black/[0.05] dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white'
                }`}
                aria-label="App info"
              >
                <Info className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.05] dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
                aria-label="Open settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onImportFiles}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Desktop Top Context Strip */}
          <div className="hidden lg:flex items-center justify-between gap-6">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search songs, albums, artists, or genres"
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.08] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <div className="flex items-center gap-3">
              {isImporting && importProgressText && (
                <span className="text-xs font-mono-nums text-[var(--accent-soft)]">{importProgressText}</span>
              )}
              <OfflineIndicator />
            </div>
          </div>

          {/* Mobile Search Bar */}
          {activeView !== 'offline' && activeView !== 'settings' && activeView !== 'info' && (
            <div className="relative lg:hidden">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search offline library"
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#111318] border border-zinc-200 dark:border-white/[0.08] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          )}
        </>
      )}

      {isPivot && isImporting && importProgressText && (
        <p className="text-xs font-mono-nums text-[var(--accent-soft)]">{importProgressText}</p>
      )}

      <div className={isPivot ? 'relative overflow-x-clip' : undefined}>
        <div
          key={isPivot ? activeView : 'default'}
          style={{
            transform: isPivot ? `translate3d(${pivotSwipeX}px, 0, 0)` : undefined,
            willChange: isPivot && (isPivotSwiping || !isRestingAtCenter) ? 'transform' : 'auto',
            transition:
              isPivotSwiping || isRestingAtCenter
                ? 'none'
                : `transform ${swipeDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          <div
            ref={pivotTapEnterRef}
            style={{
              willChange:
                isPivot && (Boolean(previewViewId) || isPivotSwiping) ? 'transform' : 'auto',
            }}
          >
            {renderTabView(activeView, false)}
          </div>
        </div>

        {isPivot && previewViewId && (
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(${previewOffsetX}px, 0, 0)`,
              transition: isPivotSwiping
                ? 'none'
                : `transform ${swipeDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
            className="absolute inset-x-0 top-0 pointer-events-none select-none will-change-transform"
          >
            {renderTabView(previewViewId, true)}
          </div>
        )}
      </div>

      {/* Metro Pivot A–Z Quick-Jump Overlay */}
      {isPivot && pivotJumpOpen && (
        <div
          className="fixed inset-0 z-50 bg-white/95 dark:bg-black/95 flex flex-col justify-between p-6 sm:p-10"
          role="dialog"
          aria-modal="true"
          aria-label="Jump to letter"
          data-no-pivot-swipe="true"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
              Jump to {pivotJumpOpen}
            </span>
            <button
              type="button"
              onClick={() => setPivotJumpOpen(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-zinc-300 dark:border-white/20 text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
              aria-label="Close letter jump grid"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="my-auto grid grid-cols-4 sm:grid-cols-7 gap-2.5 max-w-xl mx-auto w-full">
            {PIVOT_ALPHA_KEYS.map((letter) => {
              const hasItems = pivotJumpLetters.has(letter);
              return (
                <button
                  key={letter}
                  type="button"
                  disabled={!hasItems}
                  onClick={() => handleJumpToLetter(letter)}
                  className={`aspect-square flex items-end justify-start pl-3 pb-2 text-2xl sm:text-3xl font-light lowercase rounded-none transition ${
                    hasItems
                      ? 'bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] active:scale-95'
                      : 'bg-zinc-200/80 dark:bg-[#12151B] text-zinc-400 dark:text-zinc-600 cursor-default'
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>

          <div className="h-4" />
        </div>
      )}
    </div>
  );
};
