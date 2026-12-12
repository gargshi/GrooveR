import { ArtistPhotoRecord, ArtistsDisplayMode, AutoScanInterval, ButtonColorScheme, ColorMode, EqSettings, PauseStandbyTimeoutMinutes, PersistedSettings, Playlist, StorageEstimateInfo, SwipeSpeedOption, Track } from '../types/music';

const DB_NAME = 'groover_offline_db';
const DB_VERSION = 3;

const STORE_TRACKS = 'tracks';
const STORE_AUDIO = 'audioBlobs';
const STORE_PLAYLISTS = 'playlists';
const STORE_SETTINGS = 'settings';
const STORE_FOLDER_HANDLES = 'folderHandles';
const STORE_ARTIST_PHOTOS = 'artistPhotos';

export const DEFAULT_EQ: EqSettings = {
  enabled: true,
  presetName: 'OnePlus Bass',
  preamp: 0,
  bands: {
    hz60: 3.5,
    hz230: 1.5,
    hz910: 0,
    khz3_6: 1.5,
    khz14: 2.5,
  },
};

export const DEFAULT_SETTINGS: PersistedSettings = {
  id: 'app-settings',
  volume: 0.85,
  isMuted: false,
  shuffle: false,
  shuffleRepeatPlayed: false,
  repeat: 'off',
  playbackRate: 1,
  fontFamily: 'system',
  uiScale: 1,
  lockscreenWidget: true,
  songsDisplayMode: 'list',
  artistsDisplayMode: 'list',
  uiTheme: 'groover',
  colorMode: 'dark',
  buttonColorScheme: 'blue',
  swipeSpeed: 'elegant',
  autoScanIntervalMinutes: 0,
  scanOnStartup: true,
  scanFolderName: null,
  lastScanAt: null,
  reduceVisualEffects: true,
  hardwareAudioBypass: true,
  pauseStandbyTimeoutMinutes: 5,
  backgroundPlaybackWakeLock: true,
  preloadNextTrack: true,
  eq: DEFAULT_EQ,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        const trackStore = db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
        trackStore.createIndex('addedAt', 'addedAt', { unique: false });
        trackStore.createIndex('artist', 'artist', { unique: false });
        trackStore.createIndex('album', 'album', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDER_HANDLES)) {
        db.createObjectStore(STORE_FOLDER_HANDLES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ARTIST_PHOTOS)) {
        db.createObjectStore(STORE_ARTIST_PHOTOS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function runTx<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T> | IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;

        tx.oncomplete = () => {
          db.close();
          resolve(resultValue);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        };

        try {
          const out = executor(tx);
          if (out instanceof IDBRequest) {
            out.onsuccess = () => {
              resultValue = out.result;
            };
          } else {
            out.then((val) => {
              resultValue = val;
            }).catch((err) => {
              reject(err);
              try {
                tx.abort();
              } catch {
                // ignore abort error
              }
            });
          }
        } catch (err) {
          reject(err);
        }
      })
  );
}

export async function getAllTracks(): Promise<Track[]> {
  return runTx<Track[]>([STORE_TRACKS], 'readonly', (tx) =>
    tx.objectStore(STORE_TRACKS).getAll()
  );
}

export async function saveTrackWithAudio(track: Track, audioBlob: Blob): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TRACKS, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_TRACKS).put(track);
    tx.objectStore(STORE_AUDIO).put({ id: track.id, blob: audioBlob });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store offline track'));
    };
  });
}

export async function updateTrackRecord(track: Track): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TRACKS], 'readwrite');
    tx.objectStore(STORE_TRACKS).put(track);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to update track'));
    };
  });
}

export async function getTrackAudioBlob(trackId: string): Promise<Blob | null> {
  const record = await runTx<{ id: string; blob: Blob } | undefined>(
    [STORE_AUDIO],
    'readonly',
    (tx) => tx.objectStore(STORE_AUDIO).get(trackId)
  );
  return record?.blob ?? null;
}

export async function deleteTrackWithAudio(trackId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TRACKS, STORE_AUDIO, STORE_PLAYLISTS], 'readwrite');
    tx.objectStore(STORE_TRACKS).delete(trackId);
    tx.objectStore(STORE_AUDIO).delete(trackId);

    const plStore = tx.objectStore(STORE_PLAYLISTS);
    const getAllReq = plStore.getAll();
    getAllReq.onsuccess = () => {
      const playlists = (getAllReq.result as Playlist[]) || [];
      for (const pl of playlists) {
        if (pl.trackIds.includes(trackId)) {
          plStore.put({
            ...pl,
            trackIds: pl.trackIds.filter((id) => id !== trackId),
            updatedAt: Date.now(),
          });
        }
      }
    };

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete offline track'));
    };
  });
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  return runTx<Playlist[]>([STORE_PLAYLISTS], 'readonly', (tx) =>
    tx.objectStore(STORE_PLAYLISTS).getAll()
  );
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PLAYLISTS], 'readwrite');
    tx.objectStore(STORE_PLAYLISTS).put(playlist);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save playlist'));
    };
  });
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PLAYLISTS], 'readwrite');
    tx.objectStore(STORE_PLAYLISTS).delete(playlistId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete playlist'));
    };
  });
}

export async function loadSettings(): Promise<PersistedSettings> {
  const stored = await runTx<PersistedSettings | undefined>(
    [STORE_SETTINGS],
    'readonly',
    (tx) => tx.objectStore(STORE_SETTINGS).get('app-settings')
  );
  if (!stored) return DEFAULT_SETTINGS;
  const validSchemes: ButtonColorScheme[] = ['blue', 'cyan', 'emerald', 'crimson', 'amber', 'orange'];
  const buttonColorScheme = validSchemes.includes(stored.buttonColorScheme)
    ? stored.buttonColorScheme
    : DEFAULT_SETTINGS.buttonColorScheme;
  const colorMode: ColorMode =
    stored.colorMode === 'light' || stored.colorMode === 'dark' || stored.colorMode === 'system'
      ? stored.colorMode
      : DEFAULT_SETTINGS.colorMode;
  const validSwipeSpeeds: SwipeSpeedOption[] = ['fast', 'elegant', 'slow'];
  const swipeSpeed = validSwipeSpeeds.includes(stored.swipeSpeed)
    ? stored.swipeSpeed
    : DEFAULT_SETTINGS.swipeSpeed;
  const validIntervals: AutoScanInterval[] = [0, 5, 15, 30, 60, 360];
  const autoScanIntervalMinutes = validIntervals.includes(stored.autoScanIntervalMinutes)
    ? stored.autoScanIntervalMinutes
    : DEFAULT_SETTINGS.autoScanIntervalMinutes;
  const scanFolderName =
    typeof stored.scanFolderName === 'string' && stored.scanFolderName.trim().length > 0
      ? stored.scanFolderName
      : null;
  const lastScanAt =
    typeof stored.lastScanAt === 'number' && Number.isFinite(stored.lastScanAt)
      ? stored.lastScanAt
      : null;
  const scanOnStartup =
    typeof stored.scanOnStartup === 'boolean'
      ? stored.scanOnStartup
      : DEFAULT_SETTINGS.scanOnStartup;
  const shuffleRepeatPlayed =
    typeof stored.shuffleRepeatPlayed === 'boolean'
      ? stored.shuffleRepeatPlayed
      : DEFAULT_SETTINGS.shuffleRepeatPlayed;
  const artistsDisplayMode: ArtistsDisplayMode =
    stored.artistsDisplayMode === 'grid' ? 'grid' : 'list';
  const reduceVisualEffects =
    typeof stored.reduceVisualEffects === 'boolean'
      ? stored.reduceVisualEffects
      : DEFAULT_SETTINGS.reduceVisualEffects;
  const hardwareAudioBypass =
    typeof stored.hardwareAudioBypass === 'boolean'
      ? stored.hardwareAudioBypass
      : DEFAULT_SETTINGS.hardwareAudioBypass;
  const validStandbyTimeouts: PauseStandbyTimeoutMinutes[] = [0, 5, 15, 30];
  const pauseStandbyTimeoutMinutes = validStandbyTimeouts.includes(
    stored.pauseStandbyTimeoutMinutes
  )
    ? stored.pauseStandbyTimeoutMinutes
    : DEFAULT_SETTINGS.pauseStandbyTimeoutMinutes;
  const backgroundPlaybackWakeLock =
    typeof stored.backgroundPlaybackWakeLock === 'boolean'
      ? stored.backgroundPlaybackWakeLock
      : DEFAULT_SETTINGS.backgroundPlaybackWakeLock;
  const preloadNextTrack =
    typeof stored.preloadNextTrack === 'boolean'
      ? stored.preloadNextTrack
      : DEFAULT_SETTINGS.preloadNextTrack;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    artistsDisplayMode,
    shuffleRepeatPlayed,
    colorMode,
    buttonColorScheme,
    swipeSpeed,
    autoScanIntervalMinutes,
    scanOnStartup,
    scanFolderName,
    lastScanAt,
    reduceVisualEffects,
    hardwareAudioBypass,
    pauseStandbyTimeoutMinutes,
    backgroundPlaybackWakeLock,
    preloadNextTrack,
    playbackRate:
      typeof stored.playbackRate === 'number' && Number.isFinite(stored.playbackRate)
        ? Math.min(2, Math.max(0.5, stored.playbackRate))
        : 1,
    eq: {
      ...DEFAULT_EQ,
      ...(stored.eq ?? {}),
      bands: {
        ...DEFAULT_EQ.bands,
        ...(stored.eq?.bands ?? {}),
      },
    },
  };
}

export async function saveSettings(settings: PersistedSettings): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SETTINGS], 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ ...settings, id: 'app-settings' });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save settings'));
    };
  });
}

export async function saveScanFolderHandle(handle: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_FOLDER_HANDLES], 'readwrite');
    tx.objectStore(STORE_FOLDER_HANDLES).put({ id: 'primary-music-folder', handle });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store folder handle'));
    };
  });
}

export async function loadScanFolderHandle<T = unknown>(): Promise<T | null> {
  const record = await runTx<{ id: string; handle: T } | undefined>(
    [STORE_FOLDER_HANDLES],
    'readonly',
    (tx) => tx.objectStore(STORE_FOLDER_HANDLES).get('primary-music-folder')
  );
  return record?.handle ?? null;
}

export async function clearScanFolderHandle(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_FOLDER_HANDLES], 'readwrite');
    tx.objectStore(STORE_FOLDER_HANDLES).delete('primary-music-folder');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear folder handle'));
    };
  });
}

export async function getAllArtistPhotos(): Promise<ArtistPhotoRecord[]> {
  return runTx<ArtistPhotoRecord[]>([STORE_ARTIST_PHOTOS], 'readonly', (tx) =>
    tx.objectStore(STORE_ARTIST_PHOTOS).getAll()
  );
}

export async function saveArtistPhoto(record: ArtistPhotoRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ARTIST_PHOTOS], 'readwrite');
    tx.objectStore(STORE_ARTIST_PHOTOS).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save artist photo'));
    };
  });
}

export async function deleteArtistPhoto(key: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ARTIST_PHOTOS], 'readwrite');
    tx.objectStore(STORE_ARTIST_PHOTOS).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete artist photo'));
    };
  });
}

export async function clearOfflineLibrary(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_TRACKS, STORE_AUDIO, STORE_PLAYLISTS, STORE_ARTIST_PHOTOS],
      'readwrite'
    );
    tx.objectStore(STORE_TRACKS).clear();
    tx.objectStore(STORE_AUDIO).clear();
    tx.objectStore(STORE_PLAYLISTS).clear();
    tx.objectStore(STORE_ARTIST_PHOTOS).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear offline vault'));
    };
  });
}

export async function getStorageStats(tracks: Track[]): Promise<StorageEstimateInfo> {
  const totalAudioBytes = tracks.reduce((sum, t) => sum + (t.fileSize || 0), 0);
  let usageBytes = totalAudioBytes;
  let quotaBytes = 1024 * 1024 * 1024 * 4;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usageBytes = est.usage;
      if (typeof est.quota === 'number' && est.quota > 0) quotaBytes = est.quota;
    } catch {
      // ignore fallback
    }
  }

  return {
    usageBytes,
    quotaBytes,
    trackCount: tracks.length,
    totalAudioBytes,
  };
}
