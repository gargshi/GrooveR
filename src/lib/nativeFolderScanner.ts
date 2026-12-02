export interface NativeFolderInfo {
  folderName: string | null;
  uri: string | null;
}

export interface NativeListedAudioFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

interface FolderScannerPlugin {
  pickFolder: () => Promise<NativeFolderInfo>;
  getSavedFolder: () => Promise<NativeFolderInfo>;
  clearFolder: () => Promise<void>;
  listAudioFiles: (opts: { uri: string }) => Promise<{
    folderName?: string;
    files: NativeListedAudioFile[];
  }>;
  readAudioFile: (opts: { uri: string }) => Promise<{
    base64: string;
    mimeType?: string;
    name?: string;
  }>;
}

export function getNativeFolderScannerPlugin(): FolderScannerPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { FolderScanner?: FolderScannerPlugin };
      };
    }
  ).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.FolderScanner ?? null;
}

export function base64ToFile(
  base64: string,
  name: string,
  mimeType: string
): File {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], name, { type: mimeType || 'audio/mpeg' });
}
