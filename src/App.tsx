import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import pkg from '../package.json';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ArrowUpToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  FilePlus2,
  FileText,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  NotebookPen,
  Palette,
  Pause,
  Pencil,
  Pin,
  Play,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  appendBatchToScratchpad,
  appendToScratchpad,
  applyLayoutMode,
  assignItemToPinboard,
  assignItemsToPinboardBatch,
  checkGitHubReleaseUpdate,
  clearUnpinned,
  compareSemver,
  createPinboard,
  type UpdateCheckResult,
  deleteItem,
  deleteItemsBatch,
  deletePinboard,
  findSimilarImages,
  getScratchpadState,
  getSettings,
  getStackState,
  hideShelf,
  isTauriRuntime,
  listItems,
  listPinboards,
  openExternalUrl,
  openImageStudio,
  openNewCardWindow,
  openPinCard,
  openQuickLook,
  openSettings,
  pasteItem,
  pasteMathmlForWord,
  pasteTableAsMarkdown,
  reorderHistoryItems,
  reorderPinboardItems,
  reorderPinboards,
  resizeShelfHeight,
  resizeSideWidth,
  resizePopoverSize,
  revealInExplorer,
  revealMainShelf,
  runItemOcr,
  saveSettings,
  setDraggingItem,
  setItemSensitive,
  setKeepOpen,
  stackClear,
  stackPasteAt,
  stackPasteMerged,
  stackPasteNext,
  stackPushItem,
  stackPushItemsBatch,
  stackRemoveAt,
  stackReorder,
  stackReverse,
  stackSetAutoCollect,
  stackToggleItem,
  startCtrlPinDrag,
  subscribeItemCreated,
  subscribeItemDeleted,
  subscribeItemUpdated,
  subscribeQuickLookClosed,
  subscribeQuickLookNavigate,
  subscribeScratchpadUpdated,
  subscribeSettingsUpdated,
  subscribeShelfRefresh,
  subscribeShelfVisibility,
  subscribeStackUpdated,
  toggleItemFavorite,
  toggleItemPinboard,
  toggleScratchpadWindow,
  toggleStackWindow,
  undoLastDelete,
  updateItemContent,
  updatePinboard,
  updateQuickLookItem,
} from './lib/api';
import {
  applyItemCreated,
  applyItemDeleted,
  applyItemUpdated,
  type ListFilterContext,
} from './lib/itemListReducer';
import {
  getLayoutAnimationClass,
  getLayoutOption,
  getNextLayoutMode,
  isHorizontalShelf,
} from './lib/layouts';
import { playCopySound, playPasteSound } from './lib/sound';
import { ClipboardCard } from './components/ClipboardCard';
import { DEFAULT_APP_SETTINGS } from './lib/defaultSettings';
import { resolveFeatureFlags } from './lib/featureFlags';
import {
  clampCardWidth,
  clampDrawerCardHeight,
  clampListRowHeight,
  clampSpotlightListWidth,
  computeWheelSizingUpdate,
  normalizeSizingSettings,
} from './lib/cardSizing';
import { translate } from './lib/i18n';
import { setGlobalLanguage } from './lib/i18nDomBridge';
import { ContextMenu, type TextTransformKind } from './components/ContextMenu';
import { PanelContextMenu } from './components/PanelContextMenu';
import {
  applyTextTransform,
  decodeEscapeSequences,
  MERGE_SEPARATOR_PRESETS,
} from './lib/textTransforms';
import { LayoutSwitcherMenu } from './components/LayoutSwitcherMenu';
import { latexToWordMathML } from './lib/markdownMath';
import { PasteStackPopover } from './components/PasteStackPopover';
const LazyQrCodeModal = React.lazy(() =>
  import('./components/QrCodeModal').then((m) => ({ default: m.QrCodeModal }))
);
import { QuickLookModal } from './components/QuickLookModal';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutCheatsheetModal } from './components/ShortcutCheatsheetModal';
import { matchesShortcut } from './components/ShortcutInput';
import { SpotlightPreviewPane } from './components/SpotlightPreviewPane';
import type {
  AppSettings,
  ClipboardItem,
  ContentType,
  LayoutMode,
  Pinboard,
  ThemeMode,
} from './types';

const BOARD_COLORS = [
  '#3B82F6',
  '#10B981',
  '#EC4899',
  '#F59E0B',
  '#8B5CF6',
  '#EF4444',
  '#06B6D4',
  '#64748B',
];

const TYPE_FILTERS: {
  id: 'all' | 'favorite' | ContentType;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: '全部类型', Icon: LayoutGrid },
  { id: 'favorite', label: '星标置顶', Icon: Star },
  { id: 'text', label: '纯文本', Icon: FileText },
  { id: 'code', label: '代码', Icon: Code2 },
  { id: 'link', label: '链接', Icon: Link2 },
  { id: 'image', label: '图片', Icon: ImageIcon },
  { id: 'color', label: '颜色', Icon: Palette },
  { id: 'files', label: '文件', Icon: FolderOpen },
];

const IMAGE_COLOR_BUCKETS = [
  { id: 'all', label: '全部颜色', swatch: '' },
  { id: 'red', label: '红色系', swatch: '#EF4444' },
  { id: 'orange', label: '橙色系', swatch: '#F97316' },
  { id: 'yellow', label: '黄色系', swatch: '#EAB308' },
  { id: 'green', label: '绿色系', swatch: '#22C55E' },
  { id: 'cyan', label: '青色系', swatch: '#06B6D4' },
  { id: 'blue', label: '蓝色系', swatch: '#3B82F6' },
  { id: 'purple', label: '紫色系', swatch: '#A855F7' },
  { id: 'mono', label: '黑白灰', swatch: '#64748B' },
] as const;

const IMAGE_ASPECT_FILTERS = [
  { id: 'all', label: '全部比例' },
  { id: 'landscape', label: '横图' },
  { id: 'portrait', label: '竖图' },
  { id: 'square', label: '方图' },
  { id: 'tall', label: '长截图' },
] as const;

// Horizontal & Vertical Virtualization constants
const CARD_GAP = 14;
const DRAWER_ROW_GAP = 10;
const LIST_ROW_GAP = 6;
const OVERSCAN_COUNT = 3;
const PAGE_SIZE = 40;
const DRAG_MIME = 'application/x-likepaste-item-id';
const DRAG_BOARD_MIME = 'application/x-likepaste-board-id';

export function App() {
  const [items, setItems] = useState<ClipboardItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const [pinboards, setPinboards] = useState<Pinboard[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => ({ ...DEFAULT_APP_SETTINGS }));
  const features = useMemo(() => resolveFeatureFlags(settings), [settings]);
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const settingsLoadedRef = useRef(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [cheatsheetOpen, setCheatsheetOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const refreshSeqRef = useRef(0);
  useEffect(() => {
    if (!query) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQuery(query), 180);
    return () => window.clearTimeout(timer);
  }, [query]);
  const [activePinboardId, setActivePinboardId] = useState<number | null>(null);
  const [activeType, setActiveType] = useState<'all' | 'favorite' | ContentType>('all');
  const [typeBarCollapsed, setTypeBarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('likepaste_typebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [imageColor, setImageColor] = useState<string>('all');
  const [imageAspect, setImageAspect] = useState<string>('all');
  const [similarSourceItem, setSimilarSourceItem] = useState<ClipboardItem | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const itemsRef = useRef<ClipboardItem[]>([]);
  const selectedIndexRef = useRef(0);
  const quickLookItemIdRef = useRef<number | null>(null);
  itemsRef.current = items;
  selectedIndexRef.current = selectedIndex;
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchPinMenuOpen, setBatchPinMenuOpen] = useState(false);
  const [mergeMenuOpen, setMergeMenuOpen] = useState(false);
  const [mergeSeparator, setMergeSeparator] = useState<string>('\n');
  const [mergeCustomInput, setMergeCustomInput] = useState<string>('');
  const [qrText, setQrText] = useState<string | null>(null);
  const [scratchpadAutoCollect, setScratchpadAutoCollect] = useState(false);
  const [quickLookItem, setQuickLookItem] = useState<ClipboardItem | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: ClipboardItem } | null>(null);
  const [panelContextMenu, setPanelContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [cardViewOverrides, setCardViewOverrides] = useState<Record<number, 'markdown' | 'source'>>({});

  // Horizontal & vertical virtualization viewport state
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1200);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(480);

  // Panel visibility & directional animation trigger
  const [panelVisible, setPanelVisible] = useState(() => !isTauriRuntime());
  const [animNonce, setAnimNonce] = useState(0);

  // Drag & Drop & Delete Guard state
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<{
    ids: number[];
    reason: 'batch' | 'streak';
  } | null>(null);
  const pendingDeleteTimerRef = useRef<number | null>(null);
  const deleteStreakRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const [draggingItemId, setDraggingItemId] = useState<number | null>(null);
  const draggingItemIdRef = useRef<number | null>(null);
  const [draggingBoardId, setDraggingBoardId] = useState<number | null>(null);
  const [dragOverBoardId, setDragOverBoardId] = useState<number | null>(null);
  const [dragOverStack, setDragOverStack] = useState(false);
  const [dropTarget, setDropTarget] = useState<{ itemId: number; position: 'before' | 'after' } | null>(null);

  // Pinboard create / edit / context menu state
  const [addingBoard, setAddingBoard] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardColor, setNewBoardColor] = useState(BOARD_COLORS[0]);
  const [boardContextMenu, setBoardContextMenu] = useState<{
    x: number;
    y: number;
    board: Pinboard;
  } | null>(null);
  const [editingBoard, setEditingBoard] = useState<{
    id: number;
    name: string;
    color: string;
  } | null>(null);
  const [editingItem, setEditingItem] = useState<{
    id: number;
    alias: string;
    textContent: string;
    isImage: boolean;
  } | null>(null);

  // Paste Stack (FIFO queue storing full ClipboardItems so cross-tab/search pasting always works)
  const [stackItems, setStackItems] = useState<ClipboardItem[]>([]);
  const [stackOpen, setStackOpen] = useState(false);
  const [stackAutoCollect, setStackAutoCollect] = useState(false);
  const stackAutoCollectRef = useRef(false);
  useEffect(() => {
    stackAutoCollectRef.current = stackAutoCollect;
  }, [stackAutoCollect]);
  const stackIds = useMemo(() => stackItems.map((it) => it.id), [stackItems]);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const vShelfRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inTauri = useMemo(() => isTauriRuntime(), []);
  const layoutMode: LayoutMode = settings.layoutMode || 'bottom';
  const isHorizontal = isHorizontalShelf(layoutMode);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Measure shelf viewport width (horizontal) & height (vertical modes)
  useEffect(() => {
    const el = shelfRef.current;
    if (!el) return;
    setViewportWidth(el.clientWidth || 1200);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutMode]);

  useEffect(() => {
    const el = vShelfRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 480);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutMode]);

  // Replay smooth directional GPU entrance animation without remounting virtualized list
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el || !panelVisible) return;
    const cls = getLayoutAnimationClass(layoutMode);
    el.classList.remove(
      'animate-layout-bottom',
      'animate-layout-top',
      'animate-layout-side-right',
      'animate-layout-side-left',
      'animate-layout-center-spotlight',
      'animate-layout-cursor-popover'
    );
    void el.offsetWidth;
    el.classList.add(cls);
  }, [animNonce, layoutMode, panelVisible]);

  // Apply Dark / Light / System theme
  useEffect(() => {
    const applyTheme = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
    };
    applyTheme(settings.theme);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (settings.theme === 'system') applyTheme('system');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.dataset.cardSurface = settings.cardSurfaceStyle || 'solid';
  }, [settings.cardSurfaceStyle]);

  const refreshData = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    try {
      if (similarSourceItem) {
        const [similarItems, fetchedBoards] = await Promise.all([
          findSimilarImages(similarSourceItem.id, 18, 40),
          listPinboards(),
        ]);
        if (seq !== refreshSeqRef.current) return;
        setItems(similarItems);
        setHasMore(false);
        setPinboards(fetchedBoards);
        setSelectedIndex((prev) =>
          similarItems.length === 0 ? 0 : Math.min(prev, similarItems.length - 1)
        );
        return;
      }

      const [fetchedItems, fetchedBoards] = await Promise.all([
        listItems({
          query: debouncedQuery,
          pinboardId: activePinboardId,
          contentType: activeType,
          imageColor: activeType === 'image' ? imageColor : undefined,
          imageAspect: activeType === 'image' ? imageAspect : undefined,
          limit: PAGE_SIZE,
          offset: 0,
        }),
        listPinboards(),
      ]);
      if (seq !== refreshSeqRef.current) return;
      setItems(fetchedItems);
      setHasMore(fetchedItems.length >= PAGE_SIZE);
      setPinboards(fetchedBoards);
      setSelectedIndex((prev) =>
        fetchedItems.length === 0 ? 0 : Math.min(prev, fetchedItems.length - 1)
      );
    } catch (err) {
      console.error('refreshData failed:', err);
    } finally {
      if (seq === refreshSeqRef.current) {
        setInitialLoading(false);
      }
    }
  }, [debouncedQuery, activePinboardId, activeType, imageColor, imageAspect, similarSourceItem]);

  const refreshDataRef = useRef(refreshData);
  refreshDataRef.current = refreshData;

  const filterCtxRef = useRef<ListFilterContext>({
    query: debouncedQuery,
    activeType,
    activePinboardId,
    isSimilarMode: Boolean(similarSourceItem),
    hasExtraImageFilter: Boolean(imageColor || imageAspect),
    pageSize: PAGE_SIZE,
  });
  filterCtxRef.current = {
    query: debouncedQuery,
    activeType,
    activePinboardId,
    isSimilarMode: Boolean(similarSourceItem),
    hasExtraImageFilter: Boolean(imageColor || imageAspect),
    pageSize: PAGE_SIZE,
  };

  useEffect(() => {
    setSimilarSourceItem(null);
  }, [activePinboardId, activeType]);

  const debouncedRefreshTimerRef = useRef<number | null>(null);
  const scheduleDebouncedRefresh = useCallback(() => {
    if (debouncedRefreshTimerRef.current !== null) {
      window.clearTimeout(debouncedRefreshTimerRef.current);
    }
    debouncedRefreshTimerRef.current = window.setTimeout(() => {
      debouncedRefreshTimerRef.current = null;
      void refreshDataRef.current();
    }, 150);
  }, []);

  useEffect(() => {
    return () => {
      if (debouncedRefreshTimerRef.current !== null) {
        window.clearTimeout(debouncedRefreshTimerRef.current);
        debouncedRefreshTimerRef.current = null;
      }
    };
  }, []);

  const patchItemLocally = useCallback(
    (updated: ClipboardItem, changed: string[]) => {
      const preview = applyItemUpdated(itemsRef.current, updated, changed, filterCtxRef.current);
      if (preview.needsRefresh) {
        scheduleDebouncedRefresh();
      }
      setItems((prev) => {
        const res = applyItemUpdated(prev, updated, changed, filterCtxRef.current);
        return res.changedInPlace ? res.items : prev;
      });
      setQuickLookItem((prev) => (prev && prev.id === updated.id ? updated : prev));
    },
    [scheduleDebouncedRefresh]
  );

  const handleSpotlightInlineSave = useCallback(
    async (itemId: number, newText: string) => {
      const target = itemsRef.current.find((it) => it.id === itemId);
      if (!target) {
        throw new Error('Item no longer exists');
      }
      const updated = await updateItemContent(itemId, target.alias ?? null, newText);
      patchItemLocally(updated, ['content']);
    },
    [patchItemLocally]
  );

  const loadMoreItems = useCallback(async () => {
    if (loadingMore || !hasMore || similarSourceItem) return;
    const seq = refreshSeqRef.current;
    setLoadingMore(true);
    try {
      const lastItem = items[items.length - 1];
      const cursor =
        activePinboardId === null && lastItem
          ? {
              isFavorite: Boolean(lastItem.isFavorite),
              sortOrder: lastItem.sortOrder ?? 0,
              updatedAt: lastItem.updatedAt,
              id: lastItem.id,
            }
          : undefined;
      const nextBatch = await listItems({
        query: debouncedQuery,
        pinboardId: activePinboardId,
        contentType: activeType,
        imageColor: activeType === 'image' ? imageColor : undefined,
        imageAspect: activeType === 'image' ? imageAspect : undefined,
        limit: PAGE_SIZE,
        offset: items.length,
        cursor,
      });
      if (seq !== refreshSeqRef.current) return;
      if (nextBatch.length < PAGE_SIZE) {
        setHasMore(false);
      }
      if (nextBatch.length > 0) {
        setItems((prev) => {
          const existing = new Set(prev.map((i) => i.id));
          const unique = nextBatch.filter((i) => !existing.has(i.id));
          return [...prev, ...unique];
        });
      }
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, similarSourceItem, debouncedQuery, activePinboardId, activeType, imageColor, imageAspect, items]);

  useEffect(() => {
    let active = true;
    const loadInitialSettings = async (attempt = 0) => {
      try {
        const s = normalizeSizingSettings(await getSettings());
        if (active) {
          settingsLoadedRef.current = true;
          setSettingsLoaded(true);
          settingsRef.current = s;
          setGlobalLanguage(s.language);
          setSettings(s);
        }
      } catch {
        if (active && attempt < 3) {
          window.setTimeout(() => void loadInitialSettings(attempt + 1), 250);
        }
      }
    };
    void loadInitialSettings();
    void getStackState().then((st) => {
      if (!active) return;
      setStackItems(st.items);
      setStackAutoCollect(st.autoCollect);
    });
    void getScratchpadState().then((st) => {
      if (active) setScratchpadAutoCollect(st.autoCollect);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    if (settings.updateNotifyEnabled === false) {
      setAvailableUpdate(null);
      return;
    }
    const DAY_MS = 86_400_000;
    let skippedVersion = '';
    let lastCheckAt = 0;
    let cachedRaw: string | null = null;
    try {
      skippedVersion = localStorage.getItem('likepaste.skippedUpdateVersion') || '';
      lastCheckAt = Number(localStorage.getItem('likepaste.lastUpdateCheckAt') || '0') || 0;
      cachedRaw = localStorage.getItem('likepaste.cachedUpdateInfo');
    } catch {
      return;
    }

    if (Date.now() - lastCheckAt < DAY_MS) {
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw) as UpdateCheckResult;
          if (
            cached.status === 'update-available' &&
            cached.latestVersion &&
            cached.latestVersion !== skippedVersion &&
            compareSemver(cached.latestVersion, pkg.version) > 0
          ) {
            setAvailableUpdate(cached);
          }
        } catch {
          // ignore malformed cache
        }
      }
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkGitHubReleaseUpdate(pkg.version).then((res) => {
        if (cancelled) return;
        try {
          localStorage.setItem('likepaste.lastUpdateCheckAt', String(Date.now()));
          if (res.status === 'update-available' && res.latestVersion) {
            localStorage.setItem('likepaste.cachedUpdateInfo', JSON.stringify(res));
          } else {
            localStorage.removeItem('likepaste.cachedUpdateInfo');
          }
        } catch {
          // ignore storage errors
        }
        if (
          res.status === 'update-available' &&
          res.latestVersion &&
          res.latestVersion !== skippedVersion
        ) {
          setAvailableUpdate(res);
        }
      });
    }, 4500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settingsLoaded, settings.updateNotifyEnabled]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Subscribe to real-time clipboard updates, settings sync, stack sync, and clipboard clear from Rust backend
  useEffect(() => {
    let cancelled = false;
    let unCreated: (() => void) | undefined;
    let unUpdated: (() => void) | undefined;
    let unDeleted: (() => void) | undefined;
    let unSettings: (() => void) | undefined;
    let unRefresh: (() => void) | undefined;
    let unStack: (() => void) | undefined;
    let unScratch: (() => void) | undefined;

    void subscribeItemCreated((newItem) => {
      if (settingsRef.current.soundEnabled && !settingsRef.current.copyToastEnabled) {
        playCopySound();
      }
      if (!inTauri && stackAutoCollectRef.current) {
        setStackItems((prev) => {
          if (prev.some((it) => it.id === newItem.id)) return prev;
          return [...prev, newItem];
        });
      }
      const ctx = filterCtxRef.current;
      setItems((prev) => {
        const res = applyItemCreated(prev, newItem, ctx);
        if (!res.inserted && (ctx.query.trim().length > 0 || ctx.isSimilarMode)) {
          scheduleDebouncedRefresh();
        }
        return res.inserted ? res.items : prev;
      });
      if (newItem.pinboardIds.length > 0) {
        void listPinboards().then(setPinboards).catch(() => {});
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unCreated = fn;
    });

    void subscribeItemUpdated(({ item: updated, changed }) => {
      patchItemLocally(updated, changed);
      if (changed.includes('pinboard')) {
        void listPinboards().then(setPinboards).catch(() => {});
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unUpdated = fn;
    });

    void subscribeItemDeleted((deletedIds) => {
      const idSet = new Set(deletedIds);
      const hadPinboardItem = itemsRef.current.some(
        (it) => idSet.has(it.id) && it.pinboardIds.length > 0
      );
      const delPreview = applyItemDeleted(
        itemsRef.current,
        deletedIds,
        selectedIndexRef.current
      );
      setItems((prev) => {
        const res = applyItemDeleted(prev, deletedIds, selectedIndexRef.current);
        return res.removedCount > 0 ? res.items : prev;
      });
      if (delPreview.removedCount > 0) {
        selectedIndexRef.current = delPreview.selectedIndex;
        setSelectedIndex(delPreview.selectedIndex);
      }
      setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
      if (quickLookItemIdRef.current !== null && idSet.has(quickLookItemIdRef.current)) {
        quickLookItemIdRef.current = null;
        setQuickLookItem(null);
      }
      if (hadPinboardItem || filterCtxRef.current.activePinboardId !== null) {
        void listPinboards().then(setPinboards).catch(() => {});
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unDeleted = fn;
    });

    void subscribeSettingsUpdated((rawNext) => {
      const next = normalizeSizingSettings(rawNext);
      settingsLoadedRef.current = true;
      setSettingsLoaded(true);
      settingsRef.current = next;
      setGlobalLanguage(next.language);
      setSettings(next);
    }).then((fn) => {
      if (cancelled) fn();
      else unSettings = fn;
    });

    void subscribeShelfRefresh(() => {
      void refreshDataRef.current();
    }).then((fn) => {
      if (cancelled) fn();
      else unRefresh = fn;
    });

    void subscribeStackUpdated((st) => {
      setStackItems(st.items);
      setStackAutoCollect(st.autoCollect);
    }).then((fn) => {
      if (cancelled) fn();
      else unStack = fn;
    });

    void subscribeScratchpadUpdated((st) => {
      setScratchpadAutoCollect(st.autoCollect);
    }).then((fn) => {
      if (cancelled) fn();
      else unScratch = fn;
    });

    return () => {
      cancelled = true;
      unCreated?.();
      unUpdated?.();
      unDeleted?.();
      unSettings?.();
      unRefresh?.();
      unStack?.();
      unScratch?.();
    };
  }, [inTauri, patchItemLocally, scheduleDebouncedRefresh]);

  // Memory optimization: release heavy modal state and trim loaded items when shelf hides
  useEffect(() => {
    const cleanupOnHide = () => {
      if (layoutCommitTimerRef.current !== null) {
        window.clearTimeout(layoutCommitTimerRef.current);
        layoutCommitTimerRef.current = null;
      }
      if (pendingLayoutRef.current !== null) {
        const pendingMode = pendingLayoutRef.current;
        pendingLayoutRef.current = null;
        if (pendingMode !== settingsRef.current.layoutMode) {
          const next = { ...settingsRef.current, layoutMode: pendingMode };
          settingsRef.current = next;
          setSettings(next);
          if (settingsLoadedRef.current) {
            void applyLayoutMode(pendingMode).catch(() => {});
          }
        }
      }
      setPanelVisible(false);
      setQuickLookItem(null);
      setContextMenu(null);
      setPanelContextMenu(null);
      setBoardContextMenu(null);
      setEditingBoard(null);
      setEditingItem(null);
      setSettingsOpen(false);
      setCheatsheetOpen(false);
      setAddingBoard(false);
      setStackOpen(false);
      setQrText(null);
      setSelectedIds([]);
      setBatchPinMenuOpen(false);
      setMergeMenuOpen(false);
      setItems((prev) => (prev.length > PAGE_SIZE ? prev.slice(0, PAGE_SIZE) : prev));
      setHasMore(true);
    };

    const onVisibilityChange = () => {
      if (document.hidden) cleanupOnHide();
    };
    const onWindowFocus = () => {
      if (!inTauri) {
        setPanelVisible(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);

    let cancelled = false;
    let unlisten: (() => void) | undefined;
    let deferredRefreshTimer: number | null = null;
    let showRaf1: number | null = null;
    let showRaf2: number | null = null;
    const cancelShowRafs = () => {
      if (showRaf1 !== null) {
        window.cancelAnimationFrame(showRaf1);
        showRaf1 = null;
      }
      if (showRaf2 !== null) {
        window.cancelAnimationFrame(showRaf2);
        showRaf2 = null;
      }
    };
    void subscribeShelfVisibility({
      onHidden: () => {
        cancelShowRafs();
        if (deferredRefreshTimer) {
          window.clearTimeout(deferredRefreshTimer);
          deferredRefreshTimer = null;
        }
        cleanupOnHide();
      },
      onShown: (incomingSettings) => {
        cancelShowRafs();
        if (incomingSettings) {
          settingsLoadedRef.current = true;
          setSettingsLoaded(true);
          settingsRef.current = incomingSettings;
          setGlobalLanguage(incomingSettings.language);
          setSettings(incomingSettings);
        } else {
          void getSettings()
            .then((rawS) => {
              const s = normalizeSizingSettings(rawS);
              settingsLoadedRef.current = true;
              setSettingsLoaded(true);
              settingsRef.current = s;
              setGlobalLanguage(s.language);
              setSettings(s);
            })
            .catch(() => {});
        }
        // Render fresh layout immediately while window is DWM-cloaked (invisible),
        // then uncloak after 2 frames once WebView2 finishes cross-DPI rasterization (zero flash!)
        setPanelVisible(true);
        showRaf1 = window.requestAnimationFrame(() => {
          showRaf1 = null;
          showRaf2 = window.requestAnimationFrame(() => {
            showRaf2 = null;
            setAnimNonce((n) => n + 1);
            void revealMainShelf();
          });
        });
        // Defer DB refresh until after the entrance animation finishes so frames stay 60/120fps
        if (deferredRefreshTimer) window.clearTimeout(deferredRefreshTimer);
        deferredRefreshTimer = window.setTimeout(() => {
          deferredRefreshTimer = null;
          void refreshDataRef.current();
        }, 230);
      },
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      cancelShowRafs();
      if (deferredRefreshTimer) window.clearTimeout(deferredRefreshTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
      unlisten?.();
    };
  }, [inTauri]);

  const cardWidth = clampCardWidth(settings.cardWidth);
  const cardStride = cardWidth + CARD_GAP;
  const isDrawerLayout = layoutMode === 'side-right' || layoutMode === 'side-left';
  const rowHeight = isDrawerLayout
    ? clampDrawerCardHeight(settings.drawerCardHeight)
    : clampListRowHeight(settings.listRowHeight);
  const rowGap = isDrawerLayout ? DRAWER_ROW_GAP : LIST_ROW_GAP;
  const rowStride = rowHeight + rowGap;

  // Edge mouse drag to resize shelf height (bottom/top) or drawer width (side-left/side-right)
  const handleStartShelfHeightResize = useCallback(
    (direction: 'up' | 'down', e: React.MouseEvent) => {
      e.preventDefault();
      if (settings.cardWidthLocked) {
        showToast('界面尺寸已锁定，可在「设置 → 形态与尺寸」解锁');
        return;
      }
      const startScreenY = e.screenY;
      const startHeight = settings.shelfHeight || 340;
      let latestHeight = startHeight;
      let rafId = 0;

      const onMouseMove = (ev: MouseEvent) => {
        const delta = direction === 'up' ? startScreenY - ev.screenY : ev.screenY - startScreenY;
        latestHeight = Math.max(240, Math.min(540, Math.round(startHeight + delta)));
        if (!rafId) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            setSettings((prev) => ({ ...prev, shelfHeight: latestHeight }));
            void resizeShelfHeight(latestHeight, false);
          });
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (rafId) window.cancelAnimationFrame(rafId);
        void resizeShelfHeight(latestHeight, true);
        showToast(`面板高度已调整为 ${latestHeight} px`);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [settings.shelfHeight, settings.cardWidthLocked, showToast]
  );

  const handleStartSideWidthResize = useCallback(
    (direction: 'left' | 'right', e: React.MouseEvent) => {
      e.preventDefault();
      if (settings.cardWidthLocked) {
        showToast('界面尺寸已锁定，可在「设置 → 形态与尺寸」解锁');
        return;
      }
      const startScreenX = e.screenX;
      const startWidth = settings.sideDrawerWidth || 396;
      let latestWidth = startWidth;
      let rafId = 0;

      const onMouseMove = (ev: MouseEvent) => {
        const delta = direction === 'left' ? startScreenX - ev.screenX : ev.screenX - startScreenX;
        latestWidth = Math.max(320, Math.min(520, Math.round(startWidth + delta)));
        if (!rafId) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            setSettings((prev) => ({ ...prev, sideDrawerWidth: latestWidth }));
            void resizeSideWidth(latestWidth, false);
          });
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (rafId) window.cancelAnimationFrame(rafId);
        void resizeSideWidth(latestWidth, true);
        showToast(`侧边抽屉宽度已调整为 ${latestWidth} px`);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [settings.sideDrawerWidth, settings.cardWidthLocked, showToast]
  );

  const handleStartPopoverResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (settings.cardWidthLocked) {
        showToast('界面尺寸已锁定，可在「设置 → 形态与尺寸」解锁');
        return;
      }
      const startScreenX = e.screenX;
      const startScreenY = e.screenY;
      const startW = settings.popoverWidth || 340;
      const startH = settings.popoverHeight || 420;
      let latestW = startW;
      let latestH = startH;
      let rafId = 0;

      const onMouseMove = (ev: MouseEvent) => {
        latestW = Math.max(280, Math.min(620, Math.round(startW + (ev.screenX - startScreenX))));
        latestH = Math.max(300, Math.min(780, Math.round(startH + (ev.screenY - startScreenY))));
        if (!rafId) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            setSettings((prev) => ({ ...prev, popoverWidth: latestW, popoverHeight: latestH }));
            void resizePopoverSize(latestW, latestH, false);
          });
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (rafId) window.cancelAnimationFrame(rafId);
        void resizePopoverSize(latestW, latestH, true);
        showToast(`就近浮窗尺寸已调整为 ${latestW} × ${latestH}`);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [settings.popoverWidth, settings.popoverHeight, settings.cardWidthLocked, showToast]
  );

  // Compute virtualized horizontal window (bottom / top)
  const { startIdx, endIdx, totalWidth } = useMemo(() => {
    const count = items.length;
    if (count === 0) return { startIdx: 0, endIdx: -1, totalWidth: 0 };
    const rawStart = Math.floor(scrollLeft / cardStride) - OVERSCAN_COUNT;
    const visibleCount = Math.ceil(viewportWidth / cardStride) + OVERSCAN_COUNT * 2;
    const s = Math.max(0, rawStart);
    const e = Math.min(count - 1, s + visibleCount);
    return {
      startIdx: s,
      endIdx: e,
      totalWidth: count * cardStride - CARD_GAP,
    };
  }, [items.length, scrollLeft, viewportWidth, cardStride]);

  // Compute virtualized vertical window (side-right / side-left / center-spotlight / cursor-popover)
  const { vStartIdx, vEndIdx, vTotalHeight } = useMemo(() => {
    const count = items.length;
    if (count === 0) return { vStartIdx: 0, vEndIdx: -1, vTotalHeight: 0 };
    const rawStart = Math.floor(scrollTop / rowStride) - OVERSCAN_COUNT;
    const visibleCount = Math.ceil(viewportHeight / rowStride) + OVERSCAN_COUNT * 2;
    const s = Math.max(0, rawStart);
    const e = Math.min(count - 1, s + visibleCount);
    return {
      vStartIdx: s,
      vEndIdx: e,
      vTotalHeight: count * rowStride - rowGap,
    };
  }, [items.length, scrollTop, viewportHeight, rowStride, rowGap]);

  // Auto-load next page when user scrolls close to the end
  useEffect(() => {
    const activeEnd = isHorizontal ? endIdx : vEndIdx;
    if (hasMore && !loadingMore && items.length > 0 && activeEnd >= items.length - 5) {
      void loadMoreItems();
    }
  }, [isHorizontal, endIdx, vEndIdx, items.length, hasMore, loadingMore, loadMoreItems]);

  // Keep selected card scrolled smoothly into view (horizontal & vertical)
  useEffect(() => {
    if (items.length === 0) return;
    if (isHorizontal) {
      const el = shelfRef.current;
      if (!el) return;
      const cardLeft = selectedIndex * cardStride;
      const cardRight = cardLeft + cardWidth;
      const viewLeft = el.scrollLeft;
      const viewRight = viewLeft + el.clientWidth - 32;

      if (cardLeft < viewLeft) {
        el.scrollTo({ left: Math.max(0, cardLeft - 8), behavior: 'smooth' });
      } else if (cardRight > viewRight) {
        el.scrollTo({ left: cardRight - el.clientWidth + 40, behavior: 'smooth' });
      }
    } else {
      const el = vShelfRef.current;
      if (!el) return;
      const itemTop = selectedIndex * rowStride;
      const itemBottom = itemTop + rowHeight;
      const viewTop = el.scrollTop;
      const viewBottom = viewTop + el.clientHeight - 16;

      if (itemTop < viewTop) {
        el.scrollTo({ top: Math.max(0, itemTop - 6), behavior: 'smooth' });
      } else if (itemBottom > viewBottom) {
        el.scrollTo({ top: itemBottom - el.clientHeight + 16, behavior: 'smooth' });
      }
    }
  }, [selectedIndex, items.length, isHorizontal, cardStride, cardWidth, rowStride, rowHeight]);

  const handleOpenQuickLook = useCallback(
    (item: ClipboardItem) => {
      const idx = itemsRef.current.findIndex((it) => it.id === item.id);
      if (idx !== -1) {
        selectedIndexRef.current = idx;
        setSelectedIndex(idx);
      }
      quickLookItemIdRef.current = item.id;
      if (inTauri) {
        void openQuickLook(item);
      } else {
        setQuickLookItem(item);
      }
    },
    [inTauri]
  );

  const handleFindSimilarImages = useCallback(
    (item: ClipboardItem) => {
      if (item.contentType !== 'image') return;
      setActiveType('image');
      setImageColor('all');
      setImageAspect('all');
      setSimilarSourceItem(item);
      setSelectedIndex(0);
      showToast('正在按视觉指纹匹配相似图片...');
    },
    [showToast]
  );

  const handlePaste = useCallback(
    async (item: ClipboardItem, plainText: boolean, autoPaste = true) => {
      if (settings.soundEnabled) {
        playPasteSound();
      }
      await pasteItem(item, plainText || settings.plainTextDefault, autoPaste);
      const isFiles = item.contentType === 'files';
      const usePlain = plainText || settings.plainTextDefault;
      showToast(
        !autoPaste
          ? isFiles && !usePlain
            ? '已复制文件到剪贴板'
            : '已复制到剪贴板'
          : item.contentType === 'image'
            ? '已粘贴图片到目标窗口'
            : isFiles && !usePlain
              ? '已粘贴文件到目标窗口'
              : plainText
                ? '已纯文本粘贴'
                : '已粘贴到目标窗口'
      );
    },
    [settings.plainTextDefault, settings.soundEnabled, showToast]
  );

  const handleTransformPaste = useCallback(
    async (item: ClipboardItem, kind: TextTransformKind) => {
      const res = applyTextTransform(item.textContent, kind);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      await handlePaste({ ...item, id: -1, textContent: res.text }, true, true);
      showToast(res.message);
    },
    [handlePaste, showToast]
  );

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      const updated = await updateItemContent(
        editingItem.id,
        editingItem.alias.trim() || null,
        editingItem.isImage ? undefined : editingItem.textContent
      );
      setStackItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setEditingItem(null);
      patchItemLocally(updated, ['alias', 'content']);
      showToast('已更新卡片信息');
    } catch (err) {
      showToast(`保存失败：${String(err)}`);
    }
  };

  const cancelPendingDelete = useCallback(() => {
    if (pendingDeleteTimerRef.current) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    setPendingDeleteConfirm(null);
  }, []);

  const armPendingDelete = useCallback((ids: number[], reason: 'batch' | 'streak') => {
    if (ids.length === 0) return;
    if (pendingDeleteTimerRef.current) {
      window.clearTimeout(pendingDeleteTimerRef.current);
    }
    setPendingDeleteConfirm({ ids: [...ids], reason });
    pendingDeleteTimerRef.current = window.setTimeout(() => {
      pendingDeleteTimerRef.current = null;
      setPendingDeleteConfirm(null);
    }, 4500);
  }, []);

  const deletingRef = useRef(false);
  const executeDeleteIds = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0 || deletingRef.current) return;
      deletingRef.current = true;
      try {
        if (ids.length === 1) {
          const targetId = ids[0];
          await deleteItem(targetId);
          const res = applyItemDeleted(itemsRef.current, [targetId], selectedIndexRef.current);
          if (res.removedCount > 0) {
            setItems(res.items);
            selectedIndexRef.current = res.selectedIndex;
            setSelectedIndex(res.selectedIndex);
          }
          setStackItems((prev) => prev.filter((it) => it.id !== targetId));
          setSelectedIds((prev) => prev.filter((x) => x !== targetId));
          if (quickLookItemIdRef.current === targetId) {
            quickLookItemIdRef.current = null;
            setQuickLookItem(null);
          }
          showToast('已删除记录（Ctrl+Z 可撤回）');
        } else {
          const count = await deleteItemsBatch(ids);
          const idSet = new Set(ids);
          const res = applyItemDeleted(itemsRef.current, ids, selectedIndexRef.current);
          if (res.removedCount > 0) {
            setItems(res.items);
            selectedIndexRef.current = res.selectedIndex;
            setSelectedIndex(res.selectedIndex);
          }
          setStackItems((prev) => prev.filter((it) => !idSet.has(it.id)));
          setSelectedIds([]);
          if (quickLookItemIdRef.current !== null && idSet.has(quickLookItemIdRef.current)) {
            quickLookItemIdRef.current = null;
            setQuickLookItem(null);
          }
          showToast(`已批量删除 ${count} 条记录（Ctrl+Z 可撤回）`);
        }
      } catch (err) {
        showToast(`删除失败：${String(err)}`);
      } finally {
        deletingRef.current = false;
      }
    },
    [showToast]
  );

  const confirmPendingDelete = useCallback(async () => {
    if (!pendingDeleteConfirm) return;
    const { ids } = pendingDeleteConfirm;
    cancelPendingDelete();
    deleteStreakRef.current.lastAt = Date.now();
    await executeDeleteIds(ids);
  }, [pendingDeleteConfirm, cancelPendingDelete, executeDeleteIds]);

  const handleUndoDelete = useCallback(async () => {
    try {
      const restored = await undoLastDelete();
      if (restored.length === 0) return;
      deleteStreakRef.current = { count: 0, lastAt: 0 };
      cancelPendingDelete();
      if (!inTauri) {
        await refreshData();
      }
      setSelectedIndex(0);
      showToast(restored.length === 1 ? '已撤回删除' : `已撤回删除 ${restored.length} 条记录`);
    } catch (err) {
      showToast(`恢复失败：${String(err)}`);
    }
  }, [cancelPendingDelete, inTauri, refreshData, showToast]);

  const handleDelete = useCallback(
    async (id: number) => {
      if (deletingRef.current) return;
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        armPendingDelete(selectedIds, 'batch');
        return;
      }
      const now = Date.now();
      const withinStreak = now - deleteStreakRef.current.lastAt <= 4000;
      const nextCount = withinStreak ? deleteStreakRef.current.count + 1 : 1;
      if (withinStreak && deleteStreakRef.current.count >= 2) {
        armPendingDelete([id], 'streak');
        return;
      }
      deleteStreakRef.current = { count: nextCount, lastAt: now };
      await executeDeleteIds([id]);
    },
    [selectedIds, armPendingDelete, executeDeleteIds]
  );

  const handleTogglePinboard = useCallback(
    async (itemId: number, pinboardId: number) => {
      const nextPinboardIds = await toggleItemPinboard(itemId, pinboardId);
      const cur = itemsRef.current.find((it) => it.id === itemId);
      if (cur) {
        patchItemLocally({ ...cur, pinboardIds: nextPinboardIds }, ['pinboard']);
      }
      void listPinboards().then(setPinboards).catch(() => {});
    },
    [patchItemLocally]
  );

  const handleToggleFavorite = useCallback(
    async (id: number) => {
      const updated = await toggleItemFavorite(id);
      patchItemLocally(updated, ['favorite']);
      showToast(updated.isFavorite ? '已星标置顶（永不被清理）' : '已取消星标置顶');
    },
    [patchItemLocally, showToast]
  );

  const handleRunOcr = useCallback(
    async (item: ClipboardItem) => {
      showToast('正在离线识别图片文字...');
      try {
        const res = await runItemOcr(item.id);
        patchItemLocally(res.item, ['ocr']);
        if (res.item.ocrText) {
          showToast(`OCR 识别完成（${res.item.ocrText.length} 字），可直接搜索或粘贴`);
        } else {
          showToast('未在图片中识别到文字');
        }
      } catch (e) {
        showToast(String(e));
      }
    },
    [patchItemLocally, showToast]
  );

  const handleToggleSensitive = useCallback(
    async (item: ClipboardItem) => {
      const nextSensitive = !item.isSensitive;
      const ttl = nextSensitive ? settings.sensitiveTtlSeconds || 60 : null;
      const updated = await setItemSensitive(item.id, nextSensitive, ttl);
      patchItemLocally(updated, ['sensitive']);
      showToast(
        nextSensitive
          ? ttl
            ? `已开启敏感脱敏保护（${ttl}s 后自动销毁）`
            : '已开启敏感脱敏保护'
          : '已取消敏感脱敏保护'
      );
    },
    [settings.sensitiveTtlSeconds, patchItemLocally, showToast]
  );

  const handleCardSelect = useCallback(
    (index: number, item: ClipboardItem, e: React.MouseEvent) => {
      if (e.ctrlKey || e.metaKey) {
        setSelectedIds((prev) =>
          prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
        );
        setSelectedIndex(index);
      } else if (e.shiftKey) {
        const start = Math.min(selectedIndex, index);
        const end = Math.max(selectedIndex, index);
        const rangeIds = items.slice(start, end + 1).map((it) => it.id);
        setSelectedIds(rangeIds);
        setSelectedIndex(index);
      } else {
        if (selectedIds.length > 0) setSelectedIds([]);
        setSelectedIndex(index);
      }
    },
    [items, selectedIndex, selectedIds.length]
  );

  const handleBatchPushStack = useCallback(async () => {
    const picked = selectedIds
      .map((id) => items.find((it) => it.id === id))
      .filter((it): it is ClipboardItem => Boolean(it));
    if (picked.length === 0) return;
    const next = await stackPushItemsBatch(picked);
    setStackItems(next.items);
    setSelectedIds([]);
    showToast(`已将 ${picked.length} 项批量加入连续粘贴队列`);
  }, [selectedIds, items, showToast]);

  const handleBatchMergePaste = useCallback(
    async (separatorOverride?: string, autoPaste = true) => {
      const picked = selectedIds
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is ClipboardItem => it !== undefined && it.contentType !== 'image');
      if (picked.length === 0) {
        showToast('选中的条目中没有可合并粘贴的文本');
        return;
      }
      const sep = separatorOverride !== undefined ? separatorOverride : mergeSeparator;
      const merged = picked.map((it) => it.textContent).join(sep);
      setMergeMenuOpen(false);
      setSelectedIds([]);
      await handlePaste({ ...picked[0], id: -1, contentType: 'text', textContent: merged }, true, autoPaste);
      showToast(autoPaste ? `已合并粘贴 ${picked.length} 项内容` : `已合并复制 ${picked.length} 项内容`);
    },
    [selectedIds, items, mergeSeparator, handlePaste, showToast]
  );

  const handleBatchAssignPinboard = useCallback(
    async (pinboardId: number) => {
      if (selectedIds.length === 0) return;
      const count = await assignItemsToPinboardBatch(selectedIds, pinboardId);
      setBatchPinMenuOpen(false);
      setSelectedIds([]);
      await refreshData();
      const board = pinboards.find((b) => b.id === pinboardId);
      showToast(`已将 ${count} 项归类到「${board?.name ?? '看板'}」`);
    },
    [selectedIds, pinboards, refreshData, showToast]
  );

  const handleBatchDelete = useCallback(async () => {
    if (selectedIds.length === 0) return;
    setConfirmBatchDelete(false);
    setMergeMenuOpen(false);
    setBatchPinMenuOpen(false);
    await executeDeleteIds(selectedIds);
  }, [selectedIds, executeDeleteIds]);

  const handleToggleStack = useCallback(
    async (item: ClipboardItem) => {
      const existed = stackItems.some((it) => it.id === item.id);
      const next = await stackToggleItem(item);
      setStackItems(next.items);
      setStackAutoCollect(next.autoCollect);
      showToast(
        existed ? '已移出连续粘贴队列' : `已加入连续粘贴队列 (#${next.items.length})`
      );
    },
    [stackItems, showToast]
  );

  const handlePasteNextFromStack = useCallback(async () => {
    if (stackItems.length === 0) return;
    if (settings.soundEnabled) playPasteSound();
    const pasted = await stackPasteNext();
    if (pasted) {
      const next = await getStackState();
      setStackItems(next.items);
      showToast(next.items.length === 0 ? '队列已全部粘贴完毕' : `已粘贴，剩余 ${next.items.length} 条`);
    }
  }, [stackItems.length, settings.soundEnabled, showToast]);

  const handlePasteStackAt = useCallback(
    async (idx: number) => {
      if (settings.soundEnabled) playPasteSound();
      const pasted = await stackPasteAt(idx);
      if (pasted) {
        const next = await getStackState();
        setStackItems(next.items);
      }
    },
    [settings.soundEnabled]
  );

  const handlePasteMergedStack = useCallback(async () => {
    if (settings.soundEnabled) playPasteSound();
    const count = await stackPasteMerged();
    if (count > 0) {
      setStackItems([]);
      setStackOpen(false);
      showToast(`已合并粘贴 ${count} 条队列内容`);
    }
  }, [settings.soundEnabled, showToast]);

  const handleReorderStack = useCallback(async (fromIdx: number, toIdx: number) => {
    const next = await stackReorder(fromIdx, toIdx);
    setStackItems(next.items);
  }, []);

  const handleReverseStack = useCallback(async () => {
    const next = await stackReverse();
    setStackItems(next.items);
    showToast('已反转队列顺序');
  }, [showToast]);

  const handleClearStack = useCallback(async () => {
    const next = await stackClear();
    setStackItems(next.items);
    showToast('已清空连续粘贴队列');
  }, [showToast]);

  // Listen to ← / → navigation events from the independent QuickLook window (registered once, always uses live refs)
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void subscribeQuickLookNavigate((delta) => {
      const list = itemsRef.current;
      if (list.length === 0) return;
      const currentById =
        quickLookItemIdRef.current !== null
          ? list.findIndex((it) => it.id === quickLookItemIdRef.current)
          : -1;
      const baseIdx =
        currentById !== -1
          ? currentById
          : Math.max(0, Math.min(list.length - 1, selectedIndexRef.current));
      const nextIdx = Math.max(0, Math.min(list.length - 1, baseIdx + delta));
      const target = list[nextIdx];
      if (!target) return;
      quickLookItemIdRef.current = target.id;
      selectedIndexRef.current = nextIdx;
      setSelectedIndex(nextIdx);
      void updateQuickLookItem(target);
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlisten = fn;
      }
    });
    let unClosed: (() => void) | undefined;
    void subscribeQuickLookClosed(() => {
      quickLookItemIdRef.current = null;
      setQuickLookItem(null);
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unClosed = fn;
      }
    });
    return () => {
      cancelled = true;
      unlisten?.();
      unClosed?.();
    };
  }, []);

  // --- Drag & Drop Handlers ---
  const [ctrlPinDragItemId, setCtrlPinDragItemId] = useState<number | null>(null);
  const ctrlPinDragActiveRef = useRef(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unsub: (() => void) | null = null;
    void listen<{ status?: string; message?: string }>('ctrl-pin-drag-ended', (ev) => {
      ctrlPinDragActiveRef.current = false;
      setCtrlPinDragItemId(null);
      const st = ev.payload?.status;
      if (st === 'pinned') {
        showToast('已在鼠标落点生成桌面贴图卡片');
      } else if (st === 'error' && ev.payload?.message) {
        showToast(ev.payload.message);
      }
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
  }, [showToast]);

  const handleCtrlPinDragStart = useCallback(
    (item: ClipboardItem) => {
      if (!features.pinCards || !isTauriRuntime() || ctrlPinDragActiveRef.current) return;
      ctrlPinDragActiveRef.current = true;
      setCtrlPinDragItemId(item.id);
      void startCtrlPinDrag(item.id).catch((err) => {
        ctrlPinDragActiveRef.current = false;
        setCtrlPinDragItemId(null);
        showToast(String(err));
      });
    },
    [features.pinCards, showToast]
  );

  const handleCardDragStart = useCallback(
    (item: ClipboardItem, e: React.DragEvent<HTMLDivElement>) => {
      draggingItemIdRef.current = item.id;
      setDraggingItemId(item.id);
      void setDraggingItem(item);
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData(DRAG_MIME, String(item.id));
      // Also populate text/plain so cards can be dragged directly into external apps or stack window
      if (item.contentType !== 'image') {
        e.dataTransfer.setData('text/plain', item.textContent);
      } else {
        e.dataTransfer.setData('text/plain', item.previewTitle || item.textContent);
      }
    },
    []
  );

  const handleCardDragEnd = useCallback(() => {
    draggingItemIdRef.current = null;
    setDraggingItemId(null);
    void setDraggingItem(null);
    setDragOverBoardId(null);
    setDragOverStack(false);
    setDropTarget(null);
  }, []);

  const handleDropOnPinboard = useCallback(
    async (pinboard: Pinboard, e: React.DragEvent) => {
      e.preventDefault();
      setDragOverBoardId(null);

      // Case 1: Reordering pinboard tabs by dragging a pinboard onto another pinboard
      const rawBoardId = e.dataTransfer.getData(DRAG_BOARD_MIME);
      const sourceBoardId = rawBoardId ? Number(rawBoardId) : draggingBoardId;
      if (sourceBoardId && sourceBoardId !== pinboard.id) {
        const nextBoards = [...pinboards];
        const fromIdx = nextBoards.findIndex((b) => b.id === sourceBoardId);
        const toIdx = nextBoards.findIndex((b) => b.id === pinboard.id);
        if (fromIdx !== -1 && toIdx !== -1) {
          const [moved] = nextBoards.splice(fromIdx, 1);
          nextBoards.splice(toIdx, 0, moved);
          setPinboards(nextBoards);
          await reorderPinboards(nextBoards.map((b) => b.id));
          showToast('已调整看板顺序');
        }
        setDraggingBoardId(null);
        return;
      }

      // Case 2: Pinning a clipboard card onto this pinboard
      const rawId = e.dataTransfer.getData(DRAG_MIME);
      const itemId = rawId ? Number(rawId) : draggingItemId;
      if (!itemId) return;
      const nextPinboardIds = await assignItemToPinboard(itemId, pinboard.id);
      const cur = itemsRef.current.find((it) => it.id === itemId);
      if (cur) {
        patchItemLocally({ ...cur, pinboardIds: nextPinboardIds }, ['pinboard']);
      }
      void listPinboards().then(setPinboards).catch(() => {});
      showToast(`已归类到「${pinboard.name}」`);
    },
    [draggingBoardId, draggingItemId, patchItemLocally, pinboards, showToast]
  );

  const handleSaveEditBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBoard) return;
    const trimmed = editingBoard.name.trim();
    if (!trimmed) return;
    await updatePinboard(editingBoard.id, trimmed, editingBoard.color);
    setEditingBoard(null);
    await refreshData();
    showToast(`已更新看板「${trimmed}」`);
  };

  const handleDeleteBoard = async (board: Pinboard) => {
    await deletePinboard(board.id);
    if (activePinboardId === board.id) {
      setActivePinboardId(null);
      setSelectedIndex(0);
    }
    setBoardContextMenu(null);
    await refreshData();
    showToast(`已删除看板「${board.name}」`);
  };

  const handleMoveBoard = async (boardId: number, direction: -1 | 1) => {
    const idx = pinboards.findIndex((b) => b.id === boardId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= pinboards.length) return;
    const next = [...pinboards];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setPinboards(next);
    setBoardContextMenu(null);
    await reorderPinboards(next.map((b) => b.id));
    showToast('已调整看板顺序');
  };

  const handleDropOnStack = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDragOverStack(false);
      const rawId = e.dataTransfer.getData(DRAG_MIME);
      const itemId = rawId ? Number(rawId) : draggingItemIdRef.current ?? draggingItemId;
      draggingItemIdRef.current = null;
      setDraggingItemId(null);
      if (!itemId) return;
      const item = items.find((it) => it.id === itemId);
      if (!item) return;
      const next = await stackPushItem(item);
      setStackItems(next.items);
      setStackAutoCollect(next.autoCollect);
      showToast(`已拖入连续粘贴队列 (#${next.items.length})`);
    },
    [draggingItemId, items, showToast]
  );

  const handleDragOverCard = useCallback(
    (targetItem: ClipboardItem, e: React.DragEvent<HTMLDivElement>) => {
      const activeDragId = draggingItemIdRef.current ?? draggingItemId;
      if (activeDragId === null || activeDragId === targetItem.id) {
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = e.currentTarget.getBoundingClientRect();
      const position: 'before' | 'after' = isHorizontal
        ? e.clientX < rect.left + rect.width / 2
          ? 'before'
          : 'after'
        : e.clientY < rect.top + rect.height / 2
          ? 'before'
          : 'after';
      setDropTarget((prev) =>
        prev?.itemId === targetItem.id && prev.position === position
          ? prev
          : { itemId: targetItem.id, position }
      );
    },
    [draggingItemId, isHorizontal]
  );

  const handleDropOnCard = useCallback(
    async (targetItem: ClipboardItem, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rawId = e.dataTransfer.getData(DRAG_MIME);
      const sourceId = rawId ? Number(rawId) : draggingItemIdRef.current ?? draggingItemId;
      const position = dropTarget?.position ?? 'before';
      setDropTarget(null);
      draggingItemIdRef.current = null;
      setDraggingItemId(null);
      void setDraggingItem(null);

      if (!sourceId || sourceId === targetItem.id) return;

      const currentOrder = items.map((i) => i.id);
      const fromIdx = currentOrder.indexOf(sourceId);
      const toIdx = currentOrder.indexOf(targetItem.id);
      if (fromIdx === -1 || toIdx === -1) return;

      const nextItems = [...items];
      const [movedRaw] = nextItems.splice(fromIdx, 1);
      const favChanged = activePinboardId === null && movedRaw.isFavorite !== targetItem.isFavorite;
      const moved = favChanged ? { ...movedRaw, isFavorite: targetItem.isFavorite } : movedRaw;
      const insertAt = nextItems.findIndex((i) => i.id === targetItem.id);
      const finalIdx = position === 'after' ? insertAt + 1 : insertAt;
      nextItems.splice(finalIdx, 0, moved);

      setItems(nextItems);
      setSelectedIndex(finalIdx);
      const orderedIds = nextItems.map((i) => i.id);
      if (favChanged) {
        await toggleItemFavorite(moved.id).catch(() => {});
      }
      if (activePinboardId !== null) {
        await reorderPinboardItems(activePinboardId, orderedIds);
      } else {
        await reorderHistoryItems(orderedIds);
      }
      showToast('已调整卡片位置');
    },
    [activePinboardId, draggingItemId, dropTarget, items, showToast]
  );

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBoardName.trim();
    if (!trimmed) return;
    const created = await createPinboard(trimmed, newBoardColor);
    setNewBoardName('');
    setAddingBoard(false);
    await refreshData();
    setActivePinboardId(created.id);
    showToast(`已创建看板「${created.name}」`);
  };

  const handleSaveSettings = useCallback(async (next: AppSettings) => {
    settingsRef.current = next;
    setGlobalLanguage(next.language);
    setSettings(next);
    if (!settingsLoadedRef.current) return;
    await saveSettings(next);
  }, []);

  const pendingLayoutRef = useRef<LayoutMode | null>(null);
  const layoutCommitTimerRef = useRef<number | null>(null);

  const commitLayoutMode = useCallback(
    async (mode: LayoutMode) => {
      if (layoutCommitTimerRef.current !== null) {
        window.clearTimeout(layoutCommitTimerRef.current);
        layoutCommitTimerRef.current = null;
      }
      pendingLayoutRef.current = null;
      if (mode === settingsRef.current.layoutMode) return;
      const next = { ...settingsRef.current, layoutMode: mode };
      settingsRef.current = next;
      setScrollLeft(0);
      setScrollTop(0);
      setSettings(next);
      setAnimNonce((n) => n + 1);
      if (settingsLoadedRef.current) {
        await applyLayoutMode(mode);
      }
      if (inTauri) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            void revealMainShelf();
          });
        });
      }
    },
    [inTauri]
  );

  const handleSelectLayoutMode = useCallback(
    async (mode: LayoutMode) => {
      if (mode === (pendingLayoutRef.current ?? settingsRef.current.layoutMode)) return;
      showToast(`布局已切换：${getLayoutOption(mode).label}`);
      await commitLayoutMode(mode);
    },
    [commitLayoutMode, showToast]
  );

  const handleCycleLayoutMode = useCallback(() => {
    const baseMode = pendingLayoutRef.current ?? settingsRef.current.layoutMode;
    const nextMode = getNextLayoutMode(baseMode);
    pendingLayoutRef.current = nextMode;
    showToast(`布局已切换：${getLayoutOption(nextMode).label}`);
    if (layoutCommitTimerRef.current !== null) {
      window.clearTimeout(layoutCommitTimerRef.current);
    }
    layoutCommitTimerRef.current = window.setTimeout(() => {
      layoutCommitTimerRef.current = null;
      void commitLayoutMode(nextMode);
    }, 120);
  }, [commitLayoutMode, showToast]);

  const handleToggleKeepOpen = useCallback(async () => {
    const nextKeepOpen = !settings.keepOpen;
    setSettings((prev) => ({ ...prev, keepOpen: nextKeepOpen }));
    await setKeepOpen(nextKeepOpen);
    showToast(nextKeepOpen ? '已常驻钉住窗口（失焦不隐藏）' : '已取消钉住（失焦自动隐藏）');
  }, [settings.keepOpen, showToast]);

  const handleTogglePause = async () => {
    const next = { ...settings, paused: !settings.paused };
    await handleSaveSettings(next);
    showToast(next.paused ? '已暂停剪贴板监听' : '已恢复剪贴板监听');
  };

  // Global keyboard-first navigation (macOS Paste style)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (cheatsheetOpen) {
        if (
          e.key === 'Escape' ||
          ((e.ctrlKey || e.metaKey) &&
            !e.altKey &&
            (e.key === '/' || e.key === '?' || e.code === 'Slash'))
        ) {
          e.preventDefault();
          setCheatsheetOpen(false);
        }
        return;
      }

      if (settingsOpen || addingBoard || editingBoard || editingItem) {
        if (e.key === 'Escape') {
          setSettingsOpen(false);
          setAddingBoard(false);
          setEditingBoard(null);
          setEditingItem(null);
        }
        return;
      }

      if (quickLookItem) {
        if (e.key === 'Escape' || e.key === ' ') {
          e.preventDefault();
          setQuickLookItem(null);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const nextIdx = Math.max(0, selectedIndex - 1);
          setSelectedIndex(nextIdx);
          if (items[nextIdx]) setQuickLookItem(items[nextIdx]);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          const nextIdx = Math.min(items.length - 1, selectedIndex + 1);
          setSelectedIndex(nextIdx);
          if (items[nextIdx]) setQuickLookItem(items[nextIdx]);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          void handlePaste(quickLookItem, e.shiftKey);
          setQuickLookItem(null);
        }
        return;
      }

      // Never intercept IME composition keys (Chinese/Japanese/Korean input methods)
      if (e.isComposing || e.keyCode === 229) {
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const inContentEditable = Boolean(
        activeEl?.isContentEditable || activeEl?.closest('[contenteditable="true"]')
      );
      const inTextarea = activeEl instanceof HTMLTextAreaElement || inContentEditable;
      const inInput = activeEl instanceof HTMLInputElement || inTextarea;

      if (inTextarea) {
        if (e.key === 'Escape') {
          e.preventDefault();
          activeEl?.blur();
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && items[selectedIndex]) {
          e.preventDefault();
          activeEl?.blur();
          void handlePaste(items[selectedIndex], e.shiftKey);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (e.repeat) return;
        handleCycleLayoutMode();
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        (e.key === '/' || e.key === '?' || e.code === 'Slash')
      ) {
        e.preventDefault();
        setCheatsheetOpen((prev) => !prev);
        return;
      }

      if (pendingDeleteConfirm) {
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelPendingDelete();
          return;
        }
        if (!inInput && (e.key === 'Enter' || e.key === 'Delete')) {
          e.preventDefault();
          void confirmPendingDelete();
          return;
        }
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (selectedIds.length > 0) {
          setSelectedIds([]);
          setBatchPinMenuOpen(false);
        } else if (query) {
          setQuery('');
        } else {
          void hideShelf();
        }
        return;
      }

      if (isHorizontal) {
        if (!inInput && e.key === 'ArrowRight') {
          e.preventDefault();
          if (selectedIds.length > 0 && !e.shiftKey) setSelectedIds([]);
          setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, items.length - 1)));
          return;
        }
        if (!inInput && e.key === 'ArrowLeft') {
          e.preventDefault();
          if (selectedIds.length > 0 && !e.shiftKey) setSelectedIds([]);
          setSelectedIndex((prev) => Math.max(prev - 1, 0));
          return;
        }
      } else {
        if (e.key === 'ArrowDown' || (!inInput && e.key === 'ArrowRight')) {
          e.preventDefault();
          if (selectedIds.length > 0 && !e.shiftKey) setSelectedIds([]);
          setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, items.length - 1)));
          return;
        }
        if (e.key === 'ArrowUp' || (!inInput && e.key === 'ArrowLeft')) {
          e.preventDefault();
          if (selectedIds.length > 0 && !e.shiftKey) setSelectedIds([]);
          setSelectedIndex((prev) => Math.max(prev - 1, 0));
          return;
        }
      }

      // Window-local Ctrl+F: immediately focus search input (never global, zero conflict with other apps)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !inInput) {
        if (!features.newCard) return;
        e.preventDefault();
        void openNewCardWindow(activePinboardId);
        return;
      }

      if (e.key === 'F2' && items[selectedIndex] && !inInput) {
        e.preventDefault();
        const target = items[selectedIndex];
        setEditingItem({
          id: target.id,
          alias: target.alias ?? '',
          textContent: target.textContent,
          isImage: target.contentType === 'image',
        });
        return;
      }

      if (!inInput && items[selectedIndex] && matchesShortcut(e, settings.plainTextShortcut)) {
        e.preventDefault();
        void handlePaste(items[selectedIndex], true);
        return;
      }

      if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        void handlePaste(items[selectedIndex], e.shiftKey);
        return;
      }

      if (e.altKey && e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (items[idx]) {
          e.preventDefault();
          void handlePaste(items[idx], e.shiftKey);
        }
        return;
      }

      if (!inInput && e.key === 'Tab') {
        e.preventDefault();
        const tabIds: (number | null)[] = [null, ...pinboards.map((p) => p.id)];
        const currIdx = tabIds.indexOf(activePinboardId);
        const nextIdx = e.shiftKey
          ? (currIdx - 1 + tabIds.length) % tabIds.length
          : (currIdx + 1) % tabIds.length;
        setActivePinboardId(tabIds[nextIdx]);
        setSelectedIndex(0);
        return;
      }

      if (!inInput && items[selectedIndex] && matchesShortcut(e, settings.quickLookShortcut)) {
        e.preventDefault();
        handleOpenQuickLook(items[selectedIndex]);
        return;
      }

      if (!inInput && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'q' && items[selectedIndex]) {
        if (!features.pasteStack) return;
        e.preventDefault();
        void handleToggleStack(items[selectedIndex]);
        return;
      }

      if (!inInput && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'f' && items[selectedIndex]) {
        e.preventDefault();
        void handleToggleFavorite(items[selectedIndex].id);
        return;
      }

      if (
        !inInput &&
        !pendingDeleteConfirm &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z' &&
        !editingItem &&
        !addingBoard &&
        !editingBoard &&
        !quickLookItem &&
        !cheatsheetOpen
      ) {
        e.preventDefault();
        void handleUndoDelete();
        return;
      }

      if (!inInput && e.key === 'Delete') {
        if (selectedIds.length > 1) {
          e.preventDefault();
          armPendingDelete(selectedIds, 'batch');
          return;
        }
        if (selectedIds.length === 1) {
          e.preventDefault();
          void handleDelete(selectedIds[0]);
          setSelectedIds([]);
          return;
        }
        if (items[selectedIndex]) {
          e.preventDefault();
          void handleDelete(items[selectedIndex].id);
          return;
        }
      }

      if (!inInput && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1 && e.key !== ' ') {
        e.preventDefault();
        setQuery((prev) => prev + e.key);
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    items,
    selectedIndex,
    pinboards,
    activePinboardId,
    query,
    quickLookItem,
    settingsOpen,
    addingBoard,
    editingBoard,
    editingItem,
    settings.plainTextShortcut,
    settings.quickLookShortcut,
    isHorizontal,
    cheatsheetOpen,
    selectedIds.length,
    handleCycleLayoutMode,
    handleToggleStack,
    handleToggleFavorite,
    handlePaste,
    handleDelete,
    handleUndoDelete,
    pendingDeleteConfirm,
    confirmPendingDelete,
    cancelPendingDelete,
    armPendingDelete,
    selectedIds,
    handleOpenQuickLook,
  ]);

  const cardWidthSaveTimerRef = useRef<number | null>(null);
  const pendingSizePatchRef = useRef<Partial<AppSettings>>({});

  useEffect(() => {
    return () => {
      if (cardWidthSaveTimerRef.current) {
        window.clearTimeout(cardWidthSaveTimerRef.current);
        cardWidthSaveTimerRef.current = null;
      }
    };
  }, []);

  const handleCtrlWheelWidthAdjust = (e: React.WheelEvent<HTMLDivElement>): boolean => {
    if (!(e.ctrlKey || e.metaKey)) return false;
    e.preventDefault();
    const dir: 1 | -1 = e.deltaY < 0 ? 1 : -1;
    const base = settingsRef.current;
    const res = computeWheelSizingUpdate(base, layoutMode, dir, e.shiftKey);
    if (!res) return true;
    if (res.kind === 'locked') {
      showToast('界面尺寸已锁定，可在「设置 → 形态与尺寸」解锁');
      return true;
    }

    const { nextSettings, label, value, resizeTarget } = res;
    if (nextSettings.cardWidth !== base.cardWidth) pendingSizePatchRef.current.cardWidth = nextSettings.cardWidth;
    if (nextSettings.drawerCardHeight !== base.drawerCardHeight) pendingSizePatchRef.current.drawerCardHeight = nextSettings.drawerCardHeight;
    if (nextSettings.listRowHeight !== base.listRowHeight) pendingSizePatchRef.current.listRowHeight = nextSettings.listRowHeight;
    if (nextSettings.sideDrawerWidth !== base.sideDrawerWidth) pendingSizePatchRef.current.sideDrawerWidth = nextSettings.sideDrawerWidth;
    if (nextSettings.popoverWidth !== base.popoverWidth) pendingSizePatchRef.current.popoverWidth = nextSettings.popoverWidth;
    if (nextSettings.popoverHeight !== base.popoverHeight) pendingSizePatchRef.current.popoverHeight = nextSettings.popoverHeight;
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    if (resizeTarget === 'sideDrawer') {
      void resizeSideWidth(value, false);
    } else if (resizeTarget === 'popover') {
      void resizePopoverSize(value, nextSettings.popoverHeight, false);
    }
    showToast(`${label} ${value}px`);
    if (cardWidthSaveTimerRef.current) window.clearTimeout(cardWidthSaveTimerRef.current);
    cardWidthSaveTimerRef.current = window.setTimeout(() => {
      cardWidthSaveTimerRef.current = null;
      const patch = pendingSizePatchRef.current;
      pendingSizePatchRef.current = {};
      if (settingsLoadedRef.current && Object.keys(patch).length > 0) {
        const merged = { ...settingsRef.current, ...patch };
        settingsRef.current = merged;
        void saveSettings(merged).catch(() => {});
      }
    }, 320);
    return true;
  };

  const handleShelfWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (handleCtrlWheelWidthAdjust(e)) return;
    if (!shelfRef.current) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      shelfRef.current.scrollLeft += e.deltaY * 1.1;
    }
  };

  const handleShelfScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollLeft(e.currentTarget.scrollLeft);
  };

  const handleVerticalScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  const visibleCards = useMemo(() => {
    if (endIdx < startIdx) return [];
    return items.slice(startIdx, endIdx + 1);
  }, [items, startIdx, endIdx]);

  const visibleVerticalCards = useMemo(() => {
    if (vEndIdx < vStartIdx) return [];
    return items.slice(vStartIdx, vEndIdx + 1);
  }, [items, vStartIdx, vEndIdx]);

  const selectedItem = items[selectedIndex] ?? null;

  const renderSearchBox = (fullWidth = false) => (
    <div className={`relative flex items-center ${fullWidth ? 'min-w-0 flex-1' : ''}`}>
      <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
      <input
        ref={searchInputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelectedIndex(0);
        }}
        placeholder={t('app.searchPlaceholder')}
        className={[
          'h-8 rounded-xl border border-slate-900/8 bg-white/75 pr-7 pl-8 text-xs text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-blue-500/60 focus:bg-white focus:ring-2 focus:ring-blue-500/15 dark:border-white/10 dark:bg-white/[0.07] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-white/[0.12]',
          fullWidth ? 'w-full' : 'w-40 focus:w-52',
        ].join(' ')}
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery('')}
          className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );

  const toggleTypeBarCollapsed = () => {
    setTypeBarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('likepaste_typebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const renderTypeFilters = (compact = false) => {
    const activeFilter = TYPE_FILTERS.find((f) => f.id === activeType) ?? TYPE_FILTERS[0];
    const ActiveIcon = activeFilter.Icon;

    if (typeBarCollapsed) {
      return (
        <button
          type="button"
          title={`当前分类：${activeFilter.label}（点击展开全部分类图标）`}
          onClick={toggleTypeBarCollapsed}
          className={[
            'flex shrink-0 items-center gap-1 rounded-xl bg-slate-900/[0.06] text-slate-600 transition-colors hover:bg-slate-900/12 hover:text-slate-900 dark:bg-white/[0.08] dark:text-slate-200 dark:hover:bg-white/14',
            compact ? 'px-1.5 py-1' : 'px-2 py-1',
            activeType !== 'all' ? 'ring-1 ring-blue-500/45 text-blue-600 dark:text-blue-400' : '',
          ].join(' ')}
        >
          <ActiveIcon className={activeType === 'favorite' ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'} />
          <ChevronRight className="h-3 w-3 opacity-65" />
        </button>
      );
    }

    return (
      <div
        className={[
          'shelf-scroll flex items-center gap-0.5 rounded-xl bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.06]',
          compact ? 'min-w-0 overflow-x-auto' : 'shrink-0',
        ].join(' ')}
      >
        {TYPE_FILTERS.map((f) => {
          const Icon = f.Icon;
          const isActive = activeType === f.id;
          return (
            <button
              key={f.id}
              type="button"
              title={f.label}
              aria-label={f.label}
              onClick={() => {
                setActiveType(f.id);
                if (f.id !== 'image') {
                  setImageColor('all');
                  setImageAspect('all');
                  setSimilarSourceItem(null);
                }
                setSelectedIndex(0);
              }}
              className={[
                'flex shrink-0 items-center justify-center rounded-lg transition-all',
                compact ? 'h-6 w-6' : 'h-6.5 w-7',
                isActive
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-white/16 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-900/5 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-slate-100',
              ].join(' ')}
            >
              <Icon className={f.id === 'favorite' && isActive ? 'h-3.5 w-3.5 fill-current text-amber-500' : 'h-3.5 w-3.5'} />
            </button>
          );
        })}
        <button
          type="button"
          title="折叠分类栏"
          aria-label="折叠分类栏"
          onClick={toggleTypeBarCollapsed}
          className={[
            'flex shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200',
            compact ? 'h-6 w-5' : 'h-6.5 w-5.5',
          ].join(' ')}
        >
          <ChevronLeft className="h-3 w-3" />
        </button>
      </div>
    );
  };

  const renderPinboardNav = (compact = false) => (
    <nav className="shelf-scroll flex min-w-0 items-center gap-1 overflow-x-auto py-0.5">
      <button
        type="button"
        onClick={() => {
          setActivePinboardId(null);
          setSelectedIndex(0);
        }}
        className={[
          'shrink-0 rounded-xl font-semibold transition-all',
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
          activePinboardId === null
            ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
            : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/8',
        ].join(' ')}
      >
        {t('app.history')}
      </button>

      {pinboards.map((pb) => {
        const active = activePinboardId === pb.id;
        const isDropOver = dragOverBoardId === pb.id;
        return (
          <button
            key={pb.id}
            type="button"
            draggable
            title="右键编辑或删除 · 拖拽可调整顺序"
            onClick={() => {
              setActivePinboardId(pb.id);
              setSelectedIndex(0);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu(null);
              setPanelContextMenu(null);
              setBoardContextMenu({ x: e.clientX, y: e.clientY, board: pb });
            }}
            onDragStart={(e) => {
              setDraggingBoardId(pb.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData(DRAG_BOARD_MIME, String(pb.id));
            }}
            onDragEnd={() => {
              setDraggingBoardId(null);
              setDragOverBoardId(null);
            }}
            onDragOver={(e) => {
              if (draggingItemId === null && draggingBoardId === null) return;
              if (draggingBoardId === pb.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = draggingBoardId !== null ? 'move' : 'copy';
              setDragOverBoardId(pb.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverBoardId((prev) => (prev === pb.id ? null : prev));
              }
            }}
            onDrop={(e) => void handleDropOnPinboard(pb, e)}
            className={[
              'flex shrink-0 items-center gap-1.5 rounded-xl font-medium transition-all',
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              draggingBoardId === pb.id ? 'opacity-45' : '',
              isDropOver
                ? 'scale-105 bg-blue-500 text-white ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-zinc-900'
                : active
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                  : draggingItemId !== null
                    ? 'border border-dashed border-slate-400/50 text-slate-600 dark:text-slate-300'
                    : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/8',
            ].join(' ')}
          >
            <span
              style={{ backgroundColor: isDropOver ? '#FFFFFF' : pb.color }}
              className="h-2 w-2 rounded-full"
            />
            <span>{pb.name}</span>
            {pb.itemCount > 0 && <span className="text-[10px] opacity-65">{pb.itemCount}</span>}
          </button>
        );
      })}

      <div className="relative">
        <button
          type="button"
          title="新建固定看板"
          onClick={() => setAddingBoard((v) => !v)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-900/8 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>

        {addingBoard && (
          <form
            onSubmit={handleCreateBoard}
            className="animate-menu-pop fixed top-14 right-6 z-50 w-60 rounded-2xl border border-slate-900/10 bg-white/95 p-3 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/95"
          >
            <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              新建固定看板
            </div>
            <input
              autoFocus
              type="text"
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              placeholder="看板名称（如：常用命令）"
              className="mb-2.5 w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800 dark:text-white"
            />
            <div className="mb-3 flex items-center gap-2">
              {BOARD_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewBoardColor(c)}
                  style={{ backgroundColor: c }}
                  className={[
                    'h-5 w-5 rounded-full transition-transform',
                    newBoardColor === c
                      ? 'scale-115 ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-zinc-900'
                      : '',
                  ].join(' ')}
                />
              ))}
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setAddingBoard(false)}
                className="rounded-lg px-2.5 py-1 text-[11px] text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
              >
                创建
              </button>
            </div>
          </form>
        )}
      </div>
    </nav>
  );

  const renderPasteStackPill = (compact = false) => (
    <div className="relative flex shrink-0 items-center gap-1">
      <button
        type="button"
        title={
          stackItems.length > 0
            ? `打开独立连续粘贴队列窗口 (${stackItems.length} 条) · 也可拖拽卡片至此入队`
            : '打开独立连续粘贴队列窗口 / 开启自动收集，或拖拽卡片至此入队'
        }
        onClick={() => {
          if (inTauri) {
            void toggleStackWindow();
          } else {
            setStackOpen((v) => !v);
          }
        }}
        onDragOver={(e) => {
          if ((draggingItemIdRef.current ?? draggingItemId) === null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragOverStack(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDragOverStack(false);
          }
        }}
        onDrop={(e) => void handleDropOnStack(e)}
        className={[
          'relative flex shrink-0 items-center justify-center gap-1.5 rounded-xl transition-all',
          compact ? 'h-7' : 'h-8',
          compact && stackItems.length === 0 && draggingItemId === null && !stackAutoCollect
            ? 'w-7'
            : compact
              ? 'px-2 text-[10.5px] font-semibold'
              : 'px-2.5 text-[11px] font-semibold',
          dragOverStack
            ? 'scale-105 bg-emerald-500 text-white ring-2 ring-emerald-400'
            : draggingItemId !== null
              ? 'border border-dashed border-blue-400/70 bg-blue-500/10 text-blue-500 dark:text-blue-400'
              : stackItems.length > 0 || stackOpen
                ? 'bg-blue-500/15 text-blue-600 ring-1 ring-blue-500/35 dark:text-blue-400'
                : stackAutoCollect
                  ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/35 dark:text-emerald-400'
                  : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
        ].join(' ')}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        {draggingItemId !== null ? (
          <span>拖入队列</span>
        ) : stackItems.length > 0 ? (
          <span>{compact ? stackItems.length : `队列 (${stackItems.length})`}</span>
        ) : stackAutoCollect ? (
          <span>{compact ? '收集' : '自动收集'}</span>
        ) : !compact ? (
          <span className="hidden xl:inline">队列</span>
        ) : null}
        {stackAutoCollect && (
          <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
        )}
      </button>

      {!compact && stackItems.length > 0 && (
        <button
          type="button"
          title={`立即粘贴队列第 1 条 (${settings.pasteNextShortcut || 'Alt+Shift+V'})`}
          onClick={() => void handlePasteNextFromStack()}
          className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-blue-500 px-2.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>下一条</span>
        </button>
      )}

      {!inTauri && (
        <PasteStackPopover
          open={stackOpen}
          items={stackItems}
          autoCollect={stackAutoCollect}
          pasteNextShortcut={settings.pasteNextShortcut || 'Alt+Shift+V'}
          onClose={() => setStackOpen(false)}
          onToggleAutoCollect={() => {
            void stackSetAutoCollect(!stackAutoCollect).then((next) => {
              setStackAutoCollect(next.autoCollect);
              showToast(next.autoCollect ? '已开启自动收集：后续 Ctrl+C 将自动入队' : '已关闭自动收集');
            });
          }}
          onPasteNext={() => void handlePasteNextFromStack()}
          onPasteItemAt={(idx) => void handlePasteStackAt(idx)}
          onPasteMergedAll={() => void handlePasteMergedStack()}
          onRemoveAt={(idx) => void stackRemoveAt(idx).then((next) => setStackItems(next.items))}
          onReorder={(from, to) => void handleReorderStack(from, to)}
          onDropExternalCard={(e) => void handleDropOnStack(e)}
          onReverse={() => void handleReverseStack()}
          onClear={() => void handleClearStack()}
        />
      )}
    </div>
  );

  const renderScratchpadButton = (compact = false) => (
    <button
      type="button"
      title={
        scratchpadAutoCollect
          ? '临时收集箱笔记（自动摘录已开启）'
          : '打开临时收集箱笔记（Markdown 摘录与导出）'
      }
      onClick={() => void toggleScratchpadWindow()}
      className={[
        'relative flex shrink-0 items-center justify-center rounded-xl transition-colors',
        compact ? 'h-7 w-7' : 'h-8 w-8',
        scratchpadAutoCollect
          ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/35 dark:text-emerald-400'
          : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
      ].join(' ')}
    >
      <NotebookPen className="h-3.5 w-3.5" />
      {scratchpadAutoCollect && (
        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
      )}
    </button>
  );

  const renderPauseButton = (compact = false) => (
    <button
      type="button"
      title={settings.paused ? '已暂停监听，点击恢复' : '暂停剪贴板监听'}
      onClick={handleTogglePause}
      className={[
        'flex shrink-0 items-center justify-center rounded-xl transition-colors',
        compact ? 'h-7 w-7' : 'h-8 w-8',
        settings.paused
          ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/35'
          : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
      ].join(' ')}
    >
      {settings.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
    </button>
  );

  const t = useCallback(
    (key: Parameters<typeof translate>[1]) => translate(settings.language, key),
    [settings.language]
  );

  const handlePinItemToDesktop = async (itemId: number, asCapsule: boolean) => {
    try {
      await openPinCard(itemId, asCapsule);
      showToast(asCapsule ? t('ctx.pinCapsule') : t('ctx.pinCard'));
    } catch (err) {
      showToast(String(err));
    }
  };

  const renderQuickTools = (compact = false) => (
    <div className="flex shrink-0 items-center gap-1">
      {features.newCard && (
        <button
          type="button"
          title={t('app.newCard')}
          onClick={() => void openNewCardWindow(activePinboardId)}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 transition-colors hover:bg-blue-500/18 dark:bg-blue-500/15 dark:text-blue-400 dark:hover:bg-blue-500/24"
        >
          <FilePlus2 className="h-4 w-4" />
        </button>
      )}
      {features.pasteStack && renderPasteStackPill(compact)}
      {features.scratchpad && renderScratchpadButton(compact)}
      {renderPauseButton(compact)}
    </div>
  );

  const renderWindowControls = (compact = false) => (
    <div className="flex shrink-0 items-center gap-1">
      <LayoutSwitcherMenu
        currentMode={layoutMode}
        compact={compact}
        onSelect={(mode) => void handleSelectLayoutMode(mode)}
      />

      {/* Keep Open / Pin Window Toggle */}
      <button
        type="button"
        title={
          settings.keepOpen
            ? '已常驻钉住：点击外部窗口不隐藏（点击取消）'
            : '常驻钉住窗口（Keep Open）：开启后失焦不收起'
        }
        onClick={() => void handleToggleKeepOpen()}
        className={[
          'flex h-8 w-8 items-center justify-center rounded-xl transition-all',
          settings.keepOpen
            ? 'bg-amber-500/18 text-amber-500 ring-1 ring-amber-500/40'
            : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
        ].join(' ')}
      >
        <Pin
          className={[
            'h-3.5 w-3.5 transition-transform duration-150',
            settings.keepOpen ? 'rotate-0 fill-current' : '-rotate-45',
          ].join(' ')}
        />
      </button>

      <button
        type="button"
        title="偏好设置（主题 / 统计 / 智能规则 / 清理策略）"
        onClick={() => {
          if (inTauri) {
            void openSettings();
          } else {
            setSettingsOpen(true);
          }
        }}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
      >
        <Settings className="h-4 w-4" />
      </button>
    </div>
  );

  const renderActionControls = (compact = false) => (
    <div className="flex shrink-0 items-center gap-1">
      {renderQuickTools(compact)}
      <span className="mx-0.5 h-4 w-px bg-slate-900/10 dark:bg-white/12" />
      {renderWindowControls(compact)}
    </div>
  );

  const renderImageFilterBar = (compact = false) => {
    if (activeType !== 'image' && !similarSourceItem) return null;
    return (
      <div
        className={[
          'shelf-scroll flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-900/8 bg-slate-900/[0.025] dark:border-white/10 dark:bg-white/[0.03]',
          compact ? 'px-2.5 py-1.5' : 'px-4 py-1.5',
        ].join(' ')}
      >
        {similarSourceItem ? (
          <div className="flex w-full items-center justify-between gap-2 text-[11px]">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                视觉相似图片（共 {items.length} 张 · 源自 {similarSourceItem.sourceApp}）
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setSimilarSourceItem(null);
                setSelectedIndex(0);
              }}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-300"
            >
              <X className="h-3 w-3" />
              退出相似搜索
            </button>
          </div>
        ) : (
          <>
            {/* Dominant Color Swatch Filter */}
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="text-[10.5px] font-medium text-slate-400">色系</span>
              <button
                type="button"
                title="全部颜色"
                onClick={() => {
                  setImageColor('all');
                  setSelectedIndex(0);
                }}
                className={[
                  'rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                  imageColor === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
                ].join(' ')}
              >
                全部
              </button>
              {IMAGE_COLOR_BUCKETS.slice(1).map((c) => {
                const active = imageColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      setImageColor(active ? 'all' : c.id);
                      setSelectedIndex(0);
                    }}
                    style={{ backgroundColor: c.swatch }}
                    className={[
                      'h-4 w-4 shrink-0 rounded-full transition-transform',
                      active
                        ? 'scale-115 ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900'
                        : 'opacity-80 hover:scale-110 hover:opacity-100',
                    ].join(' ')}
                  />
                );
              })}
            </div>

            {/* Aspect Ratio Filter */}
            <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.06]">
              {IMAGE_ASPECT_FILTERS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setImageAspect(a.id);
                    setSelectedIndex(0);
                  }}
                  className={[
                    'rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                    imageAspect === a.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                  ].join(' ')}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderVerticalCardList = (variant: 'drawer' | 'row') => (
    <div
      ref={vShelfRef}
      onWheel={(e) => {
        handleCtrlWheelWidthAdjust(e);
      }}
      onScroll={handleVerticalScroll}
      role="listbox"
      aria-label="剪贴板历史列表"
      className={[
        'shelf-scroll-y relative flex-1 overflow-y-auto overflow-x-hidden',
        variant === 'drawer' ? 'px-3 py-2' : 'px-2 py-2',
      ].join(' ')}
    >
      {!panelVisible ? null : initialLoading && items.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-xl border border-slate-900/6 bg-slate-900/[0.04] dark:border-white/8 dark:bg-white/[0.05]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-4 text-center text-slate-400 dark:text-slate-500">
          <p className="text-xs font-medium">
            {debouncedQuery.trim() || activeType !== 'all' || activePinboardId !== null
              ? '没有匹配的剪贴板记录'
              : '暂无剪贴板记录'}
          </p>
          <p className="text-[11px]">复制文本、代码、图片或文件后将自动出现在这里</p>
        </div>
      ) : (
        <div style={{ height: `${vTotalHeight}px` }} className="relative w-full">
          {visibleVerticalCards.map((item, offset) => {
            const index = vStartIdx + offset;
            return (
              <div
                key={item.id}
                style={{
                  transform: `translate3d(0, ${index * rowStride}px, 0)`,
                }}
                className="absolute inset-x-0 top-0 will-change-transform"
              >
                <ClipboardCard
                  item={item}
                  index={index}
                  variant={variant}
                  cardHeight={rowHeight}
                  colorMode={settings.cardColorMode || 'app'}
                  language={settings.language}
                  renderMarkdown={
                    item.contentType === 'text' &&
                    settings.markdownPreviewEnabled !== false &&
                    (cardViewOverrides[item.id] ?? settings.cardMarkdownMode ?? 'source') ===
                      'markdown'
                  }
                  searchQuery={query}
                  selected={index === selectedIndex}
                  multiSelected={selectedIds.includes(item.id)}
                  inStackIndex={stackIds.indexOf(item.id)}
                  pinboards={pinboards}
                  isDragging={draggingItemId === item.id || ctrlPinDragItemId === item.id}
                  dropIndicator={dropTarget?.itemId === item.id ? dropTarget.position : null}
                  canReorder={true}
                  onSelect={(e) => handleCardSelect(index, item, e)}
                  onPaste={(plain) => void handlePaste(item, plain)}
                  onQuickLook={() => handleOpenQuickLook(item)}
                  onDelete={() => void handleDelete(item.id)}
                  onEditTitle={() =>
                    setEditingItem({
                      id: item.id,
                      alias: item.alias ?? '',
                      textContent: item.textContent,
                      isImage: item.contentType === 'image',
                    })
                  }
                  onToggleFavorite={() => void handleToggleFavorite(item.id)}
                  onTogglePinboard={(pid) => void handleTogglePinboard(item.id, pid)}
                  onToggleStack={features.pasteStack ? () => void handleToggleStack(item) : undefined}
                  onDragStartCard={(e) => handleCardDragStart(item, e)}
                  onDragEndCard={handleCardDragEnd}
                  onDragOverCard={(e) => handleDragOverCard(item, e)}
                  onDragLeaveCard={() =>
                    setDropTarget((prev) => (prev?.itemId === item.id ? null : prev))
                  }
                  onDropOnCard={(e) => void handleDropOnCard(item, e)}
                  onCtrlPinDragStart={features.pinCards ? handleCtrlPinDragStart : undefined}
                  onContextMenuCard={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPanelContextMenu(null);
                    setSelectedIndex(index);
                    setContextMenu({ x: e.clientX, y: e.clientY, item });
                  }}
                />
              </div>
            );
          })}
        </div>
      )}
      {scrollTop > 320 && (
        <button
          type="button"
          onClick={() => {
            vShelfRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            setSelectedIndex(0);
          }}
          className="animate-menu-pop sticky right-3 bottom-3 z-30 float-right inline-flex items-center gap-1.5 rounded-full border border-slate-900/12 bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-lg backdrop-blur-xl transition-all hover:bg-blue-500 hover:text-white dark:border-white/15 dark:bg-zinc-900/92 dark:text-slate-200 dark:hover:bg-blue-500"
        >
          <ArrowUpToLine className="h-3.5 w-3.5" />
          {settings.language === 'en-US' ? 'Back to Top' : '回到顶部'}
        </button>
      )}
    </div>
  );

  const handleStartWindowDrag = useCallback(
    (e: React.MouseEvent) => {
      if (!inTauri || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, input, textarea, select, a')) return;
      void getCurrentWindow().startDragging();
    },
    [inTauri]
  );

  const previewDimensionsStyle = useMemo((): React.CSSProperties => {
    if (inTauri) return {};
    switch (layoutMode) {
      case 'side-right':
      case 'side-left':
        return { width: `${settings.sideDrawerWidth || 396}px`, height: '100%' };
      case 'center-spotlight':
        return { width: '780px', height: '500px' };
      case 'cursor-popover':
        return { width: '340px', height: '420px' };
      default:
        return {
          width: `${settings.shelfWidthPercent || 100}%`,
          height: `${settings.shelfHeight || 340}px`,
        };
    }
  }, [inTauri, layoutMode, settings.sideDrawerWidth, settings.shelfWidthPercent, settings.shelfHeight]);

  const panelBorderClasses = useMemo(() => {
    switch (layoutMode) {
      case 'top':
        return 'border-b';
      case 'side-right':
        return 'border-l';
      case 'side-left':
        return 'border-r';
      case 'center-spotlight':
      case 'cursor-popover':
        return inTauri ? 'rounded-lg border' : 'rounded-2xl border shadow-2xl';
      default:
        return 'border-t';
    }
  }, [inTauri, layoutMode]);

  const shelfContent = (
    <div
      ref={panelRef}
      onContextMenu={(e) => {
        if (e.defaultPrevented) return;
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            'input, textarea, select, [contenteditable="true"], [data-context-menu-ignore]'
          )
        ) {
          return;
        }
        e.preventDefault();
        setContextMenu(null);
        setBoardContextMenu(null);
        setPanelContextMenu({ x: e.clientX, y: e.clientY });
      }}
      style={{
        backgroundColor: 'var(--shelf-bg)',
        borderColor: 'var(--shelf-border)',
        opacity: panelVisible ? 1 : 0,
        ...previewDimensionsStyle,
      }}
      className={[
        'relative flex flex-col overflow-hidden',
        inTauri ? 'h-screen w-screen' : 'max-h-full max-w-full backdrop-blur-2xl',
        panelBorderClasses,
      ].join(' ')}
    >
      {/* Edge Drag Handles for live resizing */}
      {!settings.cardWidthLocked && layoutMode === 'bottom' && (
        <div
          title="拖拽边缘可自由调整面板高度"
          onMouseDown={(e) => handleStartShelfHeightResize('up', e)}
          className="group/resize absolute inset-x-0 top-0 z-30 flex h-2 cursor-ns-resize items-center justify-center"
        >
          <span className="h-1 w-10 rounded-full bg-slate-400/0 transition-colors group-hover/resize:bg-blue-500/70" />
        </div>
      )}
      {!settings.cardWidthLocked && layoutMode === 'top' && (
        <div
          title="拖拽边缘可自由调整面板高度"
          onMouseDown={(e) => handleStartShelfHeightResize('down', e)}
          className="group/resize absolute inset-x-0 bottom-0 z-30 flex h-2 cursor-ns-resize items-center justify-center"
        >
          <span className="h-1 w-10 rounded-full bg-slate-400/0 transition-colors group-hover/resize:bg-blue-500/70" />
        </div>
      )}
      {!settings.cardWidthLocked && layoutMode === 'side-right' && (
        <div
          title="拖拽左边缘可调整抽屉宽度"
          onMouseDown={(e) => handleStartSideWidthResize('left', e)}
          className="group/resize absolute inset-y-0 left-0 z-30 flex w-2 cursor-ew-resize items-center justify-center"
        >
          <span className="h-10 w-1 rounded-full bg-slate-400/0 transition-colors group-hover/resize:bg-blue-500/70" />
        </div>
      )}
      {!settings.cardWidthLocked && layoutMode === 'side-left' && (
        <div
          title="拖拽右边缘可调整抽屉宽度"
          onMouseDown={(e) => handleStartSideWidthResize('right', e)}
          className="group/resize absolute inset-y-0 right-0 z-30 flex w-2 cursor-ew-resize items-center justify-center"
        >
          <span className="h-10 w-1 rounded-full bg-slate-400/0 transition-colors group-hover/resize:bg-blue-500/70" />
        </div>
      )}

      {/* Restrained update notification banner across all 6 layouts */}
      {availableUpdate?.status === 'update-available' && availableUpdate.latestVersion && (
        <div className="mx-3 mt-2 mb-0.5 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-[11.5px] text-sky-800 backdrop-blur-xl dark:border-sky-400/25 dark:bg-sky-500/15 dark:text-sky-100">
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-500 dark:text-sky-300" />
            <span className="truncate font-medium">
              {settings.language === 'en-US'
                ? `New version v${availableUpdate.latestVersion} available`
                : `发现新版本 v${availableUpdate.latestVersion}`}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const url = availableUpdate.releaseUrl || 'https://github.com/Muyky/LikePaste/releases';
                void openExternalUrl(url).catch(() => {
                  window.open(url, '_blank', 'noopener,noreferrer');
                });
              }}
              className="rounded-lg bg-sky-500/90 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-sky-500"
            >
              查看更新
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem('likepaste.skippedUpdateVersion', availableUpdate.latestVersion || '');
                  localStorage.removeItem('likepaste.cachedUpdateInfo');
                } catch {
                  // ignore storage errors
                }
                setAvailableUpdate(null);
              }}
              className="rounded-lg border border-sky-500/25 bg-white/50 px-2 py-0.5 text-[11px] font-medium text-sky-700 transition-colors hover:bg-white/80 dark:border-white/15 dark:bg-white/10 dark:text-sky-100 dark:hover:bg-white/20"
            >
              跳过此版本
            </button>
            <button
              type="button"
              title="关闭"
              onClick={() => setAvailableUpdate(null)}
              className="rounded-md p-0.5 text-sky-600/80 transition-colors hover:bg-sky-500/15 hover:text-sky-800 dark:text-sky-200/80 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* MODE 1: Bottom / Top Horizontal Card Shelf */}
      {isHorizontal && (
        <>
          <header className="flex h-[52px] shrink-0 items-center justify-between gap-3 px-4">
            <div className="flex items-center gap-2">
              {renderSearchBox(false)}
              {renderTypeFilters(false)}
            </div>
            {renderPinboardNav(false)}
            {renderActionControls(false)}
          </header>

          {renderImageFilterBar(false)}

          <main
            ref={shelfRef}
            onWheel={handleShelfWheel}
            onScroll={handleShelfScroll}
            role="listbox"
            aria-label="剪贴板历史卡片流"
            className={[
              'shelf-scroll relative flex-1 overflow-x-auto overflow-y-hidden px-4 pt-2',
              settings.noviceMode !== false ? 'pb-2' : 'pb-3',
            ].join(' ')}
          >
            {!panelVisible ? null : initialLoading && items.length === 0 ? (
              <div className="flex h-full items-center gap-3.5 overflow-hidden">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{ width: `${settings.cardWidth || 252}px` }}
                    className="h-full shrink-0 animate-pulse rounded-2xl border border-slate-900/6 bg-slate-900/[0.04] dark:border-white/8 dark:bg-white/[0.05]"
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-center text-slate-400 dark:text-slate-500">
                <p className="text-sm font-medium">
                  {debouncedQuery.trim() || activeType !== 'all' || activePinboardId !== null
                    ? '没有匹配的剪贴板记录'
                    : '暂无剪贴板记录'}
                </p>
                <p className="text-xs">复制任意文本、代码、图片、链接、颜色或文件，将自动出现在这里</p>
              </div>
            ) : (
              <div style={{ width: `${totalWidth}px` }} className="relative h-full">
                {visibleCards.map((item, offset) => {
                  const index = startIdx + offset;
                  return (
                    <div
                      key={item.id}
                      style={{
                        transform: `translate3d(${index * cardStride}px, 0, 0)`,
                      }}
                      className="absolute inset-y-0.5 left-0 will-change-transform"
                    >
                      <ClipboardCard
                        item={item}
                        index={index}
                        variant="card"
                        cardWidth={cardWidth}
                        colorMode={settings.cardColorMode || 'app'}
                        language={settings.language}
                        renderMarkdown={
                          item.contentType === 'text' &&
                          settings.markdownPreviewEnabled !== false &&
                          (cardViewOverrides[item.id] ?? settings.cardMarkdownMode ?? 'source') ===
                            'markdown'
                        }
                        searchQuery={query}
                        selected={index === selectedIndex}
                        multiSelected={selectedIds.includes(item.id)}
                        inStackIndex={stackIds.indexOf(item.id)}
                        pinboards={pinboards}
                        isDragging={draggingItemId === item.id || ctrlPinDragItemId === item.id}
                        dropIndicator={dropTarget?.itemId === item.id ? dropTarget.position : null}
                        canReorder={true}
                        onSelect={(e) => handleCardSelect(index, item, e)}
                        onPaste={(plain) => void handlePaste(item, plain)}
                        onQuickLook={() => handleOpenQuickLook(item)}
                        onDelete={() => void handleDelete(item.id)}
                        onEditTitle={() =>
                          setEditingItem({
                            id: item.id,
                            alias: item.alias ?? '',
                            textContent: item.textContent,
                            isImage: item.contentType === 'image',
                          })
                        }
                        onToggleFavorite={() => void handleToggleFavorite(item.id)}
                        onTogglePinboard={(pid) => void handleTogglePinboard(item.id, pid)}
                        onToggleStack={features.pasteStack ? () => void handleToggleStack(item) : undefined}
                        onDragStartCard={(e) => handleCardDragStart(item, e)}
                        onDragEndCard={handleCardDragEnd}
                        onDragOverCard={(e) => handleDragOverCard(item, e)}
                        onDragLeaveCard={() =>
                          setDropTarget((prev) => (prev?.itemId === item.id ? null : prev))
                        }
                        onDropOnCard={(e) => void handleDropOnCard(item, e)}
                        onCtrlPinDragStart={features.pinCards ? handleCtrlPinDragStart : undefined}
                        onContextMenuCard={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setPanelContextMenu(null);
                          setSelectedIndex(index);
                          setContextMenu({ x: e.clientX, y: e.clientY, item });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </main>

          {scrollLeft > Math.max(cardStride * 2.5, 560) && (
            <button
              type="button"
              onClick={() => {
                shelfRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                setSelectedIndex(0);
              }}
              className="animate-menu-pop fixed bottom-8 left-4 z-30 inline-flex items-center gap-1.5 rounded-full border border-slate-900/12 bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-lg backdrop-blur-xl transition-all hover:bg-blue-500 hover:text-white dark:border-white/15 dark:bg-zinc-900/92 dark:text-slate-200 dark:hover:bg-blue-500"
            >
              <ArrowLeftToLine className="h-3.5 w-3.5" />
              {settings.language === 'en-US' ? 'Back to Start' : '回到开头'}
            </button>
          )}

          {settings.noviceMode !== false && (
            <footer className="flex h-[24px] shrink-0 items-center justify-between px-4 text-[10.5px] text-slate-400 dark:text-slate-500">
              <div className="flex items-center gap-3">
                <span>{settings.language === 'en-US' ? '← → Select' : '← → 选择'}</span>
                <span>{settings.language === 'en-US' ? 'Enter Paste' : 'Enter 粘贴'}</span>
                <span>
                  {`${settings.plainTextShortcut || 'Shift+Enter'} ${
                    settings.language === 'en-US' ? 'Plain' : '纯文本'
                  }`}
                </span>
                <span>
                  {`${settings.quickLookShortcut || 'Space'} ${
                    settings.language === 'en-US' ? 'Preview' : '预览'
                  }`}
                </span>
                <span>{settings.language === 'en-US' ? 'Q Stack' : 'Q 队列'}</span>
                <span>{settings.language === 'en-US' ? 'Ctrl+L Layout' : 'Ctrl+L 切换模式'}</span>
                <button
                  type="button"
                  onClick={() => setCheatsheetOpen(true)}
                  className="rounded px-1 py-0.5 text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-blue-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-blue-400"
                >
                  {settings.language === 'en-US' ? 'Ctrl+/ Keys' : 'Ctrl+/ 速查'}
                </button>
                <span className="hidden xl:inline">
                  {settings.language === 'en-US'
                    ? 'Drag cards to reorder or pin to board'
                    : '拖拽卡片可交换位置或归类看板'}
                </span>
              </div>
              <div>
                {settings.language === 'en-US'
                  ? `Loaded ${items.length} · Rendered ${visibleCards.length}`
                  : `已加载 ${items.length} 条 · DOM 仅渲染 ${visibleCards.length} 张`}
              </div>
            </footer>
          )}
        </>
      )}

      {/* MODE 2: Side Drawer (Right / Left) */}
      {isDrawerLayout && (
        <>
          <header className="shrink-0 space-y-2 border-b border-slate-900/8 px-3 pt-2.5 pb-2 dark:border-white/10">
            <div className="flex items-center gap-2">
              {renderSearchBox(true)}
              {renderWindowControls(true)}
            </div>
            <div className="flex items-center justify-between gap-2">
              {renderPinboardNav(true)}
            </div>
            <div className="flex items-center justify-between gap-2">
              {renderTypeFilters(true)}
              {renderQuickTools(true)}
            </div>
          </header>

          {renderImageFilterBar(true)}

          {renderVerticalCardList('drawer')}

          {settings.noviceMode !== false && (
            <footer className="flex h-[24px] shrink-0 items-center justify-between border-t border-slate-900/8 px-3 text-[10px] text-slate-400 dark:border-white/10 dark:text-slate-500">
              <span>↑ ↓ 选择 · Enter 粘贴 · Ctrl+L 切换</span>
              <span>{items.length} 条</span>
            </footer>
          )}
        </>
      )}

      {/* MODE 3: Center Spotlight Dual-Pane */}
      {layoutMode === 'center-spotlight' && (
        <>
          <header
            onMouseDown={handleStartWindowDrag}
            className="flex h-[48px] shrink-0 cursor-move items-center justify-between gap-2.5 border-b border-slate-900/8 px-3.5 dark:border-white/10"
          >
            {renderSearchBox(true)}
            {renderActionControls(true)}
          </header>

          <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-slate-900/8 px-3.5 dark:border-white/10">
            <div className="min-w-0 flex-1">{renderPinboardNav(true)}</div>
            {renderTypeFilters(true)}
          </div>

          {renderImageFilterBar(true)}

          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Left High-Density Compact List */}
            <div
              style={{ width: `${clampSpotlightListWidth(settings.cardWidth)}px` }}
              className="flex shrink-0 flex-col border-r border-slate-900/8 dark:border-white/10"
            >
              {renderVerticalCardList('row')}
            </div>

            {/* Right Real-time Rich Preview */}
            {panelVisible && (
            <SpotlightPreviewPane
              item={selectedItem}
              searchQuery={query}
              colorMode={settings.cardColorMode || 'app'}
              language={settings.language}
              markdownPreviewEnabled={features.markdownPreview}
              wysiwygMarkdownEnabled={features.wysiwygMarkdown}
              pinCardsEnabled={features.pinCards}
              imageEditorEnabled={features.imageEditor}
              pinboards={pinboards}
              inStackIndex={selectedItem ? stackIds.indexOf(selectedItem.id) : -1}
              onPaste={(plain) => selectedItem && void handlePaste(selectedItem, plain)}
              onCopyOnly={() => selectedItem && void handlePaste(selectedItem, false, false)}
              onQuickLook={() => selectedItem && handleOpenQuickLook(selectedItem)}
              onEdit={() =>
                selectedItem &&
                setEditingItem({
                  id: selectedItem.id,
                  alias: selectedItem.alias || '',
                  textContent: selectedItem.textContent,
                  isImage: selectedItem.contentType === 'image',
                })
              }
              onInlineSave={handleSpotlightInlineSave}
              onOpenUrl={() => selectedItem && void openExternalUrl(selectedItem.textContent)}
              onRevealFile={() => selectedItem && void revealInExplorer(selectedItem.textContent)}
              onToggleStack={
                features.pasteStack ? () => selectedItem && void handleToggleStack(selectedItem) : undefined
              }
              onToggleFavorite={() => selectedItem && void handleToggleFavorite(selectedItem.id)}
              onTogglePinboard={(pid) =>
                selectedItem && void handleTogglePinboard(selectedItem.id, pid)
              }
              onShowQr={
                features.qrCode ? () => selectedItem && setQrText(selectedItem.textContent) : undefined
              }
              onRunOcr={
                features.ocr ? () => selectedItem && void handleRunOcr(selectedItem) : undefined
              }
              onFindSimilarImages={
                features.similarImageSearch
                  ? () => selectedItem && handleFindSimilarImages(selectedItem)
                  : undefined
              }
              onPasteOcrText={(txt) =>
                selectedItem &&
                void handlePaste({ ...selectedItem, contentType: 'text', textContent: txt }, true, true)
              }
              onDelete={() => selectedItem && void handleDelete(selectedItem.id)}
            />
            )}
          </div>

          {settings.noviceMode !== false && (
            <footer className="flex h-[24px] shrink-0 items-center justify-between border-t border-slate-900/8 px-3.5 text-[10px] text-slate-400 dark:border-white/10 dark:text-slate-500">
              <div className="flex items-center gap-2">
                <span>↑ ↓ 极速切换 · Enter 粘贴 · Tab 切看板 · Space 独立大窗 · Ctrl+L 切换布局</span>
                <button
                  type="button"
                  onClick={() => setCheatsheetOpen(true)}
                  className="rounded px-1 py-0.5 text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-blue-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-blue-400"
                >
                  {settings.language === 'en-US' ? 'Ctrl+/ Keys' : 'Ctrl+/ 速查'}
                </button>
              </div>
              <span>{items.length} 条</span>
            </footer>
          )}
        </>
      )}

      {/* MODE 4: Cursor Popover (Compact Near-Cursor Window) */}
      {layoutMode === 'cursor-popover' && (
        <>
          <header
            onMouseDown={handleStartWindowDrag}
            className="shrink-0 cursor-move space-y-1.5 border-b border-slate-900/8 px-2.5 pt-1.5 pb-2 dark:border-white/10"
          >
            {/* Subtle drag handle bar */}
            <div
              title="按住拖动浮窗位置"
              className="mx-auto mb-0.5 h-1 w-9 rounded-full bg-slate-900/18 transition-colors hover:bg-slate-900/35 dark:bg-white/20 dark:hover:bg-white/40"
            />
            <div className="flex items-center gap-1.5">
              {renderSearchBox(true)}
              {renderWindowControls(true)}
            </div>
            <div className="flex items-center justify-between gap-1.5">
              <div className="min-w-0 flex-1">{renderPinboardNav(true)}</div>
              {renderQuickTools(true)}
            </div>
            <div className="flex items-center">
              {renderTypeFilters(true)}
            </div>
          </header>

          {renderImageFilterBar(true)}

          {renderVerticalCardList('row')}

          {settings.noviceMode !== false ? (
            <footer className="relative flex h-[24px] shrink-0 items-center justify-between border-t border-slate-900/8 px-2.5 pr-5 text-[10px] text-slate-400 dark:border-white/10 dark:text-slate-500">
              <span>↑ ↓ 选择 · Enter 粘贴 · Ctrl+L 切换</span>
              <span>{items.length} 条</span>
              {!settings.cardWidthLocked && (
                <div
                  onMouseDown={handleStartPopoverResize}
                  title="按住拖动调整就近浮窗尺寸"
                  className="group absolute right-0 bottom-0 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1"
                >
                  <svg
                    className="h-2.5 w-2.5 text-slate-400/70 transition-colors group-hover:text-blue-500 dark:text-slate-500 dark:group-hover:text-blue-400"
                    viewBox="0 0 10 10"
                    fill="none"
                  >
                    <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </div>
              )}
            </footer>
          ) : (
            !settings.cardWidthLocked && (
              <div
                onMouseDown={handleStartPopoverResize}
                title="按住拖动调整就近浮窗尺寸"
                className="group absolute right-0 bottom-0 z-30 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1"
              >
                <svg
                  className="h-2.5 w-2.5 text-slate-400/60 transition-colors group-hover:text-blue-500 dark:text-slate-500 dark:group-hover:text-blue-400"
                  viewBox="0 0 10 10"
                  fill="none"
                >
                  <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </div>
            )
          )}
        </>
      )}

      {/* Floating Multi-Select Batch Action Bar */}
      {selectedIds.length > 0 && (() => {
        const isNarrowLayout =
          settings.layoutMode === 'side-left' ||
          settings.layoutMode === 'side-right' ||
          settings.layoutMode === 'cursor-popover';
        const isEn = settings.language === 'en-US';
        const btnCls = isNarrowLayout
          ? 'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium'
          : 'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1 font-medium';

        const countBadge = (
          <span className="shrink-0 whitespace-nowrap rounded-lg bg-blue-500 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
            {isEn ? `${selectedIds.length} Selected` : `已选 ${selectedIds.length} 项`}
          </span>
        );

        const stackBtn = features.pasteStack ? (
          <button
            type="button"
            onClick={() => void handleBatchPushStack()}
            className={`${btnCls} text-slate-700 hover:bg-blue-500/12 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            加入队列
          </button>
        ) : null;

        const mergeControl = (
          <div className="relative flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => void handleBatchMergePaste()}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-slate-700 hover:bg-blue-500/12 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400 ${
                isNarrowLayout ? 'rounded-l-lg px-2 py-1 text-[11px]' : 'rounded-l-xl px-2.5 py-1'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5 shrink-0" />
              合并粘贴
            </button>
            <button
              type="button"
              title="选择合并分隔符"
              onClick={() => setMergeMenuOpen((v) => !v)}
              className={`shrink-0 border-l border-slate-900/10 px-1.5 py-1 text-[10px] font-medium text-slate-500 hover:bg-blue-500/12 hover:text-blue-600 dark:border-white/10 dark:text-slate-400 ${
                isNarrowLayout ? 'rounded-r-lg' : 'rounded-r-xl'
              }`}
            >
              ▾
            </button>
            {mergeMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={[
                  'animate-menu-pop z-50 max-h-[min(240px,calc(100vh-110px))] overflow-y-auto rounded-xl border border-slate-900/12 bg-white/96 p-2 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/96',
                  isNarrowLayout
                    ? 'fixed right-2.5 bottom-24 left-2.5'
                    : 'absolute bottom-10 left-0 w-56 max-w-[calc(100vw-24px)]',
                ].join(' ')}
              >
                <div className="mb-1.5 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  合并分隔符（按选择顺序）
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {MERGE_SEPARATOR_PRESETS.map((p) => {
                    const active = mergeSeparator === p.value;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setMergeSeparator(p.value);
                          void handleBatchMergePaste(p.value, true);
                        }}
                        className={[
                          'rounded-lg px-2 py-1 text-left text-[11px] transition-colors',
                          active
                            ? 'bg-blue-500 font-semibold text-white'
                            : 'bg-slate-900/5 text-slate-700 hover:bg-blue-500/15 hover:text-blue-600 dark:bg-white/6 dark:text-slate-200',
                        ].join(' ')}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center gap-1 border-t border-slate-900/8 pt-2 dark:border-white/10">
                  <input
                    type="text"
                    value={mergeCustomInput}
                    onChange={(e) => setMergeCustomInput(e.target.value)}
                    placeholder="自定义分隔符 (支持 \n \t)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-900/12 bg-white px-2 py-1 text-[11px] outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const sep = decodeEscapeSequences(mergeCustomInput);
                      setMergeSeparator(sep);
                      void handleBatchMergePaste(sep, true);
                    }}
                    className="shrink-0 rounded-lg bg-blue-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
                  >
                    粘贴
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleBatchMergePaste(mergeSeparator, false)}
                  className="mt-1.5 w-full rounded-lg bg-slate-900/5 py-1 text-center text-[10.5px] font-medium text-slate-600 hover:bg-slate-900/10 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/12"
                >
                  仅合并复制到剪贴板（不自动粘贴）
                </button>
              </div>
            )}
          </div>
        );

        const scratchpadBtn = features.scratchpad ? (
          <button
            type="button"
            onClick={async () => {
              const picked = selectedIds
                .map((id) => items.find((it) => it.id === id))
                .filter((it): it is ClipboardItem => it !== undefined);
              if (picked.length === 0) return;
              await appendBatchToScratchpad(picked);
              setSelectedIds([]);
              showToast(`已将 ${picked.length} 项摘录到临时收集箱`);
            }}
            className={`${btnCls} text-slate-700 hover:bg-emerald-500/12 hover:text-emerald-600 dark:text-slate-200 dark:hover:text-emerald-400`}
          >
            <NotebookPen className="h-3.5 w-3.5 shrink-0" />
            摘录笔记
          </button>
        ) : null;

        const pinboardControl = pinboards.length > 0 && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setBatchPinMenuOpen((v) => !v)}
              className={`${btnCls} text-slate-700 hover:bg-amber-500/12 hover:text-amber-600 dark:text-slate-200 dark:hover:text-amber-400`}
            >
              <FolderKanban className="h-3.5 w-3.5 shrink-0" />
              归类看板
            </button>
            {batchPinMenuOpen && (
              <div
                className={[
                  'animate-menu-pop z-50 max-h-[min(220px,calc(100vh-110px))] w-40 overflow-y-auto rounded-xl border border-slate-900/12 bg-white/96 p-1 shadow-xl backdrop-blur-xl dark:border-white/14 dark:bg-zinc-900/96',
                  isNarrowLayout ? 'fixed right-2.5 bottom-24' : 'absolute bottom-9 left-0',
                ].join(' ')}
              >
                {pinboards.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => void handleBatchAssignPinboard(pb.id)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] hover:bg-slate-900/6 dark:hover:bg-white/10"
                  >
                    <span
                      style={{ backgroundColor: pb.color }}
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                    />
                    <span className="truncate">{pb.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );

        const deleteBtn = (
          <button
            type="button"
            onClick={() => {
              if (!confirmBatchDelete) {
                setConfirmBatchDelete(true);
                window.setTimeout(() => setConfirmBatchDelete(false), 3000);
                return;
              }
              setConfirmBatchDelete(false);
              void handleBatchDelete();
            }}
            className={[
              `${btnCls} transition-colors`,
              confirmBatchDelete
                ? 'bg-red-500 text-white shadow-xs hover:bg-red-600'
                : 'text-red-500 hover:bg-red-500/12',
            ].join(' ')}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            {confirmBatchDelete ? '确认删除' : '删除'}
          </button>
        );

        const closeBtn = (
          <button
            type="button"
            title="取消多选 (Esc)"
            onClick={() => {
              setSelectedIds([]);
              setBatchPinMenuOpen(false);
              setMergeMenuOpen(false);
            }}
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        );

        if (isNarrowLayout) {
          return (
            <div className="animate-menu-pop fixed right-2.5 bottom-3 left-2.5 z-40 flex flex-col gap-1.5 rounded-2xl border border-blue-500/30 bg-white/96 p-2 text-xs shadow-2xl backdrop-blur-2xl dark:bg-zinc-900/96">
              <div className="flex items-center justify-between gap-1.5">
                {countBadge}
                <div className="flex items-center gap-1">
                  {deleteBtn}
                  {closeBtn}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {stackBtn}
                {mergeControl}
                {scratchpadBtn}
                {pinboardControl}
              </div>
            </div>
          );
        }

        return (
          <div className="animate-menu-pop fixed bottom-5 left-1/2 z-40 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-blue-500/30 bg-white/95 px-2.5 py-1.5 text-xs shadow-2xl backdrop-blur-2xl dark:bg-zinc-900/95">
            {countBadge}
            {stackBtn}
            {mergeControl}
            {scratchpadBtn}
            {pinboardControl}
            {deleteBtn}
            {closeBtn}
          </div>
        );
      })()}

      {/* Pending Delete Confirmation Pill (Batch or Rapid-Delete Streak) */}
      {pendingDeleteConfirm && (
        <div className="animate-menu-pop fixed bottom-10 left-1/2 z-50 flex max-w-[calc(100vw-20px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-red-500/35 bg-white/96 px-3.5 py-2 text-xs shadow-2xl backdrop-blur-2xl dark:bg-zinc-900/96">
          <Trash2 className="h-3.5 w-3.5 shrink-0 text-red-500" />
          <span className="font-medium text-slate-800 dark:text-slate-100">
            {pendingDeleteConfirm.reason === 'batch'
              ? settings.language === 'en-US'
                ? `Delete ${pendingDeleteConfirm.ids.length} selected items?`
                : `确认删除已选的 ${pendingDeleteConfirm.ids.length} 条记录？`
              : settings.language === 'en-US'
                ? 'Rapid delete guard: delete this item?'
                : '连续删除保护：确认删除此条记录？'}
          </span>
          <button
            type="button"
            onClick={() => void confirmPendingDelete()}
            className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-red-600"
          >
            {settings.language === 'en-US' ? 'Delete' : '确认删除'}
          </button>
          <button
            type="button"
            onClick={cancelPendingDelete}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
          >
            {settings.language === 'en-US' ? 'Cancel' : '取消'}
          </button>
        </div>
      )}

      {/* Floating Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-9 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md dark:bg-white/90 dark:text-slate-900">
          <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
          {toast}
        </div>
      )}

      {/* Pinboard Right-click Menu */}
      {boardContextMenu && (
        <div
          onClick={() => setBoardContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setBoardContextMenu(null);
          }}
          className="fixed inset-0 z-50"
        >
          <div
            style={{
              left: Math.max(8, Math.min(boardContextMenu.x, window.innerWidth - 188)),
              top: Math.max(8, Math.min(boardContextMenu.y, window.innerHeight - 160)),
              width: 180,
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-slate-900/12 bg-white/95 p-1.5 text-xs text-slate-700 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/95 dark:text-slate-200"
          >
            <button
              type="button"
              onClick={() => {
                setEditingBoard({
                  id: boardContextMenu.board.id,
                  name: boardContextMenu.board.name,
                  color: boardContextMenu.board.color,
                });
                setBoardContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-blue-500 hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              编辑名称与颜色
            </button>

            <button
              type="button"
              disabled={pinboards.findIndex((b) => b.id === boardContextMenu.board.id) <= 0}
              onClick={() => void handleMoveBoard(boardContextMenu.board.id, -1)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              向左移动
            </button>

            <button
              type="button"
              disabled={
                pinboards.findIndex((b) => b.id === boardContextMenu.board.id) >=
                pinboards.length - 1
              }
              onClick={() => void handleMoveBoard(boardContextMenu.board.id, 1)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              向右移动
            </button>

            <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
            <button
              type="button"
              onClick={() => void handleDeleteBoard(boardContextMenu.board)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-red-500 transition-colors hover:bg-red-500/12"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除看板
            </button>
          </div>
        </div>
      )}

      {/* Edit Pinboard Popover */}
      {editingBoard && (
        <div
          onClick={() => setEditingBoard(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-2.5 backdrop-blur-[2px]"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEditBoard}
            className="max-h-[calc(100vh-20px)] w-full max-w-[min(288px,calc(100vw-20px))] overflow-y-auto rounded-2xl border border-slate-900/12 bg-white/95 p-4 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/95"
          >
            <div className="mb-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              编辑固定看板
            </div>
            <input
              autoFocus
              type="text"
              value={editingBoard.name}
              onChange={(e) => setEditingBoard({ ...editingBoard, name: e.target.value })}
              placeholder="输入看板名称"
              className="mb-3 w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800 dark:text-white"
            />
            <div className="mb-3.5 flex flex-wrap items-center gap-2">
              {BOARD_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setEditingBoard({ ...editingBoard, color: c })}
                  style={{ backgroundColor: c }}
                  className={[
                    'h-5 w-5 rounded-full transition-transform',
                    editingBoard.color === c
                      ? 'scale-115 ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-zinc-900'
                      : '',
                  ].join(' ')}
                />
              ))}
            </div>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingBoard(null)}
                className="rounded-lg px-3 py-1.5 text-[11px] text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-500 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600"
              >
                保存修改
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Card Alias & Content Modal */}
      {editingItem && (
        <div
          onClick={() => setEditingItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-2.5 backdrop-blur-[2px]"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEditItem}
            className="max-h-[calc(100vh-20px)] w-full max-w-[min(448px,calc(100vw-20px))] overflow-y-auto rounded-2xl border border-slate-900/12 bg-white/96 p-4 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96"
          >
            <div className="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {editingItem.isImage ? '编辑图片别名' : '编辑卡片别名与内容'}
            </div>
            <div className="mb-2.5 space-y-1">
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                自定义别名（留空显示默认类型）
              </label>
              <input
                autoFocus
                type="text"
                value={editingItem.alias}
                onChange={(e) => setEditingItem({ ...editingItem, alias: e.target.value })}
                placeholder="例如：生产库 SSH / 周报模板"
                className="w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800 dark:text-white"
              />
            </div>
            {!editingItem.isImage && (
              <div className="mb-3 space-y-1">
                <label className="text-[11px] text-slate-500 dark:text-slate-400">
                  卡片正文内容
                </label>
                <textarea
                  rows={5}
                  value={editingItem.textContent}
                  onChange={(e) => setEditingItem({ ...editingItem, textContent: e.target.value })}
                  className="w-full rounded-lg border border-slate-900/12 bg-white p-2 font-mono text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800 dark:text-white"
                />
              </div>
            )}
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg px-3 py-1.5 text-[11px] text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-500 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600"
              >
                保存修改
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ctrl+Drag Out Cross-Window Floating Pin Banner */}
      {ctrlPinDragItemId !== null && (
        <div className="pointer-events-none fixed top-2.5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-blue-400/40 bg-blue-600/92 px-3.5 py-1 text-[11.5px] font-medium text-white shadow-2xl backdrop-blur-xl">
          <span>拖出主窗口到桌面空白处松手生成浮空卡片 · Esc 取消</span>
        </div>
      )}

      {/* Right-click Context Menu */}
      {panelContextMenu && (
        <PanelContextMenu
          x={panelContextMenu.x}
          y={panelContextMenu.y}
          layoutMode={layoutMode}
          paused={settings.paused}
          keepOpen={settings.keepOpen}
          stackCount={stackIds.length}
          language={settings.language}
          onClose={() => setPanelContextMenu(null)}
          onNewCard={features.newCard ? () => void openNewCardWindow(activePinboardId) : undefined}
          onNewPinboard={() => setAddingBoard(true)}
          onSelectLayout={(mode) => void handleSelectLayoutMode(mode)}
          onToggleKeepOpen={() => void handleToggleKeepOpen()}
          onTogglePause={() => void handleTogglePause()}
          onOpenStack={features.pasteStack ? () => setStackOpen((v) => !v) : undefined}
          onOpenScratchpad={features.scratchpad ? () => void toggleScratchpadWindow() : undefined}
          onOpenCheatsheet={() => setCheatsheetOpen(true)}
          onOpenSettings={() => {
            if (inTauri) void openSettings();
            else setSettingsOpen(true);
          }}
        />
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.item}
          pinboards={pinboards}
          inStack={stackIds.includes(contextMenu.item.id)}
          language={settings.language}
          onClose={() => setContextMenu(null)}
          onPaste={(plain) => void handlePaste(contextMenu.item, plain, true)}
          onPasteTableMarkdown={async () => {
            try {
              await pasteTableAsMarkdown(contextMenu.item, true);
              showToast('已将表格转为 Markdown 并粘贴');
            } catch (err) {
              showToast(String(err));
            }
          }}
          onPasteWordEquation={async () => {
            const mathml = await latexToWordMathML(contextMenu.item.textContent);
            if (!mathml) {
              showToast('未识别到可转换的 LaTeX 公式');
              return;
            }
            await pasteMathmlForWord(contextMenu.item.textContent, mathml, true);
            showToast('已转为 Word 原生公式 (MathML) 并粘贴');
          }}
          onCopyOnly={() => void handlePaste(contextMenu.item, false, false)}
          onQuickLook={() => handleOpenQuickLook(contextMenu.item)}
          onEdit={() =>
            setEditingItem({
              id: contextMenu.item.id,
              alias: contextMenu.item.alias || '',
              textContent: contextMenu.item.textContent,
              isImage: contextMenu.item.contentType === 'image',
            })
          }
          onOpenUrl={() => void openExternalUrl(contextMenu.item.textContent)}
          onRevealFile={() => void revealInExplorer(contextMenu.item.textContent)}
          onTransformPaste={(kind) => void handleTransformPaste(contextMenu.item, kind)}
          onToggleStack={features.pasteStack ? () => void handleToggleStack(contextMenu.item) : undefined}
          onToggleFavorite={() => void handleToggleFavorite(contextMenu.item.id)}
          onShowQr={features.qrCode ? () => setQrText(contextMenu.item.textContent) : undefined}
          onRunOcr={features.ocr ? () => void handleRunOcr(contextMenu.item) : undefined}
          onFindSimilarImages={
            features.similarImageSearch ? () => handleFindSimilarImages(contextMenu.item) : undefined
          }
          onPinImage={
            features.pinCards ? () => void handlePinItemToDesktop(contextMenu.item.id, false) : undefined
          }
          onPinCapsule={
            features.pinCards ? () => void handlePinItemToDesktop(contextMenu.item.id, true) : undefined
          }
          onOpenImageStudio={
            features.imageEditor ? () => void openImageStudio(contextMenu.item.id) : undefined
          }
          onToggleSensitive={() => void handleToggleSensitive(contextMenu.item)}
          onSendToScratchpad={
            features.scratchpad
              ? async () => {
                  await appendToScratchpad(contextMenu.item);
                  showToast('已摘录到临时收集箱笔记');
                }
              : undefined
          }
          cardRenderingMarkdown={
            contextMenu.item.contentType === 'text' &&
            settings.markdownPreviewEnabled !== false &&
            (cardViewOverrides[contextMenu.item.id] ?? settings.cardMarkdownMode ?? 'source') ===
              'markdown'
          }
          onToggleCardMarkdown={() => {
            const targetId = contextMenu.item.id;
            const current =
              cardViewOverrides[targetId] ?? settings.cardMarkdownMode ?? 'source';
            const next = current === 'markdown' ? 'source' : 'markdown';
            setCardViewOverrides((prev) => ({ ...prev, [targetId]: next }));
          }}
          onTogglePinboard={(pid) => void handleTogglePinboard(contextMenu.item.id, pid)}
          onIgnoreSourceApp={() => {
            const appName = contextMenu.item.sourceApp.trim();
            if (!appName) return;
            const candidate = appName.toLowerCase().endsWith('.exe') ? appName : `${appName}.exe`;
            const norm = candidate.toLowerCase();
            if (settings.ignoreApps.some((a) => a.toLowerCase() === norm || a.toLowerCase().replace(/\.exe$/, '') === appName.toLowerCase())) {
              showToast(`「${appName}」已在屏蔽列表中`);
              return;
            }
            const next = { ...settings, ignoreApps: [...settings.ignoreApps, candidate] };
            void handleSaveSettings(next);
            showToast(`已屏蔽来自「${appName}」的复制`);
          }}
          onDelete={() => void handleDelete(contextMenu.item.id)}
        />
      )}

      {/* QuickLook Modal (Browser Preview Fallback; Tauri uses independent floating window) */}
      <QuickLookModal
        item={quickLookItem}
        onClose={() => setQuickLookItem(null)}
        onPaste={(it, plain) => void handlePaste(it, plain)}
      />

      {/* QR Code Modal */}
      {features.qrCode && qrText && (
        <React.Suspense fallback={null}>
          <LazyQrCodeModal text={qrText} onClose={() => setQrText(null)} />
        </React.Suspense>
      )}

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => void handleSaveSettings(next)}
        onClearUnpinned={async () => {
          await clearUnpinned();
          await refreshData();
          setSettingsOpen(false);
          showToast('已清空未收藏的历史记录');
        }}
      />

      {/* One-page Shortcuts & Gestures Cheatsheet (Ctrl+/) */}
      <ShortcutCheatsheetModal
        open={cheatsheetOpen}
        settings={settings}
        onClose={() => setCheatsheetOpen(false)}
      />
    </div>
  );

  if (inTauri) {
    return shelfContent;
  }

  const previewWrapperClasses = (() => {
    switch (layoutMode) {
      case 'top':
        return 'justify-start items-center';
      case 'side-right':
        return 'items-end justify-center';
      case 'side-left':
        return 'items-start justify-center';
      case 'center-spotlight':
      case 'cursor-popover':
        return 'items-center justify-center p-6';
      default:
        return 'justify-end items-center';
    }
  })();

  return (
    <div
      className={`relative flex h-screen w-screen flex-col bg-gradient-to-br from-slate-200 via-indigo-100 to-sky-100 transition-colors duration-300 dark:from-zinc-950 dark:via-slate-900 dark:to-indigo-950 ${previewWrapperClasses}`}
    >
      {layoutMode === 'bottom' && (
        <div className="pointer-events-none absolute inset-x-0 top-10 flex flex-col items-center gap-2 px-6 text-center">
          <span className="rounded-full border border-slate-900/10 bg-white/60 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-600 backdrop-blur-md dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
            LikePaste v{__APP_VERSION__} · 智能动作浮窗 + 临时收集箱 + 历史清理预览
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-800 dark:text-white">
            底部/顶部横向流 · 侧边抽屉 · 居中双栏 · 鼠标浮窗
          </h1>
          <p className="max-w-xl text-xs text-slate-500 dark:text-slate-400">
            点击右上角布局按钮或按 Ctrl+L 切换 4 种排列模式，点击图钉按钮开启常驻钉住！
          </p>
        </div>
      )}
      {shelfContent}
    </div>
  );
}

export default App;
