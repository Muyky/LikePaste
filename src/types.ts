export type ContentType = 'text' | 'code' | 'link' | 'color' | 'image' | 'files';

export type ThemeMode = 'system' | 'dark' | 'light';
export type CardSurfaceStyle = 'solid' | 'glass' | 'frost';
export type AppLanguage = 'zh-CN' | 'en-US';
export type CardColorMode = 'app' | 'type';
export type CopyToastPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'near-cursor';
type PinImageSizeMode = 'adaptive' | 'scale' | 'match-floating';

export type LayoutMode =
  | 'bottom'
  | 'top'
  | 'side-right'
  | 'side-left'
  | 'center-spotlight'
  | 'cursor-popover';

export interface ClipboardItem {
  id: number;
  contentType: ContentType;
  textContent: string;
  alias?: string | null;
  ocrText?: string | null;
  previewTitle?: string | null;
  metadataJson?: string | null;
  sourceApp: string;
  sourceColor: string;
  sourceIcon?: string | null;
  charCount: number;
  contentHash: string;
  isFavorite?: boolean;
  sortOrder?: number;
  isSensitive?: boolean;
  hasRichSnapshot?: boolean;
  expiresAt?: number | null;
  createdAt: number;
  updatedAt: number;
  pinboardIds: number[];
}

export interface OcrWordBox {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface OcrLineBox {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  words: OcrWordBox[];
}

export interface OcrLayout {
  width: number;
  height: number;
  version?: number;
  lines: OcrLineBox[];
}

export interface OcrLayoutPayload {
  item: ClipboardItem;
  layout: OcrLayout | null;
}

export interface ImageQuickAccessPayload {
  itemId: number;
  imagePath: string;
  width: number;
  height: number;
  sourceApp: string;
  durationMs: number;
}

export interface SmartRule {
  id: string;
  name: string;
  enabled: boolean;
  matchType: 'any' | ContentType;
  matchApp: string;
  matchKeyword: string;
  actionPinboardId?: number | null;
  actionStripTracking: boolean;
  actionFavorite: boolean;
  actionSensitiveTtl?: number | null;
}

interface TypeStat {
  contentType: string;
  count: number;
}

interface AppStat {
  sourceApp: string;
  sourceColor: string;
  count: number;
}

interface DailyStat {
  date: string;
  count: number;
}

export interface ClipboardStats {
  totalItems: number;
  todayItems: number;
  weekItems: number;
  favoriteItems: number;
  pinnedItems: number;
  sensitiveItems: number;
  totalChars: number;
  byType: TypeStat[];
  topApps: AppStat[];
  dailyLast7Days: DailyStat[];
}

export interface Pinboard {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
  itemCount: number;
}

export interface StackState {
  items: ClipboardItem[];
  autoCollect: boolean;
}

export interface RunningAppInfo {
  appName: string;
  processExe: string;
  windowTitle: string;
  iconPath?: string | null;
}

export interface StorageInfo {
  dbSizeBytes: number;
  imagesSizeBytes: number;
  imageCount: number;
}

export interface PinnedCard {
  id: number;
  itemId?: number | null;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  capsuleW: number;
  capsuleH: number;
  opacity: number;
  form: 'card' | 'capsule' | 'strip' | string;
  dockEdge?: 'left' | 'right' | string | null;
  alwaysOnTop: boolean;
  title?: string | null;
  color: string;
  extraItemIds?: number[];
  createdAt: number;
  updatedAt: number;
}

export interface PinnedCardPatch {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  capsuleW?: number;
  capsuleH?: number;
  opacity?: number;
  form?: string;
  dockEdge?: string;
  alwaysOnTop?: boolean;
  title?: string;
  color?: string;
  extraItemIds?: number[];
}

export interface FileEntryInfo {
  path: string;
  name: string;
  ext: string;
  exists: boolean;
  isDir: boolean;
  sizeBytes: number;
  modifiedMs?: number | null;
  textPreview?: string | null;
}

export interface BackupExportResult {
  filePath: string;
  itemCount: number;
  pinboardCount: number;
  imageCount: number;
  sizeBytes: number;
}

export interface BackupImportResult {
  importedItems: number;
  skippedItems: number;
  importedPinboards: number;
  restoredImages: number;
}

export interface ScratchpadState {
  content: string;
  autoCollect: boolean;
}

export interface SmartActionButton {
  id: string;
  label: string;
  kind: 'open-url' | 'copy-text' | 'reveal-file' | 'open-file';
  value: string;
  primary: boolean;
}

export interface SmartActionPayload {
  category: string;
  badge: string;
  accent: string;
  title: string;
  subtitle: string;
  actions: SmartActionButton[];
  durationMs: number;
}

export interface AppSettings {
  theme: ThemeMode;
  cardSurfaceStyle: CardSurfaceStyle;
  fontFamily?: string;
  codeFontFamily?: string;
  fontSize?: number;
  language: AppLanguage;
  cardColorMode: CardColorMode;
  layoutMode: LayoutMode;
  keepOpen: boolean;
  copyToastEnabled: boolean;
  copyToastPosition: CopyToastPosition;
  smartActionEnabled: boolean;
  smartActionPosition: CopyToastPosition;
  smartActionDurationMs: number;
  smartActionCategories: string[];
  soundEnabled: boolean;
  shortcut: string;
  pasteNextShortcut: string;
  pauseShortcut: string;
  plainTextShortcut: string;
  quickLookShortcut: string;
  launchAtStartup: boolean;
  updateNotifyEnabled?: boolean;
  ecoModeEnabled?: boolean;
  shelfHeight: number;
  shelfWidthPercent: number;
  sideDrawerWidth: number;
  popoverWidth: number;
  popoverHeight: number;
  cardWidth: number;
  drawerCardHeight?: number;
  listRowHeight?: number;
  cardWidthLocked: boolean;
  quickLookWidth: number;
  quickLookHeight: number;
  maxHistory: number;
  retentionDays: number;
  plainTextDefault: boolean;
  richSnapshotEnabled: boolean;
  imageQuickAccessEnabled: boolean;
  imageQuickAccessPosition: CopyToastPosition;
  imageQuickAccessDurationMs: number;
  imageQuickAccessSyncTimer?: boolean;
  imageQuickAccessMaxCards?: number;
  imageSaveDir: string;
  pinImageSizeMode: PinImageSizeMode;
  pinImageScalePercent: number;
  capsuleDefaultWidth: number;
  markdownPreviewEnabled: boolean;
  cardMarkdownMode: 'markdown' | 'source';
  noviceMode: boolean;
  onboardingCompleted: boolean;
  ocrEnabled: boolean;
  autoOcrEnabled?: boolean;
  imageEditorEnabled?: boolean;
  qrCodeEnabled?: boolean;
  pasteStackEnabled?: boolean;
  scratchpadEnabled?: boolean;
  newCardEnabled?: boolean;
  similarImageSearchEnabled?: boolean;
  smartRulesEnabled?: boolean;
  pinCardsEnabled?: boolean;
  unifiedOverlayEnabled?: boolean;
  statsEnabled?: boolean;
  wysiwygMarkdownEnabled?: boolean;
  sensitiveProtectEnabled: boolean;
  sensitiveTtlSeconds: number;
  smartRules: SmartRule[];
  ignoreApps: string[];
  paused: boolean;
}
