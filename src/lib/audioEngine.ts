import { EqSettings, Track } from '../types/music';

export const EQ_PRESETS: Record<string, EqSettings['bands']> = {
  'OnePlus Bass': { hz60: 3.5, hz230: 1.5, hz910: 0, khz3_6: 1.5, khz14: 2.5 },
  Flat: { hz60: 0, hz230: 0, hz910: 0, khz3_6: 0, khz14: 0 },
  'Vocal Clarity': { hz60: -2, hz230: 0, hz910: 3.5, khz3_6: 4, khz14: 1.5 },
  Acoustic: { hz60: 2, hz230: 1, hz910: 1.5, khz3_6: 2.5, khz14: 2 },
  Electronic: { hz60: 4.5, hz230: 2, hz910: -1, khz3_6: 2.5, khz14: 4 },
  'Late Night': { hz60: 1.5, hz230: 2, hz910: 1, khz3_6: -1, khz14: -2 },
};

export class GrooveAudioEngine {
  private audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private currentUrl: string | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private playbackRate = 1;
  private lastEq: EqSettings | null = null;
  private isEqChainConnected = false;
  private visualizerActive = false;
  private hardwareAudioBypass = true;
  private keepPlaybackWakeLock = true;
  private isDetachingGraph = false;
  private suspendTimer: number | null = null;
  private binScratch: number[] = [];
  private preloadedNext: { trackId: string; url: string } | null = null;
  private trackedListeners = new Map<string, Set<EventListener>>();

  private lastSyncedTrack: Track | null = null;
  private lastMediaEnabled = false;
  private lastSessionKey = '';
  private lastPlaybackState: 'none' | 'playing' | 'paused' = 'none';
  private handlersBound = false;
  private mediaHandlers: {
    onPlay: () => void;
    onPause: () => void;
    onPrev: () => void;
    onNext: () => void;
    onSeek: (time: number) => void;
  } | null = null;

  private readonly handleInternalPlay = (): void => {
    this.cancelPendingSuspend();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  };

  private readonly handleInternalPause = (): void => {
    if (this.audio.paused) {
      this.scheduleSuspend();
    }
  };

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.audio.crossOrigin = 'anonymous';
    this.setPlaybackRate(1);
    this.bindInternalListeners(this.audio);
  }

  private bindInternalListeners(target: HTMLAudioElement): void {
    target.addEventListener('play', this.handleInternalPlay);
    target.addEventListener('pause', this.handleInternalPause);
  }

  private unbindInternalListeners(target: HTMLAudioElement): void {
    target.removeEventListener('play', this.handleInternalPlay);
    target.removeEventListener('pause', this.handleInternalPause);
  }

  get element(): HTMLAudioElement {
    return this.audio;
  }

  addAudioListener(type: string, listener: EventListener): void {
    let set = this.trackedListeners.get(type);
    if (!set) {
      set = new Set();
      this.trackedListeners.set(type, set);
    }
    if (!set.has(listener)) {
      set.add(listener);
      this.audio.addEventListener(type, listener);
    }
  }

  removeAudioListener(type: string, listener: EventListener): void {
    const set = this.trackedListeners.get(type);
    if (set) {
      set.delete(listener);
      if (set.size === 0) {
        this.trackedListeners.delete(type);
      }
    }
    this.audio.removeEventListener(type, listener);
  }

  private cancelPendingSuspend(): void {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
  }

  private scheduleSuspend(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.cancelPendingSuspend();
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if (this.audio.paused && this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    }, 450);
  }

  private hasActiveEq(eq: EqSettings | null): boolean {
    if (!eq || !eq.enabled) return false;
    return (
      Math.abs(eq.preamp) > 0.01 ||
      Math.abs(eq.bands.hz60) > 0.01 ||
      Math.abs(eq.bands.hz230) > 0.01 ||
      Math.abs(eq.bands.hz910) > 0.01 ||
      Math.abs(eq.bands.khz3_6) > 0.01 ||
      Math.abs(eq.bands.khz14) > 0.01
    );
  }

  private rewireGraph(useEqChain: boolean): void {
    if (!this.ctx || !this.source || !this.preampNode || this.filters.length < 5 || !this.analyser) {
      return;
    }

    const tail: AudioNode = this.visualizerActive ? this.analyser : this.ctx.destination;
    const lastFilter = this.filters[this.filters.length - 1];

    try {
      this.source.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      lastFilter.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      this.analyser.disconnect();
    } catch {
      // Ignore if not yet connected
    }

    if (this.visualizerActive) {
      this.analyser.connect(this.ctx.destination);
    }

    if (useEqChain) {
      this.source.connect(this.preampNode);
      lastFilter.connect(tail);
      this.isEqChainConnected = true;
    } else {
      this.source.connect(tail);
      this.isEqChainConnected = false;
    }
  }

  private ensureGraph(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(this.audio);

    const freqs = [60, 230, 910, 3600, 14000];
    const filters = freqs.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type = idx === 0 ? 'lowshelf' : idx === freqs.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.0;
      filter.gain.value = 0;
      return filter;
    });

    const preampNode = ctx.createGain();
    preampNode.gain.value = 1;

    // Static internal EQ chain: preamp -> filters[0..4]
    let prev: AudioNode = preampNode;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.82;

    this.ctx = ctx;
    this.source = source;
    this.filters = filters;
    this.preampNode = preampNode;
    this.analyser = analyser;
    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    const useEqChain = this.hasActiveEq(this.lastEq);
    this.rewireGraph(useEqChain);
    if (this.lastEq && useEqChain) {
      this.syncEqParameters(this.lastEq);
    }
  }

  private syncEqParameters(eq: EqSettings): void {
    if (!this.ctx || this.filters.length < 5 || !this.preampNode) return;
    const values = eq.enabled
      ? [eq.bands.hz60, eq.bands.hz230, eq.bands.hz910, eq.bands.khz3_6, eq.bands.khz14]
      : [0, 0, 0, 0, 0];

    values.forEach((db, idx) => {
      this.filters[idx].gain.setTargetAtTime(db, this.ctx!.currentTime, 0.04);
    });

    const preampLinear = eq.enabled ? Math.pow(10, eq.preamp / 20) : 1;
    this.preampNode.gain.setTargetAtTime(preampLinear, this.ctx.currentTime, 0.04);
  }

  private detachGraphIfIdle(): void {
    if (
      !this.hardwareAudioBypass ||
      !this.ctx ||
      this.visualizerActive ||
      this.hasActiveEq(this.lastEq) ||
      this.isDetachingGraph
    ) {
      return;
    }

    this.isDetachingGraph = true;
    try {
      this.cancelPendingSuspend();
      const oldAudio = this.audio;
      const oldCtx = this.ctx;
      const savedSrc = this.currentUrl || oldAudio.currentSrc || oldAudio.src;
      const wasPlaying = !oldAudio.paused && !oldAudio.ended;
      const savedTime =
        Number.isFinite(oldAudio.currentTime) && oldAudio.currentTime > 0
          ? oldAudio.currentTime
          : 0;
      const savedVol = oldAudio.volume;
      const savedMuted = oldAudio.muted;

      const lastFilter = this.filters[this.filters.length - 1];
      try {
        this.source?.disconnect();
      } catch {
        // ignore
      }
      try {
        lastFilter?.disconnect();
      } catch {
        // ignore
      }
      try {
        this.analyser?.disconnect();
      } catch {
        // ignore
      }

      this.ctx = null;
      this.source = null;
      this.preampNode = null;
      this.analyser = null;
      this.filters = [];
      this.freqData = null;
      this.isEqChainConnected = false;

      this.unbindInternalListeners(oldAudio);
      for (const [type, set] of this.trackedListeners.entries()) {
        for (const fn of set) {
          oldAudio.removeEventListener(type, fn);
        }
      }
      oldAudio.pause();
      oldAudio.removeAttribute('src');
      oldAudio.load();

      const nextAudio = new Audio();
      nextAudio.preload = 'metadata';
      nextAudio.crossOrigin = 'anonymous';
      nextAudio.volume = savedVol;
      nextAudio.muted = savedMuted;
      this.audio = nextAudio;
      this.setPlaybackRate(this.playbackRate);
      this.bindInternalListeners(nextAudio);
      for (const [type, set] of this.trackedListeners.entries()) {
        for (const fn of set) {
          nextAudio.addEventListener(type, fn);
        }
      }

      if (savedSrc) {
        nextAudio.src = savedSrc;
        const restoreAndResume = () => {
          if (savedTime > 0.05) {
            const maxDur =
              Number.isFinite(nextAudio.duration) && nextAudio.duration > 0
                ? nextAudio.duration
                : savedTime;
            nextAudio.currentTime = Math.min(savedTime, maxDur);
          }
          if (wasPlaying) {
            void nextAudio.play().catch(() => {});
          }
        };
        if (nextAudio.readyState >= 1) {
          restoreAndResume();
        } else {
          nextAudio.addEventListener('loadedmetadata', restoreAndResume, { once: true });
        }
      }

      void oldCtx.close().catch(() => {});
    } finally {
      this.isDetachingGraph = false;
    }
  }

  setHardwareAudioBypass(enabled: boolean): void {
    if (this.hardwareAudioBypass === enabled) return;
    this.hardwareAudioBypass = enabled;
    if (enabled) {
      this.detachGraphIfIdle();
    }
  }

  setVisualizerActive(active: boolean): void {
    if (this.visualizerActive === active) return;
    this.visualizerActive = active;
    if (active && !this.ctx && !this.audio.paused) {
      this.ensureGraph();
      return;
    }
    if (!active && this.ctx && !this.hasActiveEq(this.lastEq) && this.hardwareAudioBypass) {
      this.detachGraphIfIdle();
      return;
    }
    if (this.ctx) {
      this.rewireGraph(this.hasActiveEq(this.lastEq));
    }
  }

  setKeepPlaybackWakeLock(enabled: boolean): void {
    this.keepPlaybackWakeLock = enabled;
  }

  hasPreloadedTrack(trackId: string): boolean {
    return this.preloadedNext?.trackId === trackId;
  }

  preloadNextBlob(trackId: string, blob: Blob): void {
    if (this.preloadedNext?.trackId === trackId) return;
    if (this.preloadedNext) {
      URL.revokeObjectURL(this.preloadedNext.url);
    }
    this.preloadedNext = {
      trackId,
      url: URL.createObjectURL(blob),
    };
  }

  clearPreloadedNext(exceptTrackId?: string): void {
    if (!this.preloadedNext) return;
    if (exceptTrackId && this.preloadedNext.trackId === exceptTrackId) return;
    URL.revokeObjectURL(this.preloadedNext.url);
    this.preloadedNext = null;
  }

  playPreloadedIfAvailable(trackId: string, autoPlay: boolean): Promise<void> | null {
    if (!this.preloadedNext || this.preloadedNext.trackId !== trackId) {
      return null;
    }
    const nextUrl = this.preloadedNext.url;
    this.preloadedNext = null;

    if (this.currentUrl && this.currentUrl !== nextUrl) {
      URL.revokeObjectURL(this.currentUrl);
    }
    this.currentUrl = nextUrl;
    this.audio.src = nextUrl;
    this.audio.load();
    this.setPlaybackRate(this.playbackRate);

    if (autoPlay) {
      return this.play();
    }
    return Promise.resolve();
  }

  async loadBlob(blob: Blob, autoPlay: boolean): Promise<void> {
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
    }
    this.currentUrl = URL.createObjectURL(blob);
    this.audio.src = this.currentUrl;
    this.audio.load();
    this.setPlaybackRate(this.playbackRate);

    if (autoPlay) {
      await this.play();
    }
  }

  async play(): Promise<void> {
    this.cancelPendingSuspend();
    if (!this.ctx && (this.hasActiveEq(this.lastEq) || this.visualizerActive)) {
      this.ensureGraph();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.setPlaybackRate(this.playbackRate);
    await this.audio.play();
  }

  pause(): void {
    this.audio.pause();
    this.scheduleSuspend();
  }

  seek(time: number): void {
    if (Number.isFinite(time) && time >= 0) {
      const maxDur =
        Number.isFinite(this.audio.duration) && this.audio.duration > 0
          ? this.audio.duration
          : time;
      this.audio.currentTime = Math.min(time, maxDur);
    }
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
    this.playbackRate = clamped;
    this.audio.defaultPlaybackRate = clamped;
    this.audio.playbackRate = clamped;
    const pitchAudio = this.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    pitchAudio.preservesPitch = true;
    pitchAudio.webkitPreservesPitch = true;
  }

  setVolume(volume: number, muted: boolean): void {
    this.audio.volume = Math.max(0, Math.min(1, volume));
    this.audio.muted = muted;
  }

  applyEq(eq: EqSettings): void {
    this.lastEq = eq;
    const useEqChain = this.hasActiveEq(eq);

    if (!this.ctx) {
      if (useEqChain && !this.audio.paused) {
        this.ensureGraph();
      }
      return;
    }

    if (!useEqChain && !this.visualizerActive && this.hardwareAudioBypass) {
      this.detachGraphIfIdle();
      return;
    }

    if (useEqChain !== this.isEqChainConnected) {
      this.rewireGraph(useEqChain);
    }
    this.syncEqParameters(eq);
  }

  getFrequencyBins(binCount = 28, out?: number[]): number[] {
    const target = out ?? this.binScratch;
    if (target.length !== binCount) {
      target.length = binCount;
    }

    if (!this.analyser || !this.freqData || !this.visualizerActive) {
      target.fill(0);
      return target;
    }

    this.analyser.getByteFrequencyData(this.freqData);
    const dataLen = this.freqData.length;
    const step = Math.max(1, Math.floor(dataLen / binCount));
    for (let i = 0; i < binCount; i++) {
      let sum = 0;
      const base = Math.min(i * step, dataLen - 1);
      for (let j = 0; j < step; j++) {
        sum += this.freqData[Math.min(base + j, dataLen - 1)];
      }
      target[i] = sum / step / 255;
    }
    return target;
  }

  private getNativeMediaPlugin(): {
    updateSession?: (opts: {
      title: string;
      artist: string;
      album: string;
      artwork: string;
      isPlaying: boolean;
      keepWakeLock?: boolean;
      playbackSpeed: number;
      durationMs: number;
      positionMs: number;
    }) => Promise<void>;
    updatePosition?: (opts: {
      isPlaying: boolean;
      keepWakeLock?: boolean;
      playbackSpeed: number;
      durationMs: number;
      positionMs: number;
    }) => Promise<void>;
    clearSession?: () => Promise<void>;
  } | null {
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            LockscreenMedia?: {
              updateSession?: (opts: {
                title: string;
                artist: string;
                album: string;
                artwork: string;
                isPlaying: boolean;
                keepWakeLock?: boolean;
                playbackSpeed: number;
                durationMs: number;
                positionMs: number;
              }) => Promise<void>;
              updatePosition?: (opts: {
                isPlaying: boolean;
                keepWakeLock?: boolean;
                playbackSpeed: number;
                durationMs: number;
                positionMs: number;
              }) => Promise<void>;
              clearSession?: () => Promise<void>;
            };
          };
        };
      }
    ).Capacitor;
    return cap?.Plugins?.LockscreenMedia ?? null;
  }

  private bindMediaActionHandlersOnce(): void {
    if (this.handlersBound || !('mediaSession' in navigator)) return;
    this.handlersBound = true;
    navigator.mediaSession.setActionHandler('play', () => this.mediaHandlers?.onPlay());
    navigator.mediaSession.setActionHandler('pause', () => this.mediaHandlers?.onPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => this.mediaHandlers?.onPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.mediaHandlers?.onNext());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime !== undefined) this.mediaHandlers?.onSeek(details.seekTime);
    });
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      this.mediaHandlers?.onSeek(Math.max(0, (this.audio.currentTime || 0) - offset));
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      const trackDur = this.lastSyncedTrack?.duration || 0;
      const maxDur = Number.isFinite(this.audio.duration) ? this.audio.duration : trackDur;
      this.mediaHandlers?.onSeek(Math.min(maxDur, (this.audio.currentTime || 0) + offset));
    });
  }

  updateMediaSession(
    track: Track | null,
    isPlaying: boolean,
    enabled: boolean,
    handlers: {
      onPlay: () => void;
      onPause: () => void;
      onPrev: () => void;
      onNext: () => void;
      onSeek: (time: number) => void;
    }
  ): void {
    this.mediaHandlers = handlers;
    const nativePlugin = this.getNativeMediaPlugin();

    if (!enabled || !track) {
      const wasActive = this.lastMediaEnabled && this.lastSyncedTrack !== null;
      this.lastSyncedTrack = null;
      this.lastMediaEnabled = enabled;
      this.lastSessionKey = '';

      if ('mediaSession' in navigator && this.lastPlaybackState !== 'none') {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
        this.lastPlaybackState = 'none';
      }
      if (wasActive && nativePlugin?.clearSession) {
        void nativePlugin.clearSession().catch(() => {});
      }
      return;
    }

    const sessionKey = `${track.id}\0${track.title}\0${track.artist}\0${track.album}\0${track.coverArt ?? ''}`;
    const metadataChanged = !this.lastMediaEnabled || sessionKey !== this.lastSessionKey;

    this.lastSyncedTrack = track;
    this.lastMediaEnabled = enabled;
    this.lastSessionKey = sessionKey;

    const safeDuration =
      Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : track.duration || 0;
    const rawPos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    const safePos =
      safeDuration > 0 ? Math.max(0, Math.min(rawPos, safeDuration)) : Math.max(0, rawPos);
    const nextState: 'playing' | 'paused' = isPlaying ? 'playing' : 'paused';

    if ('mediaSession' in navigator) {
      this.bindMediaActionHandlersOnce();

      if (metadataChanged) {
        const artwork: MediaImage[] = track.coverArt
          ? [{ src: track.coverArt, sizes: '512x512', type: 'image/jpeg' }]
          : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }];
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album,
          artwork,
        });
      }

      if (this.lastPlaybackState !== nextState) {
        navigator.mediaSession.playbackState = nextState;
        this.lastPlaybackState = nextState;
      }

      if ('setPositionState' in navigator.mediaSession && Number.isFinite(safeDuration) && safeDuration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: safeDuration,
            playbackRate: isPlaying ? this.playbackRate : 0,
            position: safePos,
          });
        } catch {
          // ignore unsupported browser edge cases
        }
      }
    }

    if (metadataChanged && nativePlugin?.updateSession) {
      void nativePlugin
        .updateSession({
          title: track.title,
          artist: track.artist,
          album: track.album,
          artwork: track.coverArt ?? '',
          isPlaying,
          keepWakeLock: this.keepPlaybackWakeLock,
          playbackSpeed: this.playbackRate,
          durationMs: Math.max(0, Math.round(safeDuration * 1000)),
          positionMs: Math.max(0, Math.round(safePos * 1000)),
        })
        .catch(() => {});
    } else if (!metadataChanged && nativePlugin?.updatePosition) {
      void nativePlugin
        .updatePosition({
          isPlaying,
          keepWakeLock: this.keepPlaybackWakeLock,
          playbackSpeed: this.playbackRate,
          durationMs: Math.max(0, Math.round(safeDuration * 1000)),
          positionMs: Math.max(0, Math.round(safePos * 1000)),
        })
        .catch(() => {});
    }
  }

  updatePositionState(
    positionSec: number,
    durationSec: number,
    isPlaying: boolean,
    enabled: boolean
  ): void {
    if (!enabled) return;

    const resolvedDuration =
      Number.isFinite(durationSec) && durationSec > 0
        ? durationSec
        : Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : this.lastSyncedTrack?.duration || 0;

    const safePos =
      resolvedDuration > 0
        ? Math.max(0, Math.min(Number.isFinite(positionSec) ? positionSec : 0, resolvedDuration))
        : Math.max(0, Number.isFinite(positionSec) ? positionSec : 0);

    const nextState: 'playing' | 'paused' = isPlaying ? 'playing' : 'paused';

    if ('mediaSession' in navigator) {
      if (this.lastPlaybackState !== nextState) {
        navigator.mediaSession.playbackState = nextState;
        this.lastPlaybackState = nextState;
      }
      if ('setPositionState' in navigator.mediaSession && resolvedDuration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: resolvedDuration,
            playbackRate: isPlaying ? this.playbackRate : 0,
            position: safePos,
          });
        } catch {
          // ignore unsupported browser edge cases
        }
      }
    }

    if (!this.lastMediaEnabled || !this.lastSyncedTrack) return;
    const nativePlugin = this.getNativeMediaPlugin();
    if (nativePlugin?.updatePosition) {
      void nativePlugin
        .updatePosition({
          isPlaying,
          keepWakeLock: this.keepPlaybackWakeLock,
          playbackSpeed: this.playbackRate,
          durationMs: Math.max(0, Math.round(resolvedDuration * 1000)),
          positionMs: Math.max(0, Math.round(safePos * 1000)),
        })
        .catch(() => {});
    } else if (nativePlugin?.updateSession) {
      void nativePlugin
        .updateSession({
          title: this.lastSyncedTrack.title,
          artist: this.lastSyncedTrack.artist,
          album: this.lastSyncedTrack.album,
          artwork: this.lastSyncedTrack.coverArt ?? '',
          isPlaying,
          keepWakeLock: this.keepPlaybackWakeLock,
          playbackSpeed: this.playbackRate,
          durationMs: Math.max(0, Math.round(resolvedDuration * 1000)),
          positionMs: Math.max(0, Math.round(safePos * 1000)),
        })
        .catch(() => {});
    }
  }

  releasePausedSession(): void {
    if (!this.audio.paused) return;
    this.lastSessionKey = '';
    if ('mediaSession' in navigator && this.lastPlaybackState !== 'none') {
      navigator.mediaSession.playbackState = 'none';
      this.lastPlaybackState = 'none';
    }
    const nativePlugin = this.getNativeMediaPlugin();
    if (nativePlugin?.clearSession) {
      void nativePlugin.clearSession().catch(() => {});
    }
  }

  dispose(): void {
    this.cancelPendingSuspend();
    this.clearPreloadedNext();
    if (this.currentUrl) URL.revokeObjectURL(this.currentUrl);
    if (this.ctx) {
      void this.ctx.close();
    }
  }
}
