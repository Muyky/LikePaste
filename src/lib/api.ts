import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { AppSettings, ClipboardItem, Pinboard, RunningAppInfo, StackState } from '../types';
import {
  INITIAL_MOCK_ITEMS,
  INITIAL_MOCK_PINBOARDS,
  INITIAL_MOCK_SETTINGS,
} from './mockData';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function resolveImageSrc(rawPath: string): string {
  if (!rawPath) return '';
  if (rawPath.startsWith('data:') || rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return rawPath;
  }
  if (isTauriRuntime()) {
    const parts = rawPath.split(/[/\\]/);
    const fileName = parts[parts.length - 1] || rawPath;
    return convertFileSrc(fileName, 'likepaste-img');
  }
  return rawPath;
}

// In-memory store used only when previewing in a standard browser
let mockItems = [...INITIAL_MOCK_ITEMS];
let mockPinboards = [...INITIAL_MOCK_PINBOARDS];
let mockPinboardOrders: Record<number, number[]> = {
  1: [101, 107],
  2: [104],
  3: [102, 106, 109],
};
let mockSettings: AppSettings = { ...INITIAL_MOCK_SETTINGS };
let nextPinboardId = 10;

export async function listItems(params: {
  query?: string;
  pinboardId?: number | null;
  contentType?: string;
  limit?: number;
  offset?: number;
}): Promise<ClipboardItem[]> {
  const limit = params.limit ?? 40;
  const offset = params.offset ?? 0;

  if (isTauriRuntime()) {
    return invoke<ClipboardItem[]>('list_items', {
      query: params.query || null,
      pinboardId: params.pinboardId ?? null,
      contentType: params.contentType && params.contentType !== 'all' ? params.contentType : null,
      limit,
      offset,
    });
  }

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
    res = res.filter((it) => it.contentType === params.contentType);
  }
  if (params.query && params.query.trim()) {
    const q = params.query.trim().toLowerCase();
    res = res.filter(
      (it) =>
        it.textContent.toLowerCase().includes(q) ||
        it.sourceApp.toLowerCase().includes(q) ||
        (it.previewTitle?.toLowerCase().includes(q) ?? false)
    );
  }
  return res.slice(offset, offset + limit);
}

export async function deleteItem(id: number): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('delete_item', { id });
  }
  mockItems = mockItems.filter((it) => it.id !== id);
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

export async function exportBackupJson(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('export_backup_json');
  }
  return JSON.stringify(
    {
      version: '1.2.0',
      exportedAt: Date.now(),
      settings: mockSettings,
      pinboards: mockPinboards,
      pinnedItems: mockItems.filter((i) => i.pinboardIds.length > 0),
    },
    null,
    2
  );
}

export async function importBackupJson(jsonStr: string): Promise<[number, number]> {
  if (isTauriRuntime()) {
    return invoke<[number, number]>('import_backup_json', { jsonStr });
  }
  return [0, 0];
}

export async function testCopyToast(position: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('test_copy_toast', { position });
  }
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
  return { ...mockSettings };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('save_settings', { settings });
  }
  mockSettings = { ...settings };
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

export async function pasteItem(
  item: ClipboardItem,
  plainText: boolean,
  autoPaste = true
): Promise<void> {
  if (isTauriRuntime()) {
    if (item.contentType === 'image') {
      return invoke('paste_image_item', { imagePath: item.textContent, autoPaste });
    }
    return invoke('paste_item', { text: item.textContent, plainText, autoPaste });
  }
  if (navigator.clipboard?.writeText && item.contentType !== 'image') {
    await navigator.clipboard.writeText(item.textContent);
  }
}

export async function hideShelf(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke('hide_shelf');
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

export async function subscribeTriggerPasteNext(onTrigger: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen('trigger-paste-next', () => onTrigger());
}

// --- Paste Stack (Independent Window & Rust-backed State) ---
let mockStackState: StackState = { items: [], autoCollect: false };

export async function openStackWindow(): Promise<void> {
  if (isTauriRuntime()) return invoke('open_stack_window');
}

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

export async function subscribeClipboardCleared(onClear: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen('clipboard-cleared', () => onClear());
}

export async function subscribeClipboardUpdates(
  onUpdate: (item: ClipboardItem) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<ClipboardItem>('clipboard-updated', (event) => {
    onUpdate(event.payload);
  });
}

export async function subscribeShelfVisibility(handlers: {
  onHidden: () => void;
  onShown: () => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const [unHidden, unShown] = await Promise.all([
    listen('shelf-hidden', () => handlers.onHidden()),
    listen('shelf-shown', () => handlers.onShown()),
  ]);
  return () => {
    unHidden();
    unShown();
  };
}
