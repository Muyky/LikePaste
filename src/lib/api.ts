import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AppSettings,
  BackupExportResult,
  BackupImportResult,
  ClipboardItem,
  ClipboardStats,
  FileEntryInfo,
  ImageQuickAccessPayload,
  OcrLayoutPayload,
  Pinboard,
  PinnedCard,
  PinnedCardPatch,
  RunningAppInfo,
  ScratchpadState,
  SmartActionPayload,
  StackState,
  StorageInfo,
} from '../types';
import { DEFAULT_APP_SETTINGS } from './defaultSettings';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function resolveImageSrc(rawPath: string, maxDim?: number): string {
  if (!rawPath) return '';
  if (rawPath.startsWith('data:') || rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return rawPath;
  }
  if (isTauriRuntime()) {
    const parts = rawPath.split(/[/\\]/);
    const fileName = parts[parts.length - 1] || rawPath;
    const base = convertFileSrc(fileName, 'likepaste-img');
    return maxDim ? `${base}?max=${Math.round(maxDim)}` : base;
  }
  return rawPath;
}

// In-memory store used only when previewing in a standard browser (lazy-loaded so prod bundle excludes mockData)
let mockLoaded = false;
let mockItems: ClipboardItem[] = [];
let mockPinboards: Pinboard[] = [];
let mockPinboardOrders: Record<number, number[]> = {
  1: [101, 107],
  2: [104],
  3: [102, 106, 109],
};
let mockSettings: AppSettings = { ...DEFAULT_APP_SETTINGS };
let nextPinboardId = 10;

async function ensureMockLoaded(): Promise<void> {
  if (mockLoaded) return;
  const mod = await import('./mockData');
  mockItems = [...mod.INITIAL_MOCK_ITEMS];
  mockPinboards = [...mod.INITIAL_MOCK_PINBOARDS];
  mockSettings = { ...mod.INITIAL_MOCK_SETTINGS };
  mockLoaded = true;
}

export async function listItems(params: {
  query?: string;
  pinboardId?: number | null;
  contentType?: string;
  imageColor?: string;
  imageAspect?: string;
  limit?: number;
  offset?: number;
  cursor?: {
    isFavorite: boolean;
    sortOrder: number;
    updatedAt: number;
    id: number;
  };
}): Promise<ClipboardItem[]> {
  const limit = params.limit ?? 40;
  const offset = params.offset ?? 0;

  if (isTauriRuntime()) {
    return invoke<ClipboardItem[]>('list_items', {
      query: params.query || null,
      pinboardId: params.pinboardId ?? null,
      contentType: params.contentType && params.contentType !== 'all' ? params.contentType : null,
      imageColor: params.imageColor && params.imageColor !== 'all' ? params.imageColor : null,
      imageAspect: params.imageAspect && params.imageAspect !== 'all' ? params.imageAspect : null,
      limit,
      offset,
      cursorFavorite: params.cursor ? params.cursor.isFavorite : null,
      cursorSortOrder: params.cursor ? params.cursor.sortOrder : null,
      cursorUpdatedAt: params.cursor ? params.cursor.updatedAt : null,
      cursorId: params.cursor ? params.cursor.id : null,
    });
  }

  await ensureMockLoaded();
  let res = [...mockItems];
  if (params.pinboardId != null) {
    res = res.filter((it) => it.pinboardIds.includes(params.pinboardId!));
    const order = mockPinboardOrders[params.pinboardId] ?? [];
    res.sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return b.updatedAt - a.updatedAt;
    });
  } else {
    res.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  if (params.contentType && params.contentType !== 'all') {
    if (params.contentType === 'favorite') {
      res = res.filter((it) => Boolean(it.isFavorite));
    } else {
      res = res.filter((it) => it.contentType === params.contentType);
    }
  }
  if (params.query && params.query.trim()) {
    const q = params.query.trim().toLowerCase();
    const qCompact = q.replace(/\s+/g, '');
    res = res.filter(
      (it) =>
        it.textContent.toLowerCase().includes(q) ||
        it.sourceApp.toLowerCase().includes(q) ||
        (it.alias?.toLowerCase().includes(q) ?? false) ||
        (it.ocrText?.toLowerCase().includes(q) ?? false) ||
        (it.ocrText?.toLowerCase().replace(/\s+/g, '').includes(qCompact) ?? false) ||
        (it.previewTitle?.toLowerCase().includes(q) ?? false)
    );
  }
  return res.slice(offset, offset + limit);
}

export async function findSimilarImages(
  itemId: number,
  maxDistance = 18,
  limit = 40
): Promise<ClipboardItem[]> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem[]>('find_similar_images', {
      itemId,
      maxDistance,
      limit,
    });
  }
  return mockItems.filter((it) => it.contentType === 'image').slice(0, limit);
}

export async function deleteItem(id: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('delete_item', { id });
  }
  mockItems = mockItems.filter((it) => it.id !== id);
}

export async function undoLastDelete(): Promise<ClipboardItem[]> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem[]>('undo_last_delete');
  }
  return [];
}

export async function updateItemContent(
  id: number,
  alias: string | null,
  textContent?: string
): Promise<ClipboardItem> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem>('update_item_content', {
      id,
      alias,
      textContent: textContent ?? null,
    });
  }
  let updated: ClipboardItem | undefined;
  mockItems = mockItems.map((it) => {
    if (it.id !== id) return it;
    const nextText = textContent !== undefined ? textContent : it.textContent;
    updated = {
      ...it,
      alias: alias?.trim() || null,
      textContent: nextText,
      charCount: nextText.length,
    };
    return updated;
  });
  if (!updated) throw new Error('Item not found');
  return updated;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_external_url', { url });
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function revealInExplorer(filePath: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('reveal_in_explorer', { filePath });
  }
}

export async function testCopyToast(position: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('test_copy_toast', { position });
  }
}

export async function hideSmartAction(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('hide_smart_action');
  }
}

export async function executeSmartAction(kind: string, value: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('execute_smart_action', { kind, value });
  }
  if (kind === 'open-url') window.open(value, '_blank', 'noopener,noreferrer');
  if (kind === 'copy-text' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
  }
}

export async function testSmartAction(position: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('test_smart_action', { position });
  }
}

export async function subscribeSmartActionShow(
  onShow: (payload: SmartActionPayload) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<SmartActionPayload>('smart-action-show', (e) => onShow(e.payload));
}

// --- Scratchpad / Collector Inbox ---
let mockScratchpad: ScratchpadState = { content: '', autoCollect: false };

export async function closeScratchpadWindow(): Promise<void> {
  if (isTauriRuntime()) return invoke('close_scratchpad_window');
}

export async function toggleScratchpadWindow(): Promise<void> {
  if (isTauriRuntime()) return invoke('toggle_scratchpad_window');
}

export async function getScratchpadState(): Promise<ScratchpadState> {
  if (isTauriRuntime()) return invoke<ScratchpadState>('get_scratchpad_state');
  return { ...mockScratchpad };
}

export async function saveScratchpadContent(content: string): Promise<ScratchpadState> {
  if (isTauriRuntime()) return invoke<ScratchpadState>('save_scratchpad_content', { content });
  mockScratchpad = { ...mockScratchpad, content };
  return { ...mockScratchpad };
}

export async function setScratchpadAutoCollect(enabled: boolean): Promise<ScratchpadState> {
  if (isTauriRuntime()) return invoke<ScratchpadState>('set_scratchpad_auto_collect', { enabled });
  mockScratchpad = { ...mockScratchpad, autoCollect: enabled };
  return { ...mockScratchpad };
}

export async function appendToScratchpad(item: ClipboardItem): Promise<ScratchpadState> {
  if (isTauriRuntime()) return invoke<ScratchpadState>('append_to_scratchpad', { item });
  const entry = `> 来源：**${item.sourceApp}**\n\n${item.textContent}\n`;
  mockScratchpad = {
    ...mockScratchpad,
    content: mockScratchpad.content ? `${mockScratchpad.content}\n---\n\n${entry}` : entry,
  };
  return { ...mockScratchpad };
}

export async function appendBatchToScratchpad(items: ClipboardItem[]): Promise<ScratchpadState> {
  if (isTauriRuntime()) return invoke<ScratchpadState>('append_batch_to_scratchpad', { items });
  for (const it of items) await appendToScratchpad(it);
  return { ...mockScratchpad };
}

export async function subscribeScratchpadUpdated(
  onUpdate: (state: ScratchpadState) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<ScratchpadState>('scratchpad-updated', (e) => onUpdate(e.payload));
}

export async function runHistoryCleanup(): Promise<number> {
  if (isTauriRuntime()) return invoke<number>('run_history_cleanup');
  return 0;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  if (isTauriRuntime()) return invoke<StorageInfo>('get_storage_info');
  return { dbSizeBytes: 128 * 1024, imagesSizeBytes: 512 * 1024, imageCount: 4 };
}

export async function clearUnpinned(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('clear_unpinned');
  }
  mockItems = mockItems.filter((it) => it.pinboardIds.length > 0);
}

export async function listPinboards(): Promise<Pinboard[]> {
  if (isTauriRuntime()) {
    return invoke<Pinboard[]>('list_pinboards');
  }
  return mockPinboards.map((pb) => ({
    ...pb,
    itemCount: mockItems.filter((it) => it.pinboardIds.includes(pb.id)).length,
  }));
}

export async function createPinboard(name: string, color: string): Promise<Pinboard> {
  if (isTauriRuntime()) {
    return invoke<Pinboard>('create_pinboard', { name, color });
  }
  const pb: Pinboard = {
    id: nextPinboardId++,
    name,
    color,
    sortOrder: mockPinboards.length + 1,
    itemCount: 0,
  };
  mockPinboards = [...mockPinboards, pb];
  mockPinboardOrders[pb.id] = [];
  return pb;
}

export async function deletePinboard(id: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('delete_pinboard', { id });
  }
  mockPinboards = mockPinboards.filter((p) => p.id !== id);
  mockItems = mockItems.map((it) => ({
    ...it,
    pinboardIds: it.pinboardIds.filter((pid) => pid !== id),
  }));
}

export async function updatePinboard(id: number, name: string, color: string): Promise<Pinboard> {
  if (isTauriRuntime()) {
    return invoke<Pinboard>('update_pinboard', { id, name, color });
  }
  let updated: Pinboard | undefined;
  mockPinboards = mockPinboards.map((p) => {
    if (p.id !== id) return p;
    updated = { ...p, name, color };
    return updated;
  });
  return updated ?? { id, name, color, sortOrder: 0, itemCount: 0 };
}

export async function reorderPinboards(orderedIds: number[]): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('reorder_pinboards', { orderedIds });
  }
  const map = new Map(mockPinboards.map((p) => [p.id, p]));
  mockPinboards = orderedIds
    .map((id, idx) => {
      const p = map.get(id);
      return p ? { ...p, sortOrder: idx } : null;
    })
    .filter((p): p is Pinboard => p !== null);
}

export async function assignItemToPinboard(itemId: number, pinboardId: number): Promise<number[]> {
  if (isTauriRuntime()) {
    return invoke<number[]>('assign_item_to_pinboard', { itemId, pinboardId });
  }
  let updatedIds: number[] = [];
  mockItems = mockItems.map((it) => {
    if (it.id !== itemId) return it;
    updatedIds = it.pinboardIds.includes(pinboardId)
      ? it.pinboardIds
      : [...it.pinboardIds, pinboardId];
    return { ...it, pinboardIds: updatedIds };
  });
  const ord = mockPinboardOrders[pinboardId] ?? [];
  if (!ord.includes(itemId)) {
    mockPinboardOrders[pinboardId] = [...ord, itemId];
  }
  return updatedIds;
}

export async function toggleItemPinboard(itemId: number, pinboardId: number): Promise<number[]> {
  if (isTauriRuntime()) {
    return invoke<number[]>('toggle_item_pinboard', { itemId, pinboardId });
  }
  let updatedIds: number[] = [];
  mockItems = mockItems.map((it) => {
    if (it.id !== itemId) return it;
    const exists = it.pinboardIds.includes(pinboardId);
    updatedIds = exists
      ? it.pinboardIds.filter((p) => p !== pinboardId)
      : [...it.pinboardIds, pinboardId];
    return { ...it, pinboardIds: updatedIds };
  });
  return updatedIds;
}

export async function reorderHistoryItems(orderedItemIds: number[]): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('reorder_history_items', { orderedItemIds });
  }
  const map = new Map(mockItems.map((it) => [it.id, it]));
  const reordered = orderedItemIds
    .map((id) => map.get(id))
    .filter((it): it is ClipboardItem => Boolean(it));
  const idSet = new Set(orderedItemIds);
  const rest = mockItems.filter((it) => !idSet.has(it.id));
  mockItems = [...reordered, ...rest];
}

export async function reorderPinboardItems(
  pinboardId: number,
  orderedItemIds: number[]
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('reorder_pinboard_items', { pinboardId, orderedItemIds });
  }
  mockPinboardOrders[pinboardId] = [...orderedItemIds];
}

export async function listRunningApps(): Promise<RunningAppInfo[]> {
  if (isTauriRuntime()) {
    return invoke<RunningAppInfo[]>('list_running_apps');
  }
  return [
    { appName: 'Code', processExe: 'Code.exe', windowTitle: 'LikePaste - Visual Studio Code' },
    { appName: 'chrome', processExe: 'chrome.exe', windowTitle: 'Google Chrome' },
    { appName: 'WeChat', processExe: 'WeChat.exe', windowTitle: '微信' },
    { appName: '1Password', processExe: '1Password.exe', windowTitle: '1Password' },
  ];
}

export async function getSettings(): Promise<AppSettings> {
  if (isTauriRuntime()) {
    return invoke<AppSettings>('get_settings');
  }
  await ensureMockLoaded();
  return { ...mockSettings };
}

export async function getSettingsFilePath(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('get_settings_file_path');
  }
  return 'settings.json (Browser Preview)';
}

export async function getLogFilePath(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('get_log_file_path');
  }
  return 'logs/likepaste.log (Browser Preview)';
}

export const GITHUB_REPO_SLUG = 'Muyky/LikePaste';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_SLUG}`;

export interface UpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'no-release' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  releaseNotes?: string;
  publishedAt?: string;
  errorMessage?: string;
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function checkGitHubReleaseUpdate(
  currentVersion: string
): Promise<UpdateCheckResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases/latest`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      }
    );
    if (resp.status === 404) {
      return { status: 'no-release', currentVersion };
    }
    if (!resp.ok) {
      return {
        status: 'error',
        currentVersion,
        errorMessage: `GitHub API (${resp.status})`,
      };
    }
    const data = (await resp.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      published_at?: string;
    };
    const latest = (data.tag_name ?? '').replace(/^v/i, '').trim();
    if (!latest) {
      return { status: 'no-release', currentVersion };
    }
    const cmp = compareSemver(latest, currentVersion);
    if (cmp > 0) {
      return {
        status: 'update-available',
        currentVersion,
        latestVersion: latest,
        releaseUrl: data.html_url || `${GITHUB_REPO_URL}/releases`,
        releaseNotes: (data.body || '').trim(),
        publishedAt: data.published_at,
      };
    }
    return {
      status: 'up-to-date',
      currentVersion,
      latestVersion: latest,
      releaseUrl: data.html_url || `${GITHUB_REPO_URL}/releases`,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('save_settings', { settings });
  }
  mockSettings = { ...settings };
}

export function syncNativeSurfaces(): Promise<void> {
  if (!isTauriRuntime()) return Promise.resolve();
  return invoke<void>('sync_native_surfaces').catch(() => {});
}

export async function setKeepOpen(keepOpen: boolean): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('set_keep_open', { keepOpen });
  }
  mockSettings = { ...mockSettings, keepOpen };
}

export async function resizeShelfHeight(height: number, persist: boolean): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('resize_shelf_height', { height: Math.round(height), persist });
  }
  mockSettings = { ...mockSettings, shelfHeight: Math.round(height) };
}

export async function resizeSideWidth(width: number, persist: boolean): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('resize_side_width', { width: Math.round(width), persist });
  }
  mockSettings = { ...mockSettings, sideDrawerWidth: Math.round(width) };
}

export async function resizePopoverSize(
  width: number,
  height: number,
  persist: boolean
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('resize_popover_size', {
      width: Math.round(width),
      height: Math.round(height),
      persist,
    });
  }
  mockSettings = {
    ...mockSettings,
    popoverWidth: Math.round(width),
    popoverHeight: Math.round(height),
  };
}

export async function pasteItem(
  item: ClipboardItem,
  plainText: boolean,
  autoPaste = true
): Promise<string | void> {
  if (isTauriRuntime()) {
    if (item.contentType === 'image') {
      return invoke('paste_image_item', { imagePath: item.textContent, autoPaste });
    }
    return invoke<string>('paste_item', {
      itemId: plainText ? null : item.id > 0 ? item.id : null,
      text: item.textContent,
      plainText,
      autoPaste,
    });
  }
  if (navigator.clipboard?.writeText && item.contentType !== 'image') {
    await navigator.clipboard.writeText(item.textContent);
  }
  return 'plain';
}

export async function pasteTableAsMarkdown(
  item: ClipboardItem,
  autoPaste = true
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('paste_table_as_markdown', {
      text: item.textContent,
      autoPaste,
    });
  }
  return item.textContent;
}

export async function pasteMathmlForWord(
  plainText: string,
  mathmlFragment: string,
  autoPaste = true
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('paste_mathml_for_word', {
      plainText,
      mathmlFragment,
      autoPaste,
    });
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plainText);
  }
}

export async function hideShelf(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('hide_shelf');
  }
}

export async function revealMainShelf(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('reveal_main_shelf');
  }
}

export async function openQuickLook(item: ClipboardItem): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_quicklook', { item });
  }
}

export async function getQuickLookItem(): Promise<ClipboardItem | null> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem | null>('get_quicklook_item');
  }
  return null;
}

export async function getQuickLookMode(): Promise<'preview' | 'edit' | 'extract'> {
  if (isTauriRuntime()) {
    const m = await invoke<string>('get_quicklook_mode');
    if (m === 'edit' || m === 'extract') return m;
  }
  return 'preview';
}

export async function subscribeQuickLookClosed(onClosed: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen('quicklook-closed', () => onClosed());
}

export async function notifyWindowReady(label: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('window_ready', { label });
  }
}

export async function confirmWindowDestroy(label: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('confirm_window_destroy', { label });
  }
}

export async function takePendingOverlayMode(): Promise<unknown | null> {
  if (isTauriRuntime()) {
    return invoke<unknown | null>('take_pending_overlay_mode');
  }
  return null;
}

export async function takePendingSmartAction(): Promise<SmartActionPayload | null> {
  if (isTauriRuntime()) {
    return invoke<SmartActionPayload | null>('take_pending_smart_action');
  }
  return null;
}

export async function takePendingImageQa(): Promise<ImageQuickAccessPayload[]> {
  if (isTauriRuntime()) {
    return invoke<ImageQuickAccessPayload[]>('take_pending_image_qa');
  }
  return [];
}

export async function closeQuickLook(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('close_quicklook');
  }
}

export async function updateQuickLookItem(item: ClipboardItem): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('update_quicklook_item', { item });
  }
}

export async function navigateQuickLook(delta: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('navigate_quicklook', { delta });
  }
}

export async function subscribeQuickLookNavigate(
  onNavigate: (delta: number) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<number>('quicklook-navigate', (e) => onNavigate(e.payload));
}

export async function openSettings(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_settings');
  }
}

export async function closeSettings(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('close_settings');
  }
}

export async function subscribeSettingsUpdated(
  onUpdate: (settings: AppSettings) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<AppSettings>('settings-updated', (e) => onUpdate(e.payload));
}

export async function applyLayoutMode(layoutMode: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('apply_layout_mode', { layoutMode });
  }
}

// --- Paste Stack (Independent Window & Rust-backed State) ---
let mockStackState: StackState = { items: [], autoCollect: false };

export async function closeStackWindow(): Promise<void> {
  if (isTauriRuntime()) return invoke('close_stack_window');
}

export async function toggleStackWindow(): Promise<void> {
  if (isTauriRuntime()) return invoke('toggle_stack_window');
}

export async function getStackState(): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('get_stack_state');
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackToggleItem(item: ClipboardItem): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_toggle_item', { item });
  const exists = mockStackState.items.some((i) => i.id === item.id);
  mockStackState = {
    ...mockStackState,
    items: exists
      ? mockStackState.items.filter((i) => i.id !== item.id)
      : [...mockStackState.items, item],
  };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackPushItem(item: ClipboardItem): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_push_item', { item });
  if (!mockStackState.items.some((i) => i.id === item.id)) {
    mockStackState = { ...mockStackState, items: [...mockStackState.items, item] };
  }
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackRemoveAt(index: number): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_remove_at', { index });
  mockStackState = {
    ...mockStackState,
    items: mockStackState.items.filter((_, i) => i !== index),
  };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackReorder(fromIndex: number, toIndex: number): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_reorder', { fromIndex, toIndex });
  const next = [...mockStackState.items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved) next.splice(toIndex, 0, moved);
  mockStackState = { ...mockStackState, items: next };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackReverse(): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_reverse');
  mockStackState = { ...mockStackState, items: [...mockStackState.items].reverse() };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackClear(): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_clear');
  mockStackState = { ...mockStackState, items: [] };
  return { items: [], autoCollect: mockStackState.autoCollect };
}

export async function stackSetAutoCollect(enabled: boolean): Promise<StackState> {
  if (isTauriRuntime()) return invoke<StackState>('stack_set_auto_collect', { enabled });
  mockStackState = { ...mockStackState, autoCollect: enabled };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackPasteNext(): Promise<boolean> {
  if (isTauriRuntime()) return invoke<boolean>('stack_paste_next');
  const [first, ...rest] = mockStackState.items;
  if (!first) return false;
  mockStackState = { ...mockStackState, items: rest };
  await pasteItem(first, false, true);
  return true;
}

export async function stackPasteAt(index: number): Promise<boolean> {
  if (isTauriRuntime()) return invoke<boolean>('stack_paste_at', { index });
  const target = mockStackState.items[index];
  if (!target) return false;
  mockStackState = {
    ...mockStackState,
    items: mockStackState.items.filter((_, i) => i !== index),
  };
  await pasteItem(target, false, true);
  return true;
}

export async function stackPasteMerged(): Promise<number> {
  if (isTauriRuntime()) return invoke<number>('stack_paste_merged');
  const textItems = mockStackState.items.filter((i) => i.contentType !== 'image');
  if (textItems.length === 0) return 0;
  mockStackState = { ...mockStackState, items: [] };
  await pasteItem(
    { ...textItems[0], contentType: 'text', textContent: textItems.map((i) => i.textContent).join('\n') },
    true,
    true
  );
  return textItems.length;
}

export async function subscribeStackUpdated(
  onUpdate: (state: StackState) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<StackState>('stack-updated', (e) => onUpdate(e.payload));
}

export async function setDraggingItem(item: ClipboardItem | null): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('set_dragging_item', { item });
  }
}

export async function stackPushDraggingItem(fallbackText?: string | null): Promise<StackState> {
  if (isTauriRuntime()) {
    return invoke<StackState>('stack_push_dragging_item', { fallbackText: fallbackText ?? null });
  }
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function stackPushItemsBatch(items: ClipboardItem[]): Promise<StackState> {
  if (isTauriRuntime()) {
    return invoke<StackState>('stack_push_items_batch', { items });
  }
  const existing = new Set(mockStackState.items.map((i) => i.id));
  const added = items.filter((i) => !existing.has(i.id));
  mockStackState = { ...mockStackState, items: [...mockStackState.items, ...added] };
  return { items: [...mockStackState.items], autoCollect: mockStackState.autoCollect };
}

export async function runItemOcr(id: number): Promise<OcrLayoutPayload> {
  if (isTauriRuntime()) {
    return invoke<OcrLayoutPayload>('run_item_ocr', { id });
  }
  const target = mockItems.find((i) => i.id === id);
  if (!target) throw new Error('Item not found');
  const updated = { ...target, ocrText: 'LikePaste v1.9.2\nScreenshot Preview · 1920 × 1080' };
  mockItems = mockItems.map((i) => (i.id === id ? updated : i));
  return { item: updated, layout: null };
}

export async function toggleItemFavorite(id: number): Promise<ClipboardItem> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem>('toggle_item_favorite', { id });
  }
  let updated: ClipboardItem | undefined;
  mockItems = mockItems.map((i) => {
    if (i.id !== id) return i;
    updated = { ...i, isFavorite: !i.isFavorite };
    return updated;
  });
  if (!updated) throw new Error('Item not found');
  return updated;
}

export async function setItemSensitive(
  id: number,
  isSensitive: boolean,
  ttlSeconds?: number | null
): Promise<ClipboardItem> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem>('set_item_sensitive', {
      id,
      isSensitive,
      ttlSeconds: ttlSeconds ?? null,
    });
  }
  let updated: ClipboardItem | undefined;
  const expiresAt = isSensitive && ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  mockItems = mockItems.map((i) => {
    if (i.id !== id) return i;
    updated = { ...i, isSensitive, expiresAt };
    return updated;
  });
  if (!updated) throw new Error('Item not found');
  return updated;
}

export async function deleteItemsBatch(ids: number[]): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('delete_items_batch', { ids });
  }
  const idSet = new Set(ids);
  const before = mockItems.length;
  mockItems = mockItems.filter((i) => !idSet.has(i.id));
  return before - mockItems.length;
}

export async function assignItemsToPinboardBatch(
  itemIds: number[],
  pinboardId: number
): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('assign_items_to_pinboard_batch', { itemIds, pinboardId });
  }
  const idSet = new Set(itemIds);
  let added = 0;
  mockItems = mockItems.map((i) => {
    if (!idSet.has(i.id) || i.pinboardIds.includes(pinboardId)) return i;
    added++;
    return { ...i, pinboardIds: [...i.pinboardIds, pinboardId] };
  });
  return added;
}

export async function getClipboardStats(): Promise<ClipboardStats> {
  if (isTauriRuntime()) {
    return invoke<ClipboardStats>('get_clipboard_stats');
  }
  const byTypeMap = new Map<string, number>();
  const appMap = new Map<string, { color: string; count: number }>();
  for (const it of mockItems) {
    byTypeMap.set(it.contentType, (byTypeMap.get(it.contentType) ?? 0) + 1);
    const cur = appMap.get(it.sourceApp) ?? { color: it.sourceColor, count: 0 };
    appMap.set(it.sourceApp, { color: cur.color, count: cur.count + 1 });
  }
  return {
    totalItems: mockItems.length,
    todayItems: mockItems.length,
    weekItems: mockItems.length,
    favoriteItems: mockItems.filter((i) => i.isFavorite).length,
    pinnedItems: mockItems.filter((i) => i.pinboardIds.length > 0).length,
    sensitiveItems: mockItems.filter((i) => i.isSensitive).length,
    totalChars: mockItems.reduce((sum, i) => sum + i.charCount, 0),
    byType: Array.from(byTypeMap.entries()).map(([contentType, count]) => ({ contentType, count })),
    topApps: Array.from(appMap.entries()).map(([sourceApp, v]) => ({
      sourceApp,
      sourceColor: v.color,
      count: v.count,
    })),
    dailyLast7Days: [
      { date: '11/27', count: 12 },
      { date: '11/28', count: 19 },
      { date: '11/29', count: 8 },
      { date: '11/30', count: 24 },
      { date: '12/01', count: 31 },
      { date: '12/02', count: 27 },
      { date: '12/03', count: mockItems.length },
    ],
  };
}

export async function subscribeItemCreated(
  onCreated: (item: ClipboardItem) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<{ item: ClipboardItem }>('item-created', (event) => {
    if (event.payload?.item) onCreated(event.payload.item);
  });
}

export async function subscribeItemUpdated(
  onUpdated: (payload: { item: ClipboardItem; changed: string[] }) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<{ item: ClipboardItem; changed: string[] }>('item-updated', (event) => {
    if (event.payload?.item) onUpdated(event.payload);
  });
}

export async function subscribeItemDeleted(
  onDeleted: (ids: number[]) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<{ ids: number[] }>('item-deleted', (event) => {
    if (Array.isArray(event.payload?.ids)) onDeleted(event.payload.ids);
  });
}

export async function subscribeShelfRefresh(
  onRefresh: (reason: string) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<{ reason: string }>('shelf-refresh', (event) => {
    onRefresh(event.payload?.reason ?? 'refresh');
  });
}

export async function subscribeShelfVisibility(handlers: {
  onHidden: () => void;
  onShown: (settings?: AppSettings) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const [unHidden, unShown] = await Promise.all([
    listen('shelf-hidden', () => handlers.onHidden()),
    listen<AppSettings | null>('shelf-shown', (event) => {
      const payload = event.payload && typeof event.payload === 'object' ? event.payload : undefined;
      handlers.onShown(payload);
    }),
  ]);
  return () => {
    unHidden();
    unShown();
  };
}

// --- v1.7.0 Live Text, Image Quick Access, Pin to Screen & Image Studio ---

export async function ensureItemOcrLayout(id: number): Promise<OcrLayoutPayload> {
  if (isTauriRuntime()) {
    return invoke<OcrLayoutPayload>('ensure_item_ocr_layout', { id });
  }
  const found = mockItems.find((it) => it.id === id);
  if (!found) throw new Error('Item not found');
  return { item: found, layout: null };
}

export async function getItemById(id: number): Promise<ClipboardItem | null> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem | null>('get_item_by_id', { id });
  }
  return mockItems.find((it) => it.id === id) ?? null;
}

export async function exportBackupToDesktop(): Promise<BackupExportResult> {
  if (isTauriRuntime()) {
    return invoke<BackupExportResult>('export_backup_to_desktop');
  }
  return {
    filePath: 'C:\\Users\\Demo\\Desktop\\LikePaste-Backup-demo.json',
    itemCount: mockItems.length,
    pinboardCount: mockPinboards.length,
    imageCount: 0,
    sizeBytes: 4096,
  };
}

export async function importBackupFromJson(
  jsonContent: string,
  mode: 'merge' | 'replace'
): Promise<BackupImportResult> {
  if (isTauriRuntime()) {
    return invoke<BackupImportResult>('import_backup_from_json', { jsonContent, mode });
  }
  return {
    importedItems: 0,
    skippedItems: 0,
    importedPinboards: 0,
    restoredImages: 0,
  };
}

export async function pickBackupFile(): Promise<string | null> {
  if (isTauriRuntime()) {
    return invoke<string | null>('pick_backup_file');
  }
  return null;
}

export async function importBackupFromPath(
  filePath: string,
  mode: 'merge' | 'replace'
): Promise<BackupImportResult> {
  if (isTauriRuntime()) {
    return invoke<BackupImportResult>('import_backup_from_path', { filePath, mode });
  }
  return {
    importedItems: 0,
    skippedItems: 0,
    importedPinboards: 0,
    restoredImages: 0,
  };
}

export async function copyTextOnly(text: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('copy_text_only', { text });
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

export async function hideImageQuickAccess(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('hide_image_quick_access');
  }
}

export async function resizeImageQuickAccessStack(
  count: number,
  width?: number,
  height?: number
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('resize_image_quick_access_stack', {
      count,
      width: width ?? null,
      height: height ?? null,
    });
  }
}

export async function startNativeFileDrag(filePath: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('start_native_file_drag', { filePath });
  }
}

export async function startNativeFilesDrag(filePaths: string[]): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('start_native_files_drag', { filePaths });
  }
}

export async function subscribeImageQuickAccessShow(
  onShow: (payload: ImageQuickAccessPayload) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<ImageQuickAccessPayload>('image-quick-access-show', (e) => onShow(e.payload));
}

export async function subscribeImageQuickAccessShowBatch(
  onBatch: (payloads: ImageQuickAccessPayload[]) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<ImageQuickAccessPayload[]>('image-quick-access-show-batch', (e) =>
    onBatch(Array.isArray(e.payload) ? e.payload : [])
  );
}

export async function subscribeImageQuickAccessClear(
  onClear: () => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen('image-quick-access-clear', () => onClear());
}

export async function createManualItem(
  contentType: string,
  title: string | null,
  textContent: string,
  pinboardId: number | null = null
): Promise<ClipboardItem> {
  if (isTauriRuntime()) {
    return invoke<ClipboardItem>('create_manual_item', {
      contentType,
      title,
      textContent,
      pinboardId,
    });
  }
  const now = Date.now();
  const created: ClipboardItem = {
    id: now,
    contentType: (contentType as ClipboardItem['contentType']) || 'text',
    textContent,
    alias: title,
    sourceApp: 'LikePaste',
    sourceColor: '#3B82F6',
    charCount: textContent.length,
    contentHash: String(now),
    isFavorite: false,
    isSensitive: false,
    createdAt: now,
    updatedAt: now,
    pinboardIds: pinboardId ? [pinboardId] : [],
  };
  mockItems = [created, ...mockItems];
  return created;
}

export async function openPinCard(
  itemId: number,
  startCollapsed = false
): Promise<PinnedCard | null> {
  if (isTauriRuntime()) {
    return invoke<PinnedCard>('open_pin_card', { itemId, startCollapsed });
  }
  return null;
}

export async function openPinImageWindow(
  itemId: number,
  startCollapsed = false,
  floatingW?: number,
  floatingH?: number,
  anchorX?: number,
  anchorY?: number
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_pin_image_window', {
      itemId,
      startCollapsed,
      floatingW,
      floatingH,
      anchorX,
      anchorY,
    });
  }
}

export async function isCtrlPressed(): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>('is_ctrl_pressed');
  }
  return false;
}

export async function setCapsulePreviewMode(
  cardId: number,
  open: boolean,
  previewW = 300,
  previewH = 200
): Promise<'below' | 'above' | 'closed'> {
  if (isTauriRuntime()) {
    return invoke<'below' | 'above' | 'closed'>('set_capsule_preview_mode', {
      cardId,
      open,
      previewW,
      previewH,
    });
  }
  return 'closed';
}

export async function getPinnedCard(cardId: number): Promise<PinnedCard | null> {
  if (isTauriRuntime()) {
    return invoke<PinnedCard | null>('get_pinned_card', { cardId });
  }
  return null;
}

export async function updatePinnedCard(
  cardId: number,
  patch: PinnedCardPatch
): Promise<PinnedCard | null> {
  if (isTauriRuntime()) {
    return invoke<PinnedCard | null>('update_pinned_card', { cardId, patch });
  }
  return null;
}

export async function closePinnedCard(cardId: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('close_pinned_card', { cardId });
  }
}

export async function openNewCardWindow(pinboardId: number | null = null): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_new_card_window', { pinboardId });
  }
}

export async function dockPinnedCardStrip(
  cardId: number,
  edge: 'left' | 'right' | 'auto'
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('dock_pinned_card_strip', { cardId, edge });
  }
  return edge === 'left' ? 'left' : 'right';
}

export async function startCtrlPinDrag(itemId: number): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('start_ctrl_pin_drag', { itemId });
  }
}

export async function undockPinnedCard(
  cardId: number,
  toForm: 'capsule' | 'card'
): Promise<PinnedCard | null> {
  if (isTauriRuntime()) {
    return invoke<PinnedCard | null>('undock_pinned_card', { cardId, toForm });
  }
  return null;
}

export async function peekPinnedStrip(cardId: number, peeking: boolean): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('peek_pinned_strip', { cardId, peeking });
  }
}

export async function inspectFilePaths(paths: string[]): Promise<FileEntryInfo[]> {
  if (isTauriRuntime()) {
    return invoke<FileEntryInfo[]>('inspect_file_paths', { paths });
  }
  return paths.map((p) => {
    const name = p.split(/[/\\]/).pop() || p;
    const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() || '' : '';
    return {
      path: p,
      name,
      ext,
      exists: true,
      isDir: false,
      sizeBytes: 0,
      modifiedMs: null,
      textPreview: null,
    };
  });
}

export async function resizePinWindow(
  factor: number,
  ratio: number
): Promise<[number, number] | null> {
  if (isTauriRuntime()) {
    return invoke<[number, number]>('resize_pin_window', { factor, ratio });
  }
  return null;
}

export async function openQuickLookById(
  itemId: number,
  mode: 'preview' | 'edit' = 'preview'
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_quicklook_by_id', { itemId, mode });
  }
}

export async function resizeQuickLookForMode(mode: 'preview' | 'edit' | 'extract'): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('resize_quicklook_for_mode', { mode });
  }
}

export async function openImageStudio(itemId: number): Promise<void> {
  return openQuickLookById(itemId, 'edit');
}

export async function saveEditedImage(
  base64Png: string,
  mode: 'copy' | 'save_file' | 'overwrite',
  itemId?: number
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('save_edited_image', {
      base64Png,
      mode,
      itemId: itemId ?? null,
    });
  }
  return '';
}

export async function saveItemImageToDesktop(itemId: number): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('save_item_image_to_desktop', { itemId });
  }
  return '';
}

export async function showPinContextMenu(params: {
  cardId: number;
  isImage: boolean;
  isEditableMd: boolean;
  collapsed: boolean;
  stripEdge: string | null;
  alwaysOnTop: boolean;
  liveText: boolean;
  mdRender: boolean;
  opacity: number;
}): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('show_pin_context_menu', params);
  }
}

interface PopupMenuItemSpec {
  id: string;
  label: string;
  icon?: string | null;
  checked?: boolean | null;
  danger?: boolean | null;
  separatorBefore?: boolean | null;
}

export interface PopupMenuPayload {
  seq?: number;
  menuKind: 'pin' | 'tray' | string;
  targetId?: number | null;
  items: PopupMenuItemSpec[];
}

export async function getPendingPopupMenu(): Promise<PopupMenuPayload | null> {
  if (isTauriRuntime()) {
    return invoke<PopupMenuPayload | null>('get_pending_popup_menu');
  }
  return null;
}

export async function hidePopupMenu(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('hide_popup_menu');
  }
}

export async function executePopupMenuAction(
  menuKind: string,
  targetId: number | null,
  action: string
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('execute_popup_menu_action', { menuKind, targetId, action });
  }
}

export async function setWindowAlwaysOnTop(
  label: 'stack' | 'scratchpad',
  alwaysOnTop: boolean
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('set_window_always_on_top', { label, alwaysOnTop });
  }
}

export async function openOnboardingWindow(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('open_onboarding_window');
  }
}

export async function closeOnboardingWindow(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('close_onboarding_window');
  }
}

export async function syncSmartActionSurface(logicalW: number, logicalH: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('sync_smart_action_surface', { logicalW, logicalH });
  }
}

export async function listSystemFonts(): Promise<string[]> {
  if (isTauriRuntime()) {
    return invoke<string[]>('list_system_fonts');
  }
  return ['Microsoft YaHei UI', 'Segoe UI', 'Consolas', 'JetBrains Mono', 'Cascadia Code'];
}
