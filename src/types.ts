export type ContentType = 'text' | 'code' | 'link' | 'color' | 'image' | 'files';

export type ThemeMode = 'system' | 'dark' | 'light';
export type CardColorMode = 'app' | 'type';
export type CopyToastPosition = 'top-center' | 'bottom-center' | 'bottom-right' | 'near-cursor';

export interface ClipboardItem {
  id: number;
  contentType: ContentType;
  textContent: string;
  alias?: string | null;
  previewTitle?: string | null;
  metadataJson?: string | null;
  sourceApp: string;
  sourceColor: string;
  sourceIcon?: string | null;
  charCount: number;
  contentHash: string;
  createdAt: number;
  updatedAt: number;
  pinboardIds: number[];
}

export interface Pinboard {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
  itemCount: number;
}

export interface AppSettings {
  theme: ThemeMode;
  cardColorMode: CardColorMode;
  copyToastEnabled: boolean;
  copyToastPosition: CopyToastPosition;
  soundEnabled: boolean;
  shortcut: string;
  pasteNextShortcut: string;
  pauseShortcut: string;
  plainTextShortcut: string;
  quickLookShortcut: string;
  launchAtStartup: boolean;
  shelfHeight: number;
  shelfWidthPercent: number;
  cardWidth: number;
  quickLookWidth: number;
  quickLookHeight: number;
  maxHistory: number;
  plainTextDefault: boolean;
  ignoreApps: string[];
  paused: boolean;
}
