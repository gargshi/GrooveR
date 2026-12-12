import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArtistPhotoModal } from './components/ArtistPhotoModal';
import { EqualizerModal } from './components/EqualizerModal';
import { LibraryViews } from './components/LibraryViews';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NowPlayingSheet } from './components/NowPlayingSheet';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistModal } from './components/PlaylistModal';
import { QueueDrawer } from './components/QueueDrawer';
import { SettingsModal } from './components/SettingsModal';
import { SidebarNav } from './components/SidebarNav';
import { SmartPlaylistModal } from './components/SmartPlaylistModal';
import { TrackEditorModal } from './components/TrackEditorModal';
import {
  fetchBestArtistPhotoDataUrl,
  isLookupEligibleArtist,
  normalizeArtistKey,
} from './lib/artistPhotoLookup';
import { GrooveAudioEngine } from './lib/audioEngine';
import {
  applyAppFont,
  applyButtonColorScheme,
  applyColorMode,
  applyReduceVisualEffects,
  applyUiScale,
} from './lib/fonts';
import { buildArtistSummaries } from './lib/formatters';
import {
  clearOfflineLibrary,
  clearScanFolderHandle,
  DEFAULT_SETTINGS,
  deleteArtistPhoto,
  deletePlaylist,
  deleteTrackWithAudio,
  getAllArtistPhotos,
  getAllPlaylists,
  getAllTracks,
  getStorageStats,
  getTrackAudioBlob,
  loadScanFolderHandle,
  loadSettings,
  saveArtistPhoto,
  savePlaylist,
  saveScanFolderHandle,
  saveSettings,
  saveTrackWithAudio,
  updateTrackRecord,
} from './lib/idb';
import { fetchBestTrackMetadata } from './lib/metadataLookup';
import { parseAudioFileToTrack } from './lib/metadataParser';
import { base64ToFile, getNativeFolderScannerPlugin } from './lib/nativeFolderScanner';
import {
  ArtistsDisplayMode,
  ArtistSummary,
  AutoScanInterval,
  ButtonColorScheme,
  ColorMode,
  EqSettings,
  FontOption,
  LibraryView,
  PauseStandbyTimeoutMinutes,
  PersistedSettings,
  Playlist,
  RepeatMode,
  SmartPlaylistRules,
  SongsDisplayMode,
  StorageEstimateInfo,
  SwipeSpeedOption,
  Track,
  TrackMetadataUpdate,
  UiScaleOption,
  UiTheme,
} from './types/music';

const AUDIO_EXT_REGEX = /\.(mp3|flac|wav|m4a|aac|ogg|opus|webm)$/i;
const SLEEP_STEPS = [null, 15, 30, 45, 60] as const;

interface DirectoryHandleLike {
  kind: 'directory' | 'file';
  name: string;
  values?: () => AsyncIterable<DirectoryHandleLike>;
  getFile?: () => Promise<File>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

function isCrossOriginOrFramed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isAndroidUserAgent(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

async function collectAudioFilesFromDirectoryHandle(
  dirHandle: DirectoryHandleLike
): Promise<File[]> {
  const collected: File[] = [];
  if (!dirHandle.values) return collected;

  const walk = async (dir: DirectoryHandleLike) => {
    if (!dir.values) return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file' && entry.getFile) {
        try {
          const file = await entry.getFile();
          if (file.type.startsWith('audio/') || AUDIO_EXT_REGEX.test(file.name)) {
            collected.push(file);
          }
        } catch {
          // Ignore unreadable individual entries
        }
      } else if (entry.kind === 'directory') {
        await walk(entry);
      }
    }
  };

  await walk(dirHandle);
  return collected;
}

export default function App() {
  const engineRef = useRef<GrooveAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new GrooveAudioEngine();
  }
  const engine = engineRef.current;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [isHydrated, setIsHydrated] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [settings, setSettings] = useState<PersistedSettings>(DEFAULT_SETTINGS);
  const [storageStats, setStorageStats] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 4 * 1024 * 1024 * 1024,
    trackCount: 0,
    totalAudioBytes: 0,
  });

  const [activeView, setActiveView] = useState<LibraryView>('songs');
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);

  // Playback & Queue state
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);

  // Shuffle playback history & non-repeating cycle tracking (track-ID based)
  const shuffleHistoryIdsRef = useRef<string[]>([]);
  const shuffleHistoryPosRef = useRef<number>(-1);
  const shufflePlayedIdsRef = useRef<Set<string>>(new Set());
  const pendingNextShuffleIdRef = useRef<string | null>(null);
  const playRequestTokenRef = useRef<number>(0);

  // Overlays & Modals
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [isEqOpen, setIsEqOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editingArtist, setEditingArtist] = useState<ArtistSummary | null>(null);
  const [artistPhotos, setArtistPhotos] = useState<Record<string, string>>({});
  const [isFetchingArtistPhotos, setIsFetchingArtistPhotos] = useState(false);
  const [artistPhotoProgressText, setArtistPhotoProgressText] = useState<string | null>(null);
  const [playlistModalState, setPlaylistModalState] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    playlist?: Playlist;
  }>({ open: false, mode: 'create' });
  const [smartPlaylistModalState, setSmartPlaylistModalState] = useState<{
    open: boolean;
    editingPlaylist?: Playlist | null;
  }>({ open: false, editingPlaylist: null });

  // Sleep Timer
  const [sleepRemainingMin, setSleepRemainingMin] = useState<number | null>(null);

  // Import & Drag states
  const [isImporting, setIsImporting] = useState(false);
  const [importProgressText, setImportProgressText] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const libraryBackHandlerRef = useRef<(() => boolean) | null>(null);
  const handleHardwareBackRef = useRef<() => boolean>(() => false);
  const tracksRef = useRef<Track[]>(tracks);
  tracksRef.current = tracks;
  const queueIdsRef = useRef<string[]>(queueIds);
  queueIdsRef.current = queueIds;
  const currentQueueIndexRef = useRef<number>(currentQueueIndex);
  currentQueueIndexRef.current = currentQueueIndex;
  const scanFolderNameRef = useRef<string | null>(settings.scanFolderName);
  scanFolderNameRef.current = settings.scanFolderName;
  const isImportingRef = useRef(false);
  const scanFolderHandleRef = useRef<DirectoryHandleLike | null>(null);
  const nativeFolderUriRef = useRef<string | null>(null);
  const fallbackFolderFilesRef = useRef<File[] | null>(null);
  const pendingAndroidFolderPickRef = useRef(false);
  const cancelArtistFetchRef = useRef(false);
  const artistPhotosRef = useRef<Record<string, string>>(artistPhotos);
  artistPhotosRef.current = artistPhotos;
  const manualArtistKeysRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const refreshStorageStats = useCallback(async (trackList: Track[]) => {
    const stats = await getStorageStats(trackList);
    setStorageStats(stats);
  }, []);

  // Hydrate library from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [
          loadedTracks,
          loadedPlaylists,
          loadedSettings,
          loadedFolderHandle,
          loadedArtistPhotos,
        ] = await Promise.all([
          getAllTracks(),
          getAllPlaylists(),
          loadSettings(),
          loadScanFolderHandle<DirectoryHandleLike>(),
          getAllArtistPhotos(),
        ]);
        if (cancelled) return;
        scanFolderHandleRef.current = loadedFolderHandle;

        const photoMap: Record<string, string> = {};
        const manualSet = new Set<string>();
        for (const rec of loadedArtistPhotos) {
          if (rec.key && rec.photoDataUrl) {
            photoMap[rec.key] = rec.photoDataUrl;
            if (rec.isManual || rec.source === 'Custom Upload') {
              manualSet.add(rec.key);
            }
          }
        }
        manualArtistKeysRef.current = manualSet;
        setArtistPhotos(photoMap);

        const nativePlugin = getNativeFolderScannerPlugin();
        if (nativePlugin) {
          try {
            const savedNative = await nativePlugin.getSavedFolder();
            if (!cancelled && savedNative?.uri) {
              nativeFolderUriRef.current = savedNative.uri;
              if (savedNative.folderName && !loadedSettings.scanFolderName) {
                loadedSettings.scanFolderName = savedNative.folderName;
              }
            }
          } catch {
            // Ignore native plugin hydration fallback
          }
        }

        // Clean up any legacy sample tracks if present
        const legacySamples = loadedTracks.filter((t) => t.isSample);
        if (legacySamples.length > 0) {
          await Promise.all(legacySamples.map((t) => deleteTrackWithAudio(t.id)));
        }
        const realTracks = loadedTracks.filter((t) => !t.isSample);
        const sortedTracks = [...realTracks].sort((a, b) => b.addedAt - a.addedAt);
        setTracks(sortedTracks);
        setPlaylists(loadedPlaylists.sort((a, b) => b.updatedAt - a.updatedAt));
        setSettings(loadedSettings);
        applyAppFont(loadedSettings.fontFamily);
        applyUiScale(loadedSettings.uiScale);
        applyColorMode(loadedSettings.colorMode);
        applyButtonColorScheme(loadedSettings.buttonColorScheme, loadedSettings.colorMode);
        applyReduceVisualEffects(loadedSettings.reduceVisualEffects);
        engine.setHardwareAudioBypass(loadedSettings.hardwareAudioBypass);
        engine.setKeepPlaybackWakeLock(loadedSettings.backgroundPlaybackWakeLock);
        engine.setVolume(loadedSettings.volume, loadedSettings.isMuted);
        engine.setPlaybackRate(loadedSettings.playbackRate);
        engine.applyEq(loadedSettings.eq);
        await refreshStorageStats(sortedTracks);

        if (sortedTracks.length > 0) {
          setQueueIds(sortedTracks.map((t) => t.id));
          if (loadedSettings.lastTrackId) {
            const idx = sortedTracks.findIndex((t) => t.id === loadedSettings.lastTrackId);
            if (idx >= 0) {
              setCurrentQueueIndex(idx);
              const seedId = sortedTracks[idx].id;
              shuffleHistoryIdsRef.current = [seedId];
              shuffleHistoryPosRef.current = 0;
              shufflePlayedIdsRef.current = new Set([seedId]);
              const blob = await getTrackAudioBlob(sortedTracks[idx].id);
              if (blob && !cancelled) {
                await engine.loadBlob(blob, false);
                setDuration(sortedTracks[idx].duration);
              }
            }
          }
        }
      } finally {
        if (!cancelled) setIsHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [engine, refreshStorageStats]);

  // Apply active font, UI scale, button color scheme, and playback speed whenever changed
  useEffect(() => {
    applyAppFont(settings.fontFamily);
  }, [settings.fontFamily]);

  useEffect(() => {
    applyUiScale(settings.uiScale);
  }, [settings.uiScale]);

  useEffect(() => {
    applyColorMode(settings.colorMode);
  }, [settings.colorMode]);

  useEffect(() => {
    applyButtonColorScheme(settings.buttonColorScheme, settings.colorMode);
  }, [settings.buttonColorScheme, settings.colorMode]);

  useEffect(() => {
    if (
      settings.colorMode !== 'system' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      applyColorMode('system');
      applyButtonColorScheme(settings.buttonColorScheme, 'system');
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemThemeChange);
      return () => media.removeEventListener('change', onSystemThemeChange);
    }
    media.addListener(onSystemThemeChange);
    return () => media.removeListener(onSystemThemeChange);
  }, [settings.colorMode, settings.buttonColorScheme]);

  useEffect(() => {
    engine.setPlaybackRate(settings.playbackRate);
  }, [engine, settings.playbackRate]);

  useEffect(() => {
    applyReduceVisualEffects(settings.reduceVisualEffects);
  }, [settings.reduceVisualEffects]);

  useEffect(() => {
    engine.setHardwareAudioBypass(settings.hardwareAudioBypass);
  }, [engine, settings.hardwareAudioBypass]);

  useEffect(() => {
    engine.setKeepPlaybackWakeLock(settings.backgroundPlaybackWakeLock);
  }, [engine, settings.backgroundPlaybackWakeLock]);

  // Auto-hide scrollbars after 5 seconds of inactivity; reveal immediately on any action
  useEffect(() => {
    let hideTimer: number | null = null;
    const root = document.documentElement;

    const scheduleHide = () => {
      if (root.classList.contains('scrollbars-hidden')) {
        root.classList.remove('scrollbars-hidden');
      }
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      hideTimer = window.setTimeout(() => {
        root.classList.add('scrollbars-hidden');
      }, 5000);
    };

    scheduleHide();

    const passiveEvents: Array<keyof WindowEventMap> = [
      'wheel',
      'touchstart',
      'touchmove',
      'pointerdown',
      'pointermove',
      'keydown',
    ];

    window.addEventListener('scroll', scheduleHide, { capture: true, passive: true });
    for (const ev of passiveEvents) {
      window.addEventListener(ev, scheduleHide, { passive: true });
    }

    return () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      root.classList.remove('scrollbars-hidden');
      window.removeEventListener('scroll', scheduleHide, true);
      for (const ev of passiveEvents) {
        window.removeEventListener(ev, scheduleHide);
      }
    };
  }, []);

  handleHardwareBackRef.current = () => {
    if (editingArtist !== null) {
      setEditingArtist(null);
      return true;
    }
    if (editingTrack !== null) {
      setEditingTrack(null);
      return true;
    }
    if (smartPlaylistModalState.open) {
      setSmartPlaylistModalState({ open: false, editingPlaylist: null });
      return true;
    }
    if (playlistModalState.open) {
      setPlaylistModalState({ open: false, mode: 'create' });
      return true;
    }
    if (isEqOpen) {
      setIsEqOpen(false);
      return true;
    }
    if (isQueueOpen) {
      setIsQueueOpen(false);
      return true;
    }
    if (isSettingsOpen) {
      setIsSettingsOpen(false);
      return true;
    }
    if (isNowPlayingOpen) {
      setIsNowPlayingOpen(false);
      return true;
    }
    if (libraryBackHandlerRef.current?.()) {
      return true;
    }
    return false;
  };

  // Native Android & browser Back button handling: close sub-screens/modals, do nothing on main pages
  useEffect(() => {
    const onNativeBack = () => {
      handleHardwareBackRef.current();
    };
    window.addEventListener('grooverBackPressed', onNativeBack);

    const isNativeCapacitor = Boolean(
      (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );

    if (isNativeCapacitor) {
      return () => {
        window.removeEventListener('grooverBackPressed', onNativeBack);
      };
    }

    const ensureHistoryGuard = () => {
      try {
        if ((window.history.state as { grooverGuard?: boolean } | null)?.grooverGuard !== true) {
          window.history.pushState({ grooverGuard: true }, '');
        }
      } catch {
        // Ignore restricted history API contexts
      }
    };

    const onPopState = () => {
      handleHardwareBackRef.current();
      ensureHistoryGuard();
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('pointerdown', ensureHistoryGuard, { passive: true });
    window.addEventListener('keydown', ensureHistoryGuard, { passive: true });

    return () => {
      window.removeEventListener('grooverBackPressed', onNativeBack);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pointerdown', ensureHistoryGuard);
      window.removeEventListener('keydown', ensureHistoryGuard);
    };
  }, []);

  // Persist settings helper
  const updateSettings = useCallback(
    (updater: (prev: PersistedSettings) => PersistedSettings) => {
      setSettings((prev) => {
        const next = updater(prev);
        void saveSettings(next);
        return next;
      });
    },
    []
  );

  const trackMap = useMemo(() => {
    const m = new Map<string, Track>();
    for (const t of tracks) m.set(t.id, t);
    return m;
  }, [tracks]);

  const queueTracks = useMemo(
    () => queueIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)),
    [queueIds, trackMap]
  );

  const currentTrack = useMemo(() => {
    if (currentQueueIndex < 0 || currentQueueIndex >= queueTracks.length) return null;
    return queueTracks[currentQueueIndex];
  }, [queueTracks, currentQueueIndex]);

  const mediaStateRef = useRef({
    track: currentTrack,
    duration,
    isPlaying,
    lockscreenWidget: settings.lockscreenWidget,
  });
  mediaStateRef.current = {
    track: currentTrack,
    duration,
    isPlaying,
    lockscreenWidget: settings.lockscreenWidget,
  };
  const currentTrackRef = useRef<Track | null>(currentTrack);
  currentTrackRef.current = currentTrack;

  const syncMediaPosition = useCallback(
    (posOverride?: number, durOverride?: number, playingOverride?: boolean) => {
      const state = mediaStateRef.current;
      if (!state.lockscreenWidget || !state.track) return;
      const audio = engine.element;
      const resolvedDuration =
        durOverride !== undefined && Number.isFinite(durOverride) && durOverride > 0
          ? durOverride
          : Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : state.duration > 0
          ? state.duration
          : state.track.duration || 0;
      const resolvedPos =
        posOverride !== undefined && Number.isFinite(posOverride)
          ? posOverride
          : Number.isFinite(audio.currentTime)
          ? audio.currentTime
          : 0;
      const resolvedPlaying =
        playingOverride !== undefined ? playingOverride : state.isPlaying;
      engine.updatePositionState(
        resolvedPos,
        resolvedDuration,
        resolvedPlaying,
        state.lockscreenWidget
      );
    },
    [engine]
  );

  const resolveUpcomingTrackId = useCallback((): string | null => {
    if (queueIds.length === 0 || currentQueueIndex < 0) return null;
    if (settings.repeat === 'one') return null;

    if (settings.shuffle && queueIds.length > 1) {
      for (let p = shuffleHistoryPosRef.current + 1; p < shuffleHistoryIdsRef.current.length; p++) {
        const candidateId = shuffleHistoryIdsRef.current[p];
        if (queueIds.includes(candidateId)) {
          return candidateId;
        }
      }

      const activeId =
        currentQueueIndex >= 0 && currentQueueIndex < queueIds.length
          ? queueIds[currentQueueIndex]
          : undefined;

      if (pendingNextShuffleIdRef.current) {
        const existingIdx = queueIds.indexOf(pendingNextShuffleIdRef.current);
        if (
          existingIdx >= 0 &&
          existingIdx !== currentQueueIndex &&
          (settings.shuffleRepeatPlayed || !shufflePlayedIdsRef.current.has(pendingNextShuffleIdRef.current))
        ) {
          return pendingNextShuffleIdRef.current;
        }
        pendingNextShuffleIdRef.current = null;
      }

      let candidateIndices: number[] = [];
      if (settings.shuffleRepeatPlayed) {
        for (let i = 0; i < queueIds.length; i++) {
          if (i !== currentQueueIndex) candidateIndices.push(i);
        }
      } else {
        for (let i = 0; i < queueIds.length; i++) {
          if (i !== currentQueueIndex && !shufflePlayedIdsRef.current.has(queueIds[i])) {
            candidateIndices.push(i);
          }
        }
        if (candidateIndices.length === 0 && settings.repeat === 'all') {
          for (let i = 0; i < queueIds.length; i++) {
            if (i !== currentQueueIndex && queueIds[i] !== activeId) {
              candidateIndices.push(i);
            }
          }
        }
      }

      if (candidateIndices.length === 0) return null;
      const pickedId = queueIds[candidateIndices[Math.floor(Math.random() * candidateIndices.length)]];
      pendingNextShuffleIdRef.current = pickedId;
      return pickedId;
    }

    const nextIdx = currentQueueIndex + 1;
    if (nextIdx < queueIds.length) {
      return queueIds[nextIdx];
    }
    if (settings.repeat === 'all' && queueIds.length > 0) {
      return queueIds[0];
    }
    return null;
  }, [
    queueIds,
    currentQueueIndex,
    settings.repeat,
    settings.shuffle,
    settings.shuffleRepeatPlayed,
  ]);

  // Preload next track blob while playing so lockscreen track transitions run synchronously with zero dead air
  useEffect(() => {
    if (!settings.preloadNextTrack) {
      engine.clearPreloadedNext();
      return;
    }
    if (!isPlaying || !currentTrack) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const upcomingId = resolveUpcomingTrackId();
      if (!upcomingId || upcomingId === currentTrack.id) {
        engine.clearPreloadedNext();
        return;
      }
      engine.clearPreloadedNext(upcomingId);
      if (engine.hasPreloadedTrack(upcomingId)) return;

      void getTrackAudioBlob(upcomingId)
        .then((blob) => {
          if (!cancelled && blob && settings.preloadNextTrack) {
            engine.preloadNextBlob(upcomingId, blob);
          }
        })
        .catch(() => {});
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    engine,
    isPlaying,
    currentTrack,
    settings.preloadNextTrack,
    resolveUpcomingTrackId,
  ]);

  const playQueueAtIndex = useCallback(
    async (
      idx: number,
      customQueue?: string[],
      historyMode: 'reset' | 'push' | 'preserve' = 'push'
    ) => {
      const targetQueue = customQueue ?? queueIds;
      if (idx < 0 || idx >= targetQueue.length) return;
      const trackId = targetQueue[idx];
      const trk = trackMap.get(trackId);
      if (!trk) return;

      const reqToken = ++playRequestTokenRef.current;
      pendingNextShuffleIdRef.current = null;

      // Attempt synchronous handoff from preloaded next-track blob URL first (avoids Android WebView background play blocks)
      const preloadedPlayPromise = engine.playPreloadedIfAvailable(trackId, true);
      let loadedBlob: Blob | null = null;
      if (!preloadedPlayPromise) {
        loadedBlob = await getTrackAudioBlob(trackId);
        if (playRequestTokenRef.current !== reqToken) return;
        if (!loadedBlob) {
          showToast('Audio file missing from offline vault');
          return;
        }
      }

      if (customQueue || historyMode === 'reset') {
        shuffleHistoryIdsRef.current = [trackId];
        shuffleHistoryPosRef.current = 0;
        shufflePlayedIdsRef.current = new Set([trackId]);
      } else if (historyMode === 'push') {
        const truncated = shuffleHistoryIdsRef.current.slice(
          0,
          Math.max(0, shuffleHistoryPosRef.current + 1)
        );
        if (truncated[truncated.length - 1] !== trackId) {
          truncated.push(trackId);
        }
        shuffleHistoryIdsRef.current = truncated;
        shuffleHistoryPosRef.current = truncated.length - 1;
        shufflePlayedIdsRef.current.add(trackId);
      } else {
        shufflePlayedIdsRef.current.add(trackId);
      }

      setCurrentQueueIndex(idx);
      setDuration(trk.duration);

      try {
        engine.applyEq(settings.eq);
        engine.setVolume(settings.volume, settings.isMuted);
        engine.setPlaybackRate(settings.playbackRate);

        try {
          if (preloadedPlayPromise) {
            await preloadedPlayPromise;
          } else if (loadedBlob) {
            await engine.loadBlob(loadedBlob, true);
          }
        } catch (firstErr) {
          if (playRequestTokenRef.current !== reqToken) return;
          await new Promise((r) => window.setTimeout(r, 160));
          if (playRequestTokenRef.current !== reqToken) return;
          try {
            await engine.play();
          } catch {
            throw firstErr;
          }
        }

        if (playRequestTokenRef.current !== reqToken) return;
        setIsPlaying(true);

        const updated: Track = {
          ...trk,
          playCount: (trk.playCount || 0) + 1,
          lastPlayedAt: Date.now(),
        };
        setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        void updateTrackRecord(updated);
        updateSettings((prev) => ({ ...prev, lastTrackId: trk.id }));
      } catch {
        if (playRequestTokenRef.current === reqToken) {
          setIsPlaying(false);
        }
      }
    },
    [queueIds, trackMap, engine, settings.eq, settings.volume, settings.isMuted, settings.playbackRate, showToast, updateSettings]
  );

  const handleToggleShuffle = useCallback(() => {
    const nextShuffle = !settings.shuffle;
    pendingNextShuffleIdRef.current = null;
    if (nextShuffle) {
      const seedId =
        currentQueueIndex >= 0 && currentQueueIndex < queueIds.length
          ? queueIds[currentQueueIndex]
          : undefined;
      shuffleHistoryIdsRef.current = seedId ? [seedId] : [];
      shuffleHistoryPosRef.current = seedId ? 0 : -1;
      shufflePlayedIdsRef.current = new Set(seedId ? [seedId] : []);
    }
    updateSettings((prev) => ({ ...prev, shuffle: !prev.shuffle }));
  }, [settings.shuffle, currentQueueIndex, queueIds, updateSettings]);

  const handleNext = useCallback(() => {
    if (queueTracks.length === 0) return;

    if (settings.repeat === 'one' && currentQueueIndex >= 0) {
      engine.seek(0);
      syncMediaPosition(0, undefined, true);
      void engine.play();
      return;
    }

    if (settings.shuffle && queueIds.length > 1) {
      // If user stepped backward in shuffle history, Next moves deterministically forward through visited history
      while (shuffleHistoryPosRef.current < shuffleHistoryIdsRef.current.length - 1) {
        shuffleHistoryPosRef.current += 1;
        const targetId = shuffleHistoryIdsRef.current[shuffleHistoryPosRef.current];
        const targetIdx = queueIds.indexOf(targetId);
        if (targetIdx >= 0) {
          void playQueueAtIndex(targetIdx, undefined, 'preserve');
          return;
        }
      }

      const activeId =
        currentQueueIndex >= 0 && currentQueueIndex < queueIds.length
          ? queueIds[currentQueueIndex]
          : undefined;
      if (activeId) {
        shufflePlayedIdsRef.current.add(activeId);
      }

      const plannedId = pendingNextShuffleIdRef.current;
      pendingNextShuffleIdRef.current = null;
      if (plannedId) {
        const plannedIdx = queueIds.indexOf(plannedId);
        if (
          plannedIdx >= 0 &&
          plannedIdx !== currentQueueIndex &&
          (settings.shuffleRepeatPlayed || !shufflePlayedIdsRef.current.has(plannedId))
        ) {
          shufflePlayedIdsRef.current.add(plannedId);
          const prefix = shuffleHistoryIdsRef.current.slice(
            0,
            Math.max(0, shuffleHistoryPosRef.current + 1)
          );
          prefix.push(plannedId);
          shuffleHistoryIdsRef.current = prefix;
          shuffleHistoryPosRef.current = prefix.length - 1;
          void playQueueAtIndex(plannedIdx, undefined, 'preserve');
          return;
        }
      }

      let candidateIndices: number[] = [];

      if (settings.shuffleRepeatPlayed) {
        // User allowed repeating already heard songs in the shuffled list
        for (let i = 0; i < queueIds.length; i++) {
          if (i !== currentQueueIndex) {
            candidateIndices.push(i);
          }
        }
      } else {
        // Play only tracks that have not been heard yet in this shuffled pass
        for (let i = 0; i < queueIds.length; i++) {
          if (i !== currentQueueIndex && !shufflePlayedIdsRef.current.has(queueIds[i])) {
            candidateIndices.push(i);
          }
        }

        // Once every track in the shuffled list has been heard:
        if (candidateIndices.length === 0) {
          if (settings.repeat === 'all') {
            shufflePlayedIdsRef.current = new Set(activeId ? [activeId] : []);
            candidateIndices = [];
            for (let i = 0; i < queueIds.length; i++) {
              if (i !== currentQueueIndex && queueIds[i] !== activeId) {
                candidateIndices.push(i);
              }
            }
          } else {
            engine.pause();
            setIsPlaying(false);
            showToast('Finished shuffled list');
            return;
          }
        }
      }

      if (candidateIndices.length > 0) {
        const nextIdx = candidateIndices[Math.floor(Math.random() * candidateIndices.length)];
        const nextId = queueIds[nextIdx];
        shufflePlayedIdsRef.current.add(nextId);
        const prefix = shuffleHistoryIdsRef.current.slice(
          0,
          Math.max(0, shuffleHistoryPosRef.current + 1)
        );
        prefix.push(nextId);
        shuffleHistoryIdsRef.current = prefix;
        shuffleHistoryPosRef.current = prefix.length - 1;
        void playQueueAtIndex(nextIdx, undefined, 'preserve');
      }
      return;
    }

    const nextIdx = currentQueueIndex + 1;
    if (nextIdx < queueTracks.length) {
      void playQueueAtIndex(nextIdx, undefined, 'push');
    } else if (settings.repeat === 'all') {
      void playQueueAtIndex(0, undefined, 'push');
    } else {
      engine.pause();
      setIsPlaying(false);
    }
  }, [
    queueTracks.length,
    queueIds,
    settings.repeat,
    settings.shuffle,
    settings.shuffleRepeatPlayed,
    currentQueueIndex,
    engine,
    playQueueAtIndex,
    showToast,
    syncMediaPosition,
  ]);

  const handlePrev = useCallback(() => {
    if (queueTracks.length === 0) return;
    if ((engine.element.currentTime || 0) > 3) {
      engine.seek(0);
      syncMediaPosition(0);
      return;
    }

    if (settings.shuffle) {
      // Deterministic backward navigation through actual played songs (never randomized)
      while (shuffleHistoryPosRef.current > 0) {
        shuffleHistoryPosRef.current -= 1;
        const targetId = shuffleHistoryIdsRef.current[shuffleHistoryPosRef.current];
        const targetIdx = queueIds.indexOf(targetId);
        if (targetIdx >= 0) {
          void playQueueAtIndex(targetIdx, undefined, 'preserve');
          return;
        }
      }
      engine.seek(0);
      syncMediaPosition(0);
      return;
    }

    const prevIdx =
      currentQueueIndex - 1 >= 0
        ? currentQueueIndex - 1
        : settings.repeat === 'all'
        ? queueTracks.length - 1
        : 0;
    void playQueueAtIndex(prevIdx, undefined, 'push');
  }, [
    queueTracks.length,
    queueIds,
    currentQueueIndex,
    settings.shuffle,
    settings.repeat,
    engine,
    playQueueAtIndex,
    syncMediaPosition,
  ]);

  const handleTogglePlay = useCallback(async () => {
    if (!currentTrack) {
      if (tracks.length > 0) {
        const ids = tracks.map((t) => t.id);
        setQueueIds(ids);
        await playQueueAtIndex(0, ids);
      }
      return;
    }

    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      try {
        await engine.play();
        engine.applyEq(settings.eq);
        setIsPlaying(true);
      } catch {
        // Fallback reload blob if audio src was cleared
        const blob = await getTrackAudioBlob(currentTrack.id);
        if (blob) {
          await engine.loadBlob(blob, true);
          setIsPlaying(true);
        }
      }
    }
  }, [currentTrack, tracks, isPlaying, engine, settings.eq, playQueueAtIndex]);

  // Audio Element Event Binding (uses engine listener registry so listeners survive hardware DSP offload)
  useEffect(() => {
    const onDurationResolved = () => {
      const audio = engine.element;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        syncMediaPosition(audio.currentTime || 0, audio.duration, !audio.paused);
      }
    };
    const onSeeked = () => {
      const audio = engine.element;
      const pos = audio.currentTime || 0;
      syncMediaPosition(pos, undefined, !audio.paused);
    };
    const onRateChange = () => {
      const audio = engine.element;
      syncMediaPosition(audio.currentTime || 0, undefined, !audio.paused);
    };
    const onPlay = () => {
      const audio = engine.element;
      setIsPlaying(true);
      syncMediaPosition(audio.currentTime || 0, undefined, true);
    };
    const onPause = () => {
      const audio = engine.element;
      setIsPlaying(false);
      syncMediaPosition(audio.currentTime || 0, undefined, false);
    };
    const onEnded = () => handleNext();

    engine.addAudioListener('loadedmetadata', onDurationResolved);
    engine.addAudioListener('durationchange', onDurationResolved);
    engine.addAudioListener('seeked', onSeeked);
    engine.addAudioListener('ratechange', onRateChange);
    engine.addAudioListener('play', onPlay);
    engine.addAudioListener('pause', onPause);
    engine.addAudioListener('ended', onEnded);

    return () => {
      engine.removeAudioListener('loadedmetadata', onDurationResolved);
      engine.removeAudioListener('durationchange', onDurationResolved);
      engine.removeAudioListener('seeked', onSeeked);
      engine.removeAudioListener('ratechange', onRateChange);
      engine.removeAudioListener('play', onPlay);
      engine.removeAudioListener('pause', onPause);
      engine.removeAudioListener('ended', onEnded);
    };
  }, [engine, handleNext, syncMediaPosition]);

  const mediaHandlersRef = useRef({
    handleTogglePlay,
    handlePrev,
    handleNext,
    syncMediaPosition,
  });
  mediaHandlersRef.current = {
    handleTogglePlay,
    handlePrev,
    handleNext,
    syncMediaPosition,
  };

  // MediaSession API + Native Lockscreen Widget Sync (runs only when track metadata, play state, or widget toggle changes)
  useEffect(() => {
    engine.updateMediaSession(currentTrackRef.current, isPlaying, settings.lockscreenWidget, {
      onPlay: () => void mediaHandlersRef.current.handleTogglePlay(),
      onPause: () => {
        engine.pause();
        setIsPlaying(false);
      },
      onPrev: () => mediaHandlersRef.current.handlePrev(),
      onNext: () => mediaHandlersRef.current.handleNext(),
      onSeek: (t) => {
        engine.seek(t);
        mediaHandlersRef.current.syncMediaPosition(t);
      },
    });
  }, [
    engine,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.album,
    currentTrack?.coverArt,
    isPlaying,
    settings.lockscreenWidget,
  ]);

  // Auto-release paused lockscreen/notification media session after configured standby timeout
  useEffect(() => {
    if (
      isPlaying ||
      !currentTrack ||
      !settings.lockscreenWidget ||
      settings.pauseStandbyTimeoutMinutes <= 0
    ) {
      return;
    }
    const timeoutMs = settings.pauseStandbyTimeoutMinutes * 60_000;
    const timer = window.setTimeout(() => {
      engine.releasePausedSession();
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [
    engine,
    isPlaying,
    currentTrack,
    settings.lockscreenWidget,
    settings.pauseStandbyTimeoutMinutes,
  ]);

  // Sync playback rate & wake-lock setting changes immediately to lockscreen & status bar widget
  useEffect(() => {
    syncMediaPosition();
  }, [settings.playbackRate, settings.backgroundPlaybackWakeLock, syncMediaPosition]);

  // Listen for native Android LockscreenMediaPlugin button actions
  useEffect(() => {
    const onNativeMediaAction = (event: Event) => {
      type MediaActionPayload = { action?: string; positionMs?: number };
      const raw = event as CustomEvent<MediaActionPayload> & MediaActionPayload;
      const detail = raw.detail && typeof raw.detail === 'object' ? raw.detail : raw;
      if (!detail?.action) return;
      if (detail.action === 'play') {
        if (!isPlaying) void handleTogglePlay();
      } else if (detail.action === 'pause') {
        if (isPlaying) {
          engine.pause();
          setIsPlaying(false);
        }
      } else if (detail.action === 'toggle') {
        void handleTogglePlay();
      } else if (detail.action === 'next') {
        handleNext();
      } else if (detail.action === 'prev') {
        handlePrev();
      } else if (detail.action === 'seek' && typeof detail.positionMs === 'number') {
        const sec = Math.max(0, detail.positionMs / 1000);
        engine.seek(sec);
        syncMediaPosition(sec);
      }
    };

    window.addEventListener('grooverMediaAction', onNativeMediaAction);
    return () => window.removeEventListener('grooverMediaAction', onNativeMediaAction);
  }, [engine, isPlaying, handleTogglePlay, handleNext, handlePrev, syncMediaPosition]);

  // Sleep Timer Countdown
  useEffect(() => {
    if (sleepRemainingMin === null) return;
    const interval = setInterval(() => {
      setSleepRemainingMin((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          engine.pause();
          setIsPlaying(false);
          showToast('Sleep timer paused playback');
          return null;
        }
        return prev - 1;
      });
    }, 60_000);
    return () => clearInterval(interval);
  }, [sleepRemainingMin, engine, showToast]);

  // Spacebar shortcut on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const pruneRemovedTracksFromVault = useCallback(
    async (removedTracks: Track[]) => {
      if (removedTracks.length === 0) return;
      const removedIds = new Set(removedTracks.map((t) => t.id));

      await Promise.all(removedTracks.map((t) => deleteTrackWithAudio(t.id)));

      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.trackIds.some((id) => removedIds.has(id))
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((id) => !removedIds.has(id)),
                updatedAt: Date.now(),
              }
            : pl
        )
      );

      const prevQueue = queueIdsRef.current;
      const prevIdx = currentQueueIndexRef.current;
      const activeId = prevIdx >= 0 && prevIdx < prevQueue.length ? prevQueue[prevIdx] : null;
      const nextQueue = prevQueue.filter((id) => !removedIds.has(id));
      queueIdsRef.current = nextQueue;
      setQueueIds(nextQueue);

      if (activeId && removedIds.has(activeId)) {
        engine.pause();
        setIsPlaying(false);
        setDuration(0);
        currentQueueIndexRef.current = -1;
        setCurrentQueueIndex(-1);
        updateSettings((prev) =>
          prev.lastTrackId && removedIds.has(prev.lastTrackId)
            ? { ...prev, lastTrackId: undefined }
            : prev
        );
      } else if (activeId) {
        const nextIdx = nextQueue.indexOf(activeId);
        currentQueueIndexRef.current = nextIdx;
        setCurrentQueueIndex(nextIdx);
      }

      for (const id of removedIds) {
        shufflePlayedIdsRef.current.delete(id);
      }
      const oldHistory = shuffleHistoryIdsRef.current;
      const oldPos = shuffleHistoryPosRef.current;
      let nextPos = -1;
      const nextHistory: string[] = [];
      for (let i = 0; i < oldHistory.length; i++) {
        const id = oldHistory[i];
        if (!removedIds.has(id)) {
          nextHistory.push(id);
          if (i <= oldPos) {
            nextPos = nextHistory.length - 1;
          }
        }
      }
      shuffleHistoryIdsRef.current = nextHistory;
      shuffleHistoryPosRef.current = nextPos;
    },
    [engine, updateSettings]
  );

  // File Import Pipeline (with optional deduplication and deleted-file sync for folder scans)
  const processImportedFiles = useCallback(
    async (
      fileList: FileList | File[],
      options?: {
        deduplicate?: boolean;
        folderName?: string;
        silentIfNoNew?: boolean;
        sourceFolderKey?: string;
        importSource?: 'folder' | 'manual';
        syncRemoved?: boolean;
        allowLegacySync?: boolean;
      }
    ): Promise<number> => {
      const audioFiles = Array.from(fileList).filter(
        (f) => f.type.startsWith('audio/') || AUDIO_EXT_REGEX.test(f.name)
      );
      const shouldSyncRemoved = Boolean(options?.syncRemoved && options?.sourceFolderKey);

      if (audioFiles.length === 0 && !shouldSyncRemoved) {
        if (!options?.silentIfNoNew) {
          showToast('No supported audio files found (MP3, FLAC, M4A, WAV, OGG)');
        }
        return 0;
      }

      const folderKey = options?.sourceFolderKey;
      const importSource = options?.importSource ?? (folderKey ? 'folder' : 'manual');
      const syncLegacy = Boolean(
        shouldSyncRemoved &&
          folderKey &&
          options?.allowLegacySync &&
          !tracksRef.current.some((t) => t.sourceFolder === folderKey)
      );

      const presentKeys = new Set<string>();
      for (const f of audioFiles) {
        presentKeys.add(`${f.name.toLowerCase()}::${f.size}`);
      }

      const removedTracks: Track[] = [];
      const legacyTracksToStamp: Track[] = [];
      if (shouldSyncRemoved && folderKey) {
        for (const t of tracksRef.current) {
          const belongsToFolder =
            t.sourceFolder === folderKey ||
            (syncLegacy && !t.importSource && !t.sourceFolder);
          if (!belongsToFolder) continue;

          const key = `${t.fileName.toLowerCase()}::${t.fileSize}`;
          if (!presentKeys.has(key)) {
            removedTracks.push(t);
          } else if (!t.importSource || !t.sourceFolder) {
            legacyTracksToStamp.push({
              ...t,
              importSource: 'folder',
              sourceFolder: folderKey,
            });
          }
        }
      }

      const removedIds = new Set(removedTracks.map((t) => t.id));
      let filesToImport = audioFiles;
      if (options?.deduplicate) {
        const existingKeys = new Set(
          tracksRef.current
            .filter((t) => !removedIds.has(t.id))
            .map((t) => `${t.fileName.toLowerCase()}::${t.fileSize}`)
        );
        const seenBatch = new Set<string>();
        filesToImport = audioFiles.filter((f) => {
          const key = `${f.name.toLowerCase()}::${f.size}`;
          if (existingKeys.has(key) || seenBatch.has(key)) return false;
          seenBatch.add(key);
          return true;
        });
      }

      if (
        filesToImport.length === 0 &&
        removedTracks.length === 0 &&
        legacyTracksToStamp.length === 0
      ) {
        if (!options?.silentIfNoNew) {
          if (audioFiles.length === 0) {
            showToast(
              options?.folderName
                ? `No supported audio files found in "${options.folderName}"`
                : 'No supported audio files found (MP3, FLAC, M4A, WAV, OGG)'
            );
          } else {
            showToast(
              options?.folderName
                ? `All ${audioFiles.length} tracks in "${options.folderName}" are already in your vault`
                : 'All tracks in folder are already in your vault'
            );
          }
        }
        return 0;
      }

      isImportingRef.current = true;
      setIsImporting(true);
      const addedTracks: Track[] = [];
      try {
        for (let i = 0; i < filesToImport.length; i++) {
          const file = filesToImport[i];
          setImportProgressText(`Indexing ${i + 1} of ${filesToImport.length}: ${file.name}`);
          const { track: parsedTrack, blob } = await parseAudioFileToTrack(file);
          const track: Track = {
            ...parsedTrack,
            importSource,
            ...(folderKey ? { sourceFolder: folderKey } : {}),
          };
          await saveTrackWithAudio(track, blob);
          addedTracks.push(track);
        }

        if (removedTracks.length > 0) {
          await pruneRemovedTracksFromVault(removedTracks);
        }
        if (legacyTracksToStamp.length > 0) {
          await Promise.all(legacyTracksToStamp.map((t) => updateTrackRecord(t)));
        }

        const stampedMap = new Map(legacyTracksToStamp.map((t) => [t.id, t]));
        const survivingTracks = tracksRef.current
          .filter((t) => !removedIds.has(t.id))
          .map((t) => stampedMap.get(t.id) ?? t);
        const nextTracks = [...addedTracks, ...survivingTracks];
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
        await refreshStorageStats(nextTracks);
        if (queueIdsRef.current.length === 0 && addedTracks.length > 0) {
          const nextQueue = nextTracks.map((t) => t.id);
          queueIdsRef.current = nextQueue;
          setQueueIds(nextQueue);
        }

        const folderLabel = options?.folderName ? `"${options.folderName}"` : 'folder';
        if (addedTracks.length > 0 && removedTracks.length > 0) {
          showToast(
            `Synced ${folderLabel}: +${addedTracks.length} added, -${removedTracks.length} removed`
          );
        } else if (addedTracks.length > 0) {
          const suffix = options?.folderName ? ` from "${options.folderName}"` : ' to offline vault';
          showToast(
            `Saved ${addedTracks.length} ${options?.deduplicate ? 'new ' : ''}${
              addedTracks.length === 1 ? 'track' : 'tracks'
            }${suffix}`
          );
        } else if (removedTracks.length > 0) {
          showToast(
            `Removed ${removedTracks.length} deleted ${
              removedTracks.length === 1 ? 'track' : 'tracks'
            } from ${folderLabel}`
          );
        } else if (!options?.silentIfNoNew) {
          showToast(
            options?.folderName
              ? `All ${audioFiles.length} tracks in "${options.folderName}" are already in your vault`
              : 'All tracks in folder are already in your vault'
          );
        }
        return addedTracks.length;
      } finally {
        isImportingRef.current = false;
        setIsImporting(false);
        setImportProgressText(null);
      }
    },
    [pruneRemovedTracksFromVault, refreshStorageStats, showToast]
  );

  const scanNativeFolder = useCallback(
    async (
      uri: string,
      folderNameHint?: string | null,
      isAuto = false,
      allowLegacySync = true
    ) => {
      const nativePlugin = getNativeFolderScannerPlugin();
      if (!nativePlugin || isImportingRef.current) return;

      isImportingRef.current = true;
      setIsImporting(true);
      try {
        const listed = await nativePlugin.listAudioFiles({ uri });
        const folderName = listed.folderName || folderNameHint || 'Music Folder';
        const folderKey = `native:${uri}`;
        const listedFiles = listed.files || [];

        const presentKeys = new Set<string>();
        const presentZeroSizeNames = new Set<string>();
        for (const f of listedFiles) {
          if (f.size > 0) {
            presentKeys.add(`${f.name.toLowerCase()}::${f.size}`);
          } else {
            presentZeroSizeNames.add(f.name.toLowerCase());
          }
        }

        const syncLegacy =
          allowLegacySync && !tracksRef.current.some((t) => t.sourceFolder === folderKey);

        const removedTracks: Track[] = [];
        const legacyTracksToStamp: Track[] = [];
        for (const t of tracksRef.current) {
          const belongsToFolder =
            t.sourceFolder === folderKey ||
            (syncLegacy && !t.importSource && !t.sourceFolder);
          if (!belongsToFolder) continue;

          const key = `${t.fileName.toLowerCase()}::${t.fileSize}`;
          const isStillPresent =
            presentKeys.has(key) || presentZeroSizeNames.has(t.fileName.toLowerCase());
          if (!isStillPresent) {
            removedTracks.push(t);
          } else if (!t.importSource || !t.sourceFolder) {
            legacyTracksToStamp.push({
              ...t,
              importSource: 'folder',
              sourceFolder: folderKey,
            });
          }
        }

        const removedIds = new Set(removedTracks.map((t) => t.id));
        const existingKeys = new Set(
          tracksRef.current
            .filter((t) => !removedIds.has(t.id))
            .map((t) => `${t.fileName.toLowerCase()}::${t.fileSize}`)
        );
        const existingZeroSizeNames = new Set(
          tracksRef.current
            .filter((t) => !removedIds.has(t.id) && t.fileSize === 0)
            .map((t) => t.fileName.toLowerCase())
        );
        const seenListedKeys = new Set<string>();
        const newEntries = listedFiles.filter((f) => {
          const lower = f.name.toLowerCase();
          const key = `${lower}::${f.size}`;
          if (seenListedKeys.has(key)) return false;
          if (f.size > 0) {
            if (existingKeys.has(key)) return false;
          } else if (existingZeroSizeNames.has(lower)) {
            return false;
          }
          seenListedKeys.add(key);
          return true;
        });

        if (
          newEntries.length === 0 &&
          removedTracks.length === 0 &&
          legacyTracksToStamp.length === 0
        ) {
          updateSettings((prev) => ({
            ...prev,
            scanFolderName: folderName,
            lastScanAt: Date.now(),
          }));
          if (!isAuto) {
            showToast(
              listedFiles.length
                ? `All ${listedFiles.length} tracks in "${folderName}" are already in your vault`
                : `No supported audio files found in "${folderName}"`
            );
          }
          return;
        }

        const addedTracks: Track[] = [];
        for (let i = 0; i < newEntries.length; i++) {
          const entry = newEntries[i];
          setImportProgressText(`Indexing ${i + 1} of ${newEntries.length}: ${entry.name}`);
          const data = await nativePlugin.readAudioFile({ uri: entry.uri });
          const file = base64ToFile(data.base64, entry.name, entry.mimeType);
          const { track: parsedTrack, blob } = await parseAudioFileToTrack(file);
          const track: Track = {
            ...parsedTrack,
            importSource: 'folder',
            sourceFolder: folderKey,
          };
          await saveTrackWithAudio(track, blob);
          addedTracks.push(track);
        }

        if (removedTracks.length > 0) {
          await pruneRemovedTracksFromVault(removedTracks);
        }
        if (legacyTracksToStamp.length > 0) {
          await Promise.all(legacyTracksToStamp.map((t) => updateTrackRecord(t)));
        }

        const stampedMap = new Map(legacyTracksToStamp.map((t) => [t.id, t]));
        const survivingTracks = tracksRef.current
          .filter((t) => !removedIds.has(t.id))
          .map((t) => stampedMap.get(t.id) ?? t);
        const nextTracks = [...addedTracks, ...survivingTracks];
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
        await refreshStorageStats(nextTracks);
        if (queueIdsRef.current.length === 0 && addedTracks.length > 0) {
          const nextQueue = nextTracks.map((t) => t.id);
          queueIdsRef.current = nextQueue;
          setQueueIds(nextQueue);
        }
        updateSettings((prev) => ({
          ...prev,
          scanFolderName: folderName,
          lastScanAt: Date.now(),
        }));
        if (addedTracks.length > 0 && removedTracks.length > 0) {
          showToast(
            `Synced "${folderName}": +${addedTracks.length} added, -${removedTracks.length} removed`
          );
        } else if (addedTracks.length > 0) {
          showToast(
            `Saved ${addedTracks.length} new ${
              addedTracks.length === 1 ? 'track' : 'tracks'
            } from "${folderName}"`
          );
        } else if (removedTracks.length > 0) {
          showToast(
            `Removed ${removedTracks.length} deleted ${
              removedTracks.length === 1 ? 'track' : 'tracks'
            } from "${folderName}"`
          );
        } else if (!isAuto) {
          showToast(
            listedFiles.length
              ? `All ${listedFiles.length} tracks in "${folderName}" are already in your vault`
              : `No supported audio files found in "${folderName}"`
          );
        }
      } catch {
        if (!isAuto) {
          showToast('Unable to read folder — tap Change Folder to re-select');
        }
      } finally {
        isImportingRef.current = false;
        setIsImporting(false);
        setImportProgressText(null);
      }
    },
    [pruneRemovedTracksFromVault, refreshStorageStats, showToast, updateSettings]
  );

  const handleSelectScanFolder = useCallback(() => {
    const nativePlugin = getNativeFolderScannerPlugin();
    if (nativePlugin) {
      void (async () => {
        try {
          const prevFolderName = scanFolderNameRef.current;
          const picked = await nativePlugin.pickFolder();
          if (!picked?.uri) return;
          const nextFolderName = picked.folderName || 'Music Folder';
          const allowLegacySync = !prevFolderName || prevFolderName === nextFolderName;
          nativeFolderUriRef.current = picked.uri;
          scanFolderHandleRef.current = null;
          fallbackFolderFilesRef.current = null;
          updateSettings((prev) => ({
            ...prev,
            scanFolderName: nextFolderName,
          }));
          await scanNativeFolder(picked.uri, picked.folderName, false, allowLegacySync);
        } catch {
          // User cancelled native folder picker
        }
      })();
      return;
    }

    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;

    const canUseDirectoryPicker =
      typeof picker === 'function' && !isCrossOriginOrFramed() && !isAndroidUserAgent();

    if (canUseDirectoryPicker) {
      void (async () => {
        try {
          const prevFolderName = scanFolderNameRef.current;
          const dirHandle = await picker({ mode: 'read' });
          const allowLegacySync = !prevFolderName || prevFolderName === dirHandle.name;
          scanFolderHandleRef.current = dirHandle;
          fallbackFolderFilesRef.current = null;
          await saveScanFolderHandle(dirHandle);
          updateSettings((prev) => ({
            ...prev,
            scanFolderName: dirHandle.name,
          }));
          const files = await collectAudioFilesFromDirectoryHandle(dirHandle);
          await processImportedFiles(files, {
            deduplicate: true,
            folderName: dirHandle.name,
            sourceFolderKey: `dir:${dirHandle.name}`,
            importSource: 'folder',
            syncRemoved: true,
            allowLegacySync,
          });
          updateSettings((prev) => ({
            ...prev,
            scanFolderName: dirHandle.name,
            lastScanAt: Date.now(),
          }));
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          showToast('Use Import Files or try opening in a standalone window');
        }
      })();
      return;
    }

    // IMPORTANT: Keep .click() strictly synchronous inside the click event so user activation is preserved
    if (isAndroidUserAgent()) {
      pendingAndroidFolderPickRef.current = true;
      fileInputRef.current?.click();
      return;
    }

    folderInputRef.current?.click();
  }, [processImportedFiles, scanNativeFolder, showToast, updateSettings]);

  const handleScanFolderNow = useCallback(
    (isAuto = false) => {
      if (isImportingRef.current) return;

      const nativePlugin = getNativeFolderScannerPlugin();
      if (nativePlugin && nativeFolderUriRef.current) {
        void scanNativeFolder(
          nativeFolderUriRef.current,
          settings.scanFolderName,
          isAuto,
          true
        );
        return;
      }

      const handle = scanFolderHandleRef.current;
      if (handle) {
        void (async () => {
          let permission: 'granted' | 'denied' | 'prompt' = 'granted';
          if (handle.queryPermission) {
            try {
              permission = await handle.queryPermission({ mode: 'read' });
            } catch {
              permission = 'prompt';
            }
          }
          if (permission !== 'granted') {
            if (isAuto) return;
            if (handle.requestPermission) {
              try {
                permission = await handle.requestPermission({ mode: 'read' });
              } catch {
                permission = 'denied';
              }
            }
          }
          if (permission !== 'granted') {
            if (!isAuto) {
              showToast('Folder access needed — tap Change Folder to grant read access');
            }
            return;
          }

          const files = await collectAudioFilesFromDirectoryHandle(handle);
          await processImportedFiles(files, {
            deduplicate: true,
            folderName: handle.name,
            silentIfNoNew: isAuto,
            sourceFolderKey: `dir:${handle.name}`,
            importSource: 'folder',
            syncRemoved: true,
            allowLegacySync: true,
          });
          updateSettings((prev) => ({
            ...prev,
            scanFolderName: handle.name,
            lastScanAt: Date.now(),
          }));
        })();
        return;
      }

      if (fallbackFolderFilesRef.current && fallbackFolderFilesRef.current.length > 0) {
        void (async () => {
          const folderLabel = settings.scanFolderName ?? undefined;
          await processImportedFiles(fallbackFolderFilesRef.current!, {
            deduplicate: true,
            folderName: folderLabel,
            silentIfNoNew: isAuto,
            ...(folderLabel ? { sourceFolderKey: `dir:${folderLabel}` } : {}),
            importSource: 'folder',
          });
          updateSettings((prev) => ({ ...prev, lastScanAt: Date.now() }));
        })();
        return;
      }

      // Synchronous fallback when no persistent handle exists yet so browser file dialog is never blocked
      if (!isAuto) {
        handleSelectScanFolder();
      }
    },
    [
      handleSelectScanFolder,
      processImportedFiles,
      scanNativeFolder,
      settings.scanFolderName,
      showToast,
      updateSettings,
    ]
  );

  const handleClearScanFolder = useCallback(() => {
    nativeFolderUriRef.current = null;
    scanFolderHandleRef.current = null;
    fallbackFolderFilesRef.current = null;
    pendingAndroidFolderPickRef.current = false;
    void clearScanFolderHandle();
    const nativePlugin = getNativeFolderScannerPlugin();
    if (nativePlugin) {
      void nativePlugin.clearFolder().catch(() => {});
    }
    updateSettings((prev) => ({
      ...prev,
      scanFolderName: null,
      lastScanAt: null,
      autoScanIntervalMinutes: 0,
    }));
    showToast('Cleared linked scan folder');
  }, [showToast, updateSettings]);

  const handleScanFolderNowRef = useRef(handleScanFolderNow);
  handleScanFolderNowRef.current = handleScanFolderNow;

  const startupScanRanRef = useRef(false);

  useEffect(() => {
    if (!isHydrated || startupScanRanRef.current) return;
    startupScanRanRef.current = true;
    if (!settings.scanOnStartup) return;
    if (!nativeFolderUriRef.current && !scanFolderHandleRef.current) return;
    void handleScanFolderNowRef.current(true);
  }, [isHydrated, settings.scanOnStartup]);

  useEffect(() => {
    if (!isHydrated || settings.autoScanIntervalMinutes <= 0 || !settings.scanFolderName) {
      return;
    }
    const intervalMs = settings.autoScanIntervalMinutes * 60_000;
    const timer = window.setInterval(() => {
      void handleScanFolderNowRef.current(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isHydrated, settings.autoScanIntervalMinutes, settings.scanFolderName]);

  const handlePlayTrackList = useCallback(
    (list: Track[], startIndex: number) => {
      if (list.length === 0) return;
      const ids = list.map((t) => t.id);
      setQueueIds(ids);
      setTimeout(() => {
        void playQueueAtIndex(startIndex, ids, 'reset');
      }, 0);
    },
    [playQueueAtIndex]
  );

  const handleShuffleTrackList = useCallback(
    (list: Track[]) => {
      if (list.length === 0) return;
      const ids = list.map((t) => t.id);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      updateSettings((prev) => ({ ...prev, shuffle: true }));
      setQueueIds(ids);
      setTimeout(() => {
        void playQueueAtIndex(0, ids, 'reset');
      }, 0);
    },
    [updateSettings, playQueueAtIndex]
  );

  const handlePlayNext = useCallback(
    (track: Track) => {
      setQueueIds((prev) => {
        const copy = [...prev];
        const insertAt = currentQueueIndex >= 0 ? currentQueueIndex + 1 : 0;
        copy.splice(insertAt, 0, track.id);
        return copy;
      });
      showToast(`Playing "${track.title}" next`);
    },
    [currentQueueIndex, showToast]
  );

  const handleAddToQueue = useCallback(
    (track: Track) => {
      setQueueIds((prev) => [...prev, track.id]);
      showToast(`Added "${track.title}" to queue`);
    },
    [showToast]
  );

  const handleToggleFavorite = useCallback(
    (trackId: string) => {
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const updated = { ...t, isFavorite: !t.isFavorite };
          void updateTrackRecord(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleSaveTrackMetadata = useCallback(
    async (trackId: string, update: TrackMetadataUpdate) => {
      const existing = trackMap.get(trackId);
      if (!existing) return;
      const updated: Track = {
        ...existing,
        ...update,
      };
      await updateTrackRecord(updated);
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
      showToast('Updated track metadata');
    },
    [trackMap, showToast]
  );

  const fetchingMetadataIdsRef = useRef<Set<string>>(new Set());

  const handleFetchTrackMetadata = useCallback(
    async (track: Track) => {
      if (fetchingMetadataIdsRef.current.has(track.id)) return;
      fetchingMetadataIdsRef.current.add(track.id);
      showToast(`Fetching metadata for "${track.title}"...`);
      try {
        const result = await fetchBestTrackMetadata(track);
        if (!result) {
          showToast('No match found — open Edit Track Info to search manually');
          return;
        }
        const latest = tracksRef.current.find((t) => t.id === track.id) ?? track;
        const updated: Track = {
          ...latest,
          ...result.update,
        };
        await updateTrackRecord(updated);
        const nextTracks = tracksRef.current.map((t) => (t.id === track.id ? updated : t));
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
        showToast(
          result.update.coverArt && result.update.coverArt !== latest.coverArt
            ? `Updated art & metadata for "${updated.title}"`
            : `Updated metadata for "${updated.title}"`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : 'Unable to fetch online metadata right now'
        );
      } finally {
        fetchingMetadataIdsRef.current.delete(track.id);
      }
    },
    [showToast]
  );

  const handleSaveArtistPhoto = useCallback(
    async (artistName: string, photoDataUrl?: string, source?: string) => {
      const key = normalizeArtistKey(artistName);
      if (!key) return;
      if (photoDataUrl) {
        await saveArtistPhoto({
          key,
          artistName,
          photoDataUrl,
          source,
          isManual: true,
          updatedAt: Date.now(),
        });
        manualArtistKeysRef.current.add(key);
        setArtistPhotos((prev) => ({ ...prev, [key]: photoDataUrl }));
        showToast(`Saved photo for ${artistName}`);
      } else {
        await deleteArtistPhoto(key);
        manualArtistKeysRef.current.delete(key);
        setArtistPhotos((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        showToast(`Reset ${artistName} to album art`);
      }
    },
    [showToast]
  );

  const handleCancelFetchArtistPhotos = useCallback(() => {
    cancelArtistFetchRef.current = true;
    showToast('Stopping artist photo fetch...');
  }, [showToast]);

  const handleFetchAllArtistPhotos = useCallback(
    async (artistList: ArtistSummary[], refreshAll = false) => {
      if (isFetchingArtistPhotos) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        showToast('Connect to the internet to fetch artist photos');
        return;
      }

      const targets = artistList.filter((a) => {
        if (!isLookupEligibleArtist(a.name)) return false;
        const key = normalizeArtistKey(a.name);
        if (refreshAll) {
          return !manualArtistKeysRef.current.has(key);
        }
        return !artistPhotosRef.current[key];
      });

      if (targets.length === 0) {
        showToast(
          refreshAll
            ? 'All artist photos are custom uploads'
            : 'All artists already have photos'
        );
        return;
      }

      cancelArtistFetchRef.current = false;
      setIsFetchingArtistPhotos(true);
      let fetchedCount = 0;
      let clearedCount = 0;

      try {
        for (let i = 0; i < targets.length; i++) {
          if (cancelArtistFetchRef.current) break;
          const art = targets[i];
          const key = normalizeArtistKey(art.name);
          setArtistPhotoProgressText(
            `${refreshAll ? 'Verifying' : 'Fetching'} ${i + 1} of ${targets.length}: ${art.name}`
          );
          try {
            const result = await fetchBestArtistPhotoDataUrl(art.name, art.tracks);
            if (cancelArtistFetchRef.current) break;

            if (result) {
              await saveArtistPhoto({
                key,
                artistName: art.name,
                photoDataUrl: result.dataUrl,
                source: result.source,
                isManual: false,
                updatedAt: Date.now(),
              });
              setArtistPhotos((prev) => ({ ...prev, [key]: result.dataUrl }));
              fetchedCount += 1;
            } else if (refreshAll && artistPhotosRef.current[key]) {
              // Old auto-fetched photo failed song-cross-referenced verification -> restore album art fallback
              await deleteArtistPhoto(key);
              setArtistPhotos((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
              });
              clearedCount += 1;
            }
          } catch {
            // Continue fetching remaining artists if one fails
          }

          if (i < targets.length - 1 && !cancelArtistFetchRef.current) {
            await new Promise((r) => window.setTimeout(r, 150));
          }
        }

        if (cancelArtistFetchRef.current) {
          showToast(
            fetchedCount > 0
              ? `Stopped — updated ${fetchedCount} artist ${fetchedCount === 1 ? 'photo' : 'photos'}`
              : 'Stopped artist photo fetch'
          );
        } else if (fetchedCount > 0 || clearedCount > 0) {
          const parts: string[] = [];
          if (fetchedCount > 0) {
            parts.push(
              `saved ${fetchedCount} ${fetchedCount === 1 ? 'portrait' : 'portraits'}`
            );
          }
          if (clearedCount > 0) {
            parts.push(
              `reset ${clearedCount} unverified to album art`
            );
          }
          const summary = parts.join(', ');
          showToast(summary.charAt(0).toUpperCase() + summary.slice(1));
        } else {
          showToast('No matching artist portraits found — tap an artist to search manually');
        }
      } finally {
        setIsFetchingArtistPhotos(false);
        setArtistPhotoProgressText(null);
        cancelArtistFetchRef.current = false;
      }
    },
    [isFetchingArtistPhotos, showToast]
  );

  const allArtists = useMemo(() => buildArtistSummaries(tracks), [tracks]);
  const missingArtistPhotoCount = useMemo(
    () =>
      allArtists.filter(
        (a) => isLookupEligibleArtist(a.name) && !artistPhotos[normalizeArtistKey(a.name)]
      ).length,
    [allArtists, artistPhotos]
  );
  const cachedArtistPhotoCount = useMemo(
    () =>
      allArtists.filter(
        (a) => isLookupEligibleArtist(a.name) && Boolean(artistPhotos[normalizeArtistKey(a.name)])
      ).length,
    [allArtists, artistPhotos]
  );

  const handleDeleteTrack = useCallback(
    async (trackId: string) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      await pruneRemovedTracksFromVault(
        target ? [target] : ([{ id: trackId } as Track])
      );
      const nextTracks = tracksRef.current.filter((t) => t.id !== trackId);
      tracksRef.current = nextTracks;
      setTracks(nextTracks);
      await refreshStorageStats(nextTracks);
      showToast('Removed track from offline vault');
    },
    [pruneRemovedTracksFromVault, refreshStorageStats, showToast]
  );

  const handleCreateOrRenamePlaylist = useCallback(
    async (name: string, description: string) => {
      if (playlistModalState.mode === 'create') {
        const pl: Playlist = {
          id: `pl-${Date.now()}`,
          name,
          description,
          trackIds: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await savePlaylist(pl);
        setPlaylists((prev) => [pl, ...prev]);
        setActiveView('playlists');
        setActivePlaylistId(pl.id);
        showToast(`Created playlist "${name}"`);
      } else if (playlistModalState.playlist) {
        const updated: Playlist = {
          ...playlistModalState.playlist,
          name,
          description,
          updatedAt: Date.now(),
        };
        await savePlaylist(updated);
        setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        showToast('Playlist updated');
      }
    },
    [playlistModalState, showToast]
  );

  const handleSaveSmartPlaylist = useCallback(
    async (
      name: string,
      description: string,
      rules: SmartPlaylistRules,
      existingId?: string
    ) => {
      if (existingId) {
        const existing = playlists.find((p) => p.id === existingId);
        if (!existing) return;
        const updated: Playlist = {
          ...existing,
          name,
          description,
          isSmart: true,
          smartRules: rules,
          updatedAt: Date.now(),
        };
        await savePlaylist(updated);
        setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        showToast(`Updated smart playlist "${name}"`);
      } else {
        const pl: Playlist = {
          id: `spl-${Date.now()}`,
          name,
          description,
          trackIds: [],
          isSmart: true,
          smartRules: rules,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await savePlaylist(pl);
        setPlaylists((prev) => [pl, ...prev]);
        setActiveView('playlists');
        setActivePlaylistId(pl.id);
        showToast(`Generated smart playlist "${name}"`);
      }
    },
    [playlists, showToast]
  );

  const handleAddToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.trackIds.includes(trackId)) {
            showToast(`Already in "${pl.name}"`);
            return pl;
          }
          const updated: Playlist = {
            ...pl,
            trackIds: [...pl.trackIds, trackId],
            updatedAt: Date.now(),
          };
          void savePlaylist(updated);
          showToast(`Added to "${pl.name}"`);
          return updated;
        })
      );
    },
    [showToast]
  );

  const handleRemoveFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const idx = pl.trackIds.indexOf(trackId);
          if (idx < 0) return pl;
          const nextIds = [...pl.trackIds];
          nextIds.splice(idx, 1);
          const updated: Playlist = {
            ...pl,
            trackIds: nextIds,
            updatedAt: Date.now(),
          };
          void savePlaylist(updated);
          return updated;
        })
      );
      showToast('Removed from playlist');
    },
    [showToast]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      void deletePlaylist(playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      showToast('Deleted playlist');
    },
    [showToast]
  );

  const handleEqChange = useCallback(
    (nextEq: EqSettings) => {
      engine.applyEq(nextEq);
      updateSettings((prev) => ({ ...prev, eq: nextEq }));
    },
    [engine, updateSettings]
  );

  const handleCycleSleepTimer = useCallback(() => {
    const idx = SLEEP_STEPS.indexOf(
      sleepRemainingMin as (typeof SLEEP_STEPS)[number]
    );
    const next = SLEEP_STEPS[(idx + 1) % SLEEP_STEPS.length];
    setSleepRemainingMin(next);
    showToast(next === null ? 'Sleep timer turned off' : `Sleep timer set for ${next} min`);
  }, [sleepRemainingMin, showToast]);

  const handleExportManifest = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'GrooveR',
      tracks: tracks.map(({ coverArt: _omit, ...rest }) => rest),
      playlists,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `groover-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported library manifest JSON');
  }, [tracks, playlists, showToast]);

  const handleClearLibrary = useCallback(async () => {
    cancelArtistFetchRef.current = true;
    engine.pause();
    await clearOfflineLibrary();
    setTracks([]);
    setPlaylists([]);
    manualArtistKeysRef.current.clear();
    setArtistPhotos({});
    setQueueIds([]);
    setCurrentQueueIndex(-1);
    shuffleHistoryIdsRef.current = [];
    shuffleHistoryPosRef.current = -1;
    shufflePlayedIdsRef.current.clear();
    setIsPlaying(false);
    setDuration(0);
    await refreshStorageStats([]);
    showToast('Cleared offline vault');
  }, [engine, refreshStorageStats, showToast]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingFiles(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        void processImportedFiles(e.dataTransfer.files, { importSource: 'manual' });
      }
    },
    [processImportedFiles]
  );

  return (
    <div
      className={`h-dvh w-full flex flex-col text-zinc-900 dark:text-[#F3F4F6] overflow-hidden select-none pt-safe transition-colors ${
        settings.uiTheme === 'pivot'
          ? 'bg-white dark:bg-black'
          : 'bg-[#F4F6FA] dark:bg-[#090A0D]'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus"
        multiple
        className="hidden"
        onChange={(e) => {
          const isFolderFallback = pendingAndroidFolderPickRef.current;
          pendingAndroidFolderPickRef.current = false;
          if (e.target.files?.length) {
            const files = Array.from(e.target.files);
            if (isFolderFallback) {
              const folderLabel = settings.scanFolderName || 'Device Audio Selection';
              fallbackFolderFilesRef.current = files;
              updateSettings((prev) => ({
                ...prev,
                scanFolderName: folderLabel,
                lastScanAt: Date.now(),
              }));
              void processImportedFiles(files, {
                deduplicate: true,
                folderName: folderLabel,
                sourceFolderKey: `dir:${folderLabel}`,
                importSource: 'folder',
              });
            } else {
              void processImportedFiles(files, { importSource: 'manual' });
            }
          }
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            const files = Array.from(e.target.files);
            const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath;
            const folderName = firstRel?.split('/')[0]?.trim() || 'Music Folder';
            const prevFolderName = scanFolderNameRef.current;
            const allowLegacySync = !prevFolderName || prevFolderName === folderName;
            fallbackFolderFilesRef.current = files;
            scanFolderHandleRef.current = null;
            updateSettings((prev) => ({
              ...prev,
              scanFolderName: folderName,
              lastScanAt: Date.now(),
            }));
            void processImportedFiles(files, {
              deduplicate: true,
              folderName,
              sourceFolderKey: `dir:${folderName}`,
              importSource: 'folder',
              syncRemoved: true,
              allowLegacySync,
            });
          }
          e.target.value = '';
        }}
      />

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SidebarNav
          uiTheme={settings.uiTheme}
          activeView={activeView}
          onSelectView={(v) => {
            setActiveView(v);
            setActivePlaylistId(null);
          }}
          tracks={tracks}
          playlists={playlists}
          activePlaylistId={activePlaylistId}
          onSelectPlaylist={(plId) => {
            setActiveView('playlists');
            setActivePlaylistId(plId);
          }}
          onCreatePlaylist={() => setPlaylistModalState({ open: true, mode: 'create' })}
          onGenerateSmartPlaylist={() =>
            setSmartPlaylistModalState({ open: true, editingPlaylist: null })
          }
          onImportFiles={() => fileInputRef.current?.click()}
          onImportFolder={() => void handleSelectScanFolder()}
          onOpenEq={() => setIsEqOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          trackCount={tracks.length}
        />

        <main className="flex-1 overflow-y-auto pb-32 lg:pb-8">
          {!isHydrated ? (
            <div className="h-full flex items-center justify-center">
              <p className="text-sm text-zinc-400">Opening offline vault...</p>
            </div>
          ) : (
            <LibraryViews
              activeView={activeView}
              tracks={tracks}
              playlists={playlists}
              activePlaylistId={activePlaylistId}
              currentTrackId={currentTrack?.id ?? null}
              isPlaying={isPlaying}
              storageStats={storageStats}
              isImporting={isImporting}
              importProgressText={importProgressText}
              onSelectView={(v) => {
                setActiveView(v);
                if (v !== 'playlists') setActivePlaylistId(null);
              }}
              onSelectPlaylist={setActivePlaylistId}
              onImportFiles={() => fileInputRef.current?.click()}
              onImportFolder={() => void handleSelectScanFolder()}
              scanFolderName={settings.scanFolderName}
              lastScanAt={settings.lastScanAt}
              autoScanIntervalMinutes={settings.autoScanIntervalMinutes}
              scanOnStartup={settings.scanOnStartup}
              onScanNow={() => void handleScanFolderNow(false)}
              onChangeAutoScanInterval={(interval: AutoScanInterval) =>
                updateSettings((prev) => ({ ...prev, autoScanIntervalMinutes: interval }))
              }
              onToggleScanOnStartup={(enabled: boolean) =>
                updateSettings((prev) => ({ ...prev, scanOnStartup: enabled }))
              }
              onClearScanFolder={handleClearScanFolder}
              onPlayTrackList={handlePlayTrackList}
              onShuffleTrackList={handleShuffleTrackList}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
              onToggleFavorite={handleToggleFavorite}
              onAddToPlaylist={handleAddToPlaylist}
              onRemoveFromPlaylist={handleRemoveFromPlaylist}
              onCreatePlaylist={() => setPlaylistModalState({ open: true, mode: 'create' })}
              onOpenSmartPlaylistModal={(editing) =>
                setSmartPlaylistModalState({ open: true, editingPlaylist: editing ?? null })
              }
              onRenamePlaylist={(pl) =>
                setPlaylistModalState({ open: true, mode: 'rename', playlist: pl })
              }
              onDeletePlaylist={handleDeletePlaylist}
              onEditTrack={(trk) => setEditingTrack(trk)}
              onFetchTrackMetadata={(trk) => void handleFetchTrackMetadata(trk)}
              onDeleteTrack={(id) => void handleDeleteTrack(id)}
              artistPhotos={artistPhotos}
              isFetchingArtistPhotos={isFetchingArtistPhotos}
              artistPhotoProgressText={artistPhotoProgressText}
              onFetchAllArtistPhotos={(list, refreshAll) =>
                void handleFetchAllArtistPhotos(list, refreshAll)
              }
              onCancelFetchArtistPhotos={handleCancelFetchArtistPhotos}
              onEditArtistPhoto={(art) => setEditingArtist(art)}
              onExportManifest={handleExportManifest}
              onClearLibrary={handleClearLibrary}
              onOpenEq={() => setIsEqOpen(true)}
              onOpenSettings={() => setIsSettingsOpen(true)}
              fontFamily={settings.fontFamily}
              onSelectFont={(font: FontOption) =>
                updateSettings((prev) => ({ ...prev, fontFamily: font }))
              }
              uiScale={settings.uiScale}
              onSelectUiScale={(scale: UiScaleOption) =>
                updateSettings((prev) => ({ ...prev, uiScale: scale }))
              }
              lockscreenWidget={settings.lockscreenWidget}
              onToggleLockscreenWidget={(enabled: boolean) =>
                updateSettings((prev) => ({ ...prev, lockscreenWidget: enabled }))
              }
              shuffleRepeatPlayed={settings.shuffleRepeatPlayed}
              onToggleShuffleRepeatPlayed={(enabled: boolean) =>
                updateSettings((prev) => ({ ...prev, shuffleRepeatPlayed: enabled }))
              }
              songsDisplayMode={settings.songsDisplayMode}
              onSelectSongsDisplayMode={(mode: SongsDisplayMode) =>
                updateSettings((prev) => ({ ...prev, songsDisplayMode: mode }))
              }
              artistsDisplayMode={settings.artistsDisplayMode}
              onSelectArtistsDisplayMode={(mode: ArtistsDisplayMode) =>
                updateSettings((prev) => ({ ...prev, artistsDisplayMode: mode }))
              }
              uiTheme={settings.uiTheme}
              onSelectUiTheme={(uiTheme: UiTheme) =>
                updateSettings((prev) => ({ ...prev, uiTheme }))
              }
              colorMode={settings.colorMode}
              onSelectColorMode={(colorMode: ColorMode) =>
                updateSettings((prev) => ({ ...prev, colorMode }))
              }
              buttonColorScheme={settings.buttonColorScheme}
              onSelectButtonColorScheme={(buttonColorScheme: ButtonColorScheme) =>
                updateSettings((prev) => ({ ...prev, buttonColorScheme }))
              }
              swipeSpeed={settings.swipeSpeed}
              onSelectSwipeSpeed={(swipeSpeed: SwipeSpeedOption) =>
                updateSettings((prev) => ({ ...prev, swipeSpeed }))
              }
              playbackRate={settings.playbackRate}
              activeTrackBitrateKbps={currentTrack?.bitrateKbps}
              onChangePlaybackRate={(rate: number) => {
                const clamped = Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
                engine.setPlaybackRate(clamped);
                updateSettings((prev) => ({ ...prev, playbackRate: clamped }));
                syncMediaPosition();
              }}
              reduceVisualEffects={settings.reduceVisualEffects}
              onToggleReduceVisualEffects={(enabled: boolean) => {
                applyReduceVisualEffects(enabled);
                updateSettings((prev) => ({ ...prev, reduceVisualEffects: enabled }));
              }}
              hardwareAudioBypass={settings.hardwareAudioBypass}
              onToggleHardwareAudioBypass={(enabled: boolean) => {
                engine.setHardwareAudioBypass(enabled);
                updateSettings((prev) => ({ ...prev, hardwareAudioBypass: enabled }));
              }}
              pauseStandbyTimeoutMinutes={settings.pauseStandbyTimeoutMinutes}
              onChangePauseStandbyTimeoutMinutes={(minutes: PauseStandbyTimeoutMinutes) =>
                updateSettings((prev) => ({ ...prev, pauseStandbyTimeoutMinutes: minutes }))
              }
              backgroundPlaybackWakeLock={settings.backgroundPlaybackWakeLock}
              onToggleBackgroundPlaybackWakeLock={(enabled: boolean) => {
                engine.setKeepPlaybackWakeLock(enabled);
                updateSettings((prev) => ({ ...prev, backgroundPlaybackWakeLock: enabled }));
              }}
              preloadNextTrack={settings.preloadNextTrack}
              onTogglePreloadNextTrack={(enabled: boolean) => {
                if (!enabled) engine.clearPreloadedNext();
                updateSettings((prev) => ({ ...prev, preloadNextTrack: enabled }));
              }}
              onTogglePlay={() => void handleTogglePlay()}
              backHandlerRef={libraryBackHandlerRef}
            />
          )}
        </main>
      </div>

      {/* Desktop Bottom Player Bar */}
      <PlayerBar
        uiTheme={settings.uiTheme}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        duration={duration}
        audioEngine={engine}
        volume={settings.volume}
        isMuted={settings.isMuted}
        shuffle={settings.shuffle}
        repeat={settings.repeat}
        sleepRemainingMin={sleepRemainingMin}
        onTogglePlay={() => void handleTogglePlay()}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={(t) => {
          engine.seek(t);
          syncMediaPosition(t);
        }}
        onVolumeChange={(v) => {
          engine.setVolume(v, false);
          updateSettings((prev) => ({ ...prev, volume: v, isMuted: false }));
        }}
        onToggleMute={() => {
          const nextMuted = !settings.isMuted;
          engine.setVolume(settings.volume, nextMuted);
          updateSettings((prev) => ({ ...prev, isMuted: nextMuted }));
        }}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={() =>
          updateSettings((prev) => {
            const order: RepeatMode[] = ['off', 'all', 'one'];
            const next = order[(order.indexOf(prev.repeat) + 1) % order.length];
            return { ...prev, repeat: next };
          })
        }
        onToggleFavorite={handleToggleFavorite}
        onOpenNowPlaying={() => setIsNowPlayingOpen(true)}
        onOpenQueue={() => setIsQueueOpen(true)}
        onOpenEq={() => setIsEqOpen(true)}
        onCycleSleepTimer={handleCycleSleepTimer}
      />

      {/* Mobile Mini-Player + Bottom Tab Bar */}
      <MobileBottomNav
        uiTheme={settings.uiTheme}
        activeView={activeView}
        onSelectView={(v) => {
          setActiveView(v);
          if (v !== 'playlists') setActivePlaylistId(null);
        }}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        duration={duration}
        audioEngine={engine}
        onTogglePlay={() => void handleTogglePlay()}
        onNext={handleNext}
        onOpenNowPlaying={() => setIsNowPlayingOpen(true)}
      />

      {/* Fullscreen Now Playing View */}
      <NowPlayingSheet
        isOpen={isNowPlayingOpen}
        onClose={() => setIsNowPlayingOpen(false)}
        currentTrack={currentTrack}
        queueTracks={queueTracks}
        currentQueueIndex={currentQueueIndex}
        isPlaying={isPlaying}
        duration={duration}
        shuffle={settings.shuffle}
        repeat={settings.repeat}
        sleepRemainingMin={sleepRemainingMin}
        audioEngine={engine}
        onTogglePlay={() => void handleTogglePlay()}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={(t) => {
          engine.seek(t);
          syncMediaPosition(t);
        }}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={() =>
          updateSettings((prev) => {
            const order: RepeatMode[] = ['off', 'all', 'one'];
            const next = order[(order.indexOf(prev.repeat) + 1) % order.length];
            return { ...prev, repeat: next };
          })
        }
        onToggleFavorite={handleToggleFavorite}
        onOpenEq={() => setIsEqOpen(true)}
        onEditTrack={(trk) => setEditingTrack(trk)}
        onCycleSleepTimer={handleCycleSleepTimer}
        onPlayQueueIndex={(idx) => void playQueueAtIndex(idx)}
      />

      {/* Slide-over Queue Drawer */}
      <QueueDrawer
        isOpen={isQueueOpen}
        queueTracks={queueTracks}
        currentQueueIndex={currentQueueIndex}
        onPlayIndex={(idx) => void playQueueAtIndex(idx)}
        onMoveItem={(from, to) => {
          setQueueIds((prev) => {
            if (to < 0 || to >= prev.length) return prev;
            const copy = [...prev];
            const [item] = copy.splice(from, 1);
            copy.splice(to, 0, item);
            if (currentQueueIndex === from) setCurrentQueueIndex(to);
            else if (currentQueueIndex === to) setCurrentQueueIndex(from);
            return copy;
          });
        }}
        onRemoveIndex={(idx) => {
          setQueueIds((prev) => prev.filter((_, i) => i !== idx));
          if (idx < currentQueueIndex) setCurrentQueueIndex((c) => c - 1);
        }}
        onClearQueue={() => {
          engine.pause();
          setIsPlaying(false);
          setQueueIds([]);
          setCurrentQueueIndex(-1);
          shuffleHistoryIdsRef.current = [];
          shuffleHistoryPosRef.current = -1;
          shufflePlayedIdsRef.current.clear();
        }}
        onClose={() => setIsQueueOpen(false)}
      />

      {/* 5-Band Equalizer Modal */}
      <EqualizerModal
        isOpen={isEqOpen}
        eq={settings.eq}
        onChange={handleEqChange}
        onClose={() => setIsEqOpen(false)}
      />

      {/* Font & App Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        fontFamily={settings.fontFamily}
        uiScale={settings.uiScale}
        lockscreenWidget={settings.lockscreenWidget}
        shuffleRepeatPlayed={settings.shuffleRepeatPlayed}
        songsDisplayMode={settings.songsDisplayMode}
        artistsDisplayMode={settings.artistsDisplayMode}
        uiTheme={settings.uiTheme}
        colorMode={settings.colorMode}
        buttonColorScheme={settings.buttonColorScheme}
        swipeSpeed={settings.swipeSpeed}
        playbackRate={settings.playbackRate}
        activeTrackBitrateKbps={currentTrack?.bitrateKbps}
        artistCount={allArtists.length}
        missingArtistPhotoCount={missingArtistPhotoCount}
        cachedArtistPhotoCount={cachedArtistPhotoCount}
        isFetchingArtistPhotos={isFetchingArtistPhotos}
        artistPhotoProgressText={artistPhotoProgressText}
        onSelectFont={(font: FontOption) =>
          updateSettings((prev) => ({ ...prev, fontFamily: font }))
        }
        onSelectUiScale={(scale: UiScaleOption) =>
          updateSettings((prev) => ({ ...prev, uiScale: scale }))
        }
        onToggleLockscreenWidget={(enabled: boolean) =>
          updateSettings((prev) => ({ ...prev, lockscreenWidget: enabled }))
        }
        onToggleShuffleRepeatPlayed={(enabled: boolean) =>
          updateSettings((prev) => ({ ...prev, shuffleRepeatPlayed: enabled }))
        }
        onSelectSongsDisplayMode={(mode: SongsDisplayMode) =>
          updateSettings((prev) => ({ ...prev, songsDisplayMode: mode }))
        }
        onSelectArtistsDisplayMode={(mode: ArtistsDisplayMode) =>
          updateSettings((prev) => ({ ...prev, artistsDisplayMode: mode }))
        }
        onSelectUiTheme={(uiTheme: UiTheme) =>
          updateSettings((prev) => ({ ...prev, uiTheme }))
        }
        onSelectColorMode={(colorMode: ColorMode) =>
          updateSettings((prev) => ({ ...prev, colorMode }))
        }
        onSelectButtonColorScheme={(buttonColorScheme: ButtonColorScheme) =>
          updateSettings((prev) => ({ ...prev, buttonColorScheme }))
        }
        onSelectSwipeSpeed={(swipeSpeed: SwipeSpeedOption) =>
          updateSettings((prev) => ({ ...prev, swipeSpeed }))
        }
        onChangePlaybackRate={(rate: number) => {
          const clamped = Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
          engine.setPlaybackRate(clamped);
          updateSettings((prev) => ({ ...prev, playbackRate: clamped }));
          syncMediaPosition();
        }}
        reduceVisualEffects={settings.reduceVisualEffects}
        onToggleReduceVisualEffects={(enabled: boolean) => {
          applyReduceVisualEffects(enabled);
          updateSettings((prev) => ({ ...prev, reduceVisualEffects: enabled }));
        }}
        hardwareAudioBypass={settings.hardwareAudioBypass}
        onToggleHardwareAudioBypass={(enabled: boolean) => {
          engine.setHardwareAudioBypass(enabled);
          updateSettings((prev) => ({ ...prev, hardwareAudioBypass: enabled }));
        }}
        pauseStandbyTimeoutMinutes={settings.pauseStandbyTimeoutMinutes}
        onChangePauseStandbyTimeoutMinutes={(minutes: PauseStandbyTimeoutMinutes) =>
          updateSettings((prev) => ({ ...prev, pauseStandbyTimeoutMinutes: minutes }))
        }
        backgroundPlaybackWakeLock={settings.backgroundPlaybackWakeLock}
        onToggleBackgroundPlaybackWakeLock={(enabled: boolean) => {
          engine.setKeepPlaybackWakeLock(enabled);
          updateSettings((prev) => ({ ...prev, backgroundPlaybackWakeLock: enabled }));
        }}
        preloadNextTrack={settings.preloadNextTrack}
        onTogglePreloadNextTrack={(enabled: boolean) => {
          if (!enabled) engine.clearPreloadedNext();
          updateSettings((prev) => ({ ...prev, preloadNextTrack: enabled }));
        }}
        onFetchMissingArtistPhotos={() => void handleFetchAllArtistPhotos(allArtists, false)}
        onReverifyArtistPhotos={() => void handleFetchAllArtistPhotos(allArtists, true)}
        onCancelFetchArtistPhotos={handleCancelFetchArtistPhotos}
        onOpenEq={() => setIsEqOpen(true)}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Offline Track Tag & Artwork Editor */}
      <TrackEditorModal
        track={editingTrack}
        onSave={handleSaveTrackMetadata}
        onClose={() => setEditingTrack(null)}
      />

      {/* Offline Artist Portrait Search & Custom Photo Editor */}
      <ArtistPhotoModal
        artist={editingArtist}
        customPhoto={editingArtist ? artistPhotos[normalizeArtistKey(editingArtist.name)] : undefined}
        uiTheme={settings.uiTheme}
        onSave={handleSaveArtistPhoto}
        onClose={() => setEditingArtist(null)}
      />

      {/* Create / Rename Playlist Modal */}
      <PlaylistModal
        key={playlistModalState.playlist?.id ?? playlistModalState.mode}
        isOpen={playlistModalState.open}
        mode={playlistModalState.mode}
        initialName={playlistModalState.playlist?.name}
        initialDescription={playlistModalState.playlist?.description}
        onSubmit={handleCreateOrRenamePlaylist}
        onClose={() => setPlaylistModalState({ open: false, mode: 'create' })}
      />

      {/* Smart Playlist Generator / Rule Editor Modal */}
      <SmartPlaylistModal
        isOpen={smartPlaylistModalState.open}
        tracks={tracks}
        editingPlaylist={smartPlaylistModalState.editingPlaylist}
        onSave={handleSaveSmartPlaylist}
        onClose={() => setSmartPlaylistModalState({ open: false, editingPlaylist: null })}
      />

      {/* Drag & Drop Overlay */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-50 bg-white/90 dark:bg-[#090A0D]/90 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-[var(--accent-primary)] bg-white dark:bg-[#111318] p-10 text-center space-y-2 shadow-xl">
            <p className="font-display text-xl font-bold text-zinc-900 dark:text-white">Drop audio files to import</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              MP3, FLAC, M4A, WAV, and OGG tracks are stored offline in your vault.
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-32 lg:bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-white dark:bg-[#181C26] border border-zinc-200 dark:border-white/15 shadow-2xl text-xs font-medium text-zinc-900 dark:text-white whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
