import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  PanelRightClose,
  Pencil,
  Pin,
  PinOff,
  ScanText,
  Type,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import {
  closePinnedCard,
  copyTextOnly,
  dockPinnedCardStrip,
  getItemById,
  getPinnedCard,
  getSettings,
  isCtrlPressed,
  openExternalUrl,
  openImageStudio,
  pasteItem,
  peekPinnedStrip,
  resizePinWindow,
  resolveImageSrc,
  revealInExplorer,
  setCapsulePreviewMode,
  showPinContextMenu,
  startNativeFileDrag,
  subscribeSettingsUpdated,
  undockPinnedCard,
  updateItemContent,
  updatePinnedCard,
} from '../lib/api';
import { translate } from '../lib/i18n';
import { TYPE_META } from '../lib/itemUtils';
import { hasComplexMarkdown } from '../lib/markdownGuard';
import { useTheme } from '../hooks/useTheme';
import type { AppLanguage, ClipboardItem, PinnedCard, ThemeMode } from '../types';
import { LiveTextImage } from './LiveTextImage';
import { LazyMarkdownEditor } from './LazyMarkdownEditor';

const STICKY_THEMES = [
  {
    id: 'default',
    dot: '#64748B',
    solid: 'bg-white/97 text-slate-800 border-slate-900/10 dark:bg-zinc-900/96 dark:text-slate-100 dark:border-white/12',
    glass: 'bg-white/52 text-slate-900 border-white/55 dark:bg-zinc-900/46 dark:text-slate-100 dark:border-white/16',
    frost: 'bg-white/52 text-slate-900 border-white/62 dark:bg-zinc-900/48 dark:text-slate-100 dark:border-white/20',
  },
  {
    id: 'yellow',
    dot: '#F59E0B',
    solid: 'bg-amber-50/97 text-amber-950 border-amber-400/32 dark:bg-amber-950/94 dark:text-amber-50 dark:border-amber-400/28',
    glass: 'bg-amber-50/54 text-amber-950 border-amber-300/42 dark:bg-amber-950/46 dark:text-amber-50 dark:border-amber-400/28',
    frost: 'bg-amber-50/54 text-amber-950 border-amber-200/54 dark:bg-amber-950/48 dark:text-amber-50 dark:border-amber-400/30',
  },
  {
    id: 'blue',
    dot: '#3B82F6',
    solid: 'bg-sky-50/97 text-sky-950 border-sky-400/32 dark:bg-slate-900/95 dark:text-sky-50 dark:border-sky-400/28',
    glass: 'bg-sky-50/54 text-sky-950 border-sky-300/42 dark:bg-slate-900/46 dark:text-sky-50 dark:border-sky-400/28',
    frost: 'bg-sky-50/54 text-sky-950 border-sky-200/54 dark:bg-slate-900/48 dark:text-sky-50 dark:border-sky-400/30',
  },
  {
    id: 'green',
    dot: '#10B981',
    solid: 'bg-emerald-50/97 text-emerald-950 border-emerald-400/32 dark:bg-emerald-950/94 dark:text-emerald-50 dark:border-emerald-400/28',
    glass: 'bg-emerald-50/54 text-emerald-950 border-emerald-300/42 dark:bg-emerald-950/46 dark:text-emerald-50 dark:border-emerald-400/28',
    frost: 'bg-emerald-50/54 text-emerald-950 border-emerald-200/54 dark:bg-emerald-950/48 dark:text-emerald-50 dark:border-emerald-400/30',
  },
  {
    id: 'pink',
    dot: '#EC4899',
    solid: 'bg-rose-50/97 text-rose-950 border-rose-400/32 dark:bg-rose-950/94 dark:text-rose-50 dark:border-rose-400/28',
    glass: 'bg-rose-50/54 text-rose-950 border-rose-300/42 dark:bg-rose-950/46 dark:text-rose-50 dark:border-rose-400/28',
    frost: 'bg-rose-50/54 text-rose-950 border-rose-200/54 dark:bg-rose-950/48 dark:text-rose-50 dark:border-rose-400/30',
  },
  {
    id: 'purple',
    dot: '#8B5CF6',
    solid: 'bg-violet-50/97 text-violet-950 border-violet-400/32 dark:bg-violet-950/94 dark:text-violet-50 dark:border-violet-400/28',
    glass: 'bg-violet-50/54 text-violet-950 border-violet-300/42 dark:bg-violet-950/46 dark:text-violet-50 dark:border-violet-400/28',
    frost: 'bg-violet-50/54 text-violet-950 border-violet-200/54 dark:bg-violet-950/48 dark:text-violet-50 dark:border-violet-400/30',
  },
] as const;

const GLASS_ORB_CLS =
  'flex h-[26px] w-[26px] items-center justify-center rounded-full border border-slate-900/12 bg-white/78 text-slate-600 shadow-[0_6px_16px_-4px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105 dark:border-white/24 dark:bg-zinc-950/42 dark:text-white/80 dark:shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.24)]';

const GLASS_DOCK_CLS =
  'relative flex cursor-move items-center gap-0.5 rounded-full border border-slate-900/12 bg-white/80 px-1.5 py-1 text-slate-700 shadow-[0_8px_22px_-4px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/24 dark:bg-zinc-950/48 dark:text-white/90 dark:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.24)]';

const SURFACE_SHADOW_CLS =
  'shadow-[0_18px_40px_-10px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.16)]';

function getCapsuleFallbackLabel(card: PinnedCard | null, item: ClipboardItem | null): string {
  if (card?.title?.trim()) return card.title.trim();
  if (item?.alias?.trim()) return item.alias.trim();
  if (!item) return '桌面卡片';
  if (item.contentType === 'image') {
    const t = item.previewTitle || '悬浮图片';
    return t.length > 26 ? `${t.slice(0, 26)}…` : t;
  }
  if (item.contentType === 'files') {
    const files = item.textContent.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const first = files[0]?.split(/[/\\]/).pop() || '文件';
    return files.length > 1 ? `${first} (+${files.length - 1})` : first;
  }
  const firstLine = item.textContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '空白便签';
  return firstLine.length > 26 ? `${firstLine.slice(0, 26)}…` : firstLine;
}

function renderPinTypeIcon(contentType: ClipboardItem['contentType']) {
  const cls = 'h-3 w-3 shrink-0 opacity-75';
  if (contentType === 'image') return <ImageIcon className={cls} />;
  if (contentType === 'code') return <Code2 className={cls} />;
  if (contentType === 'link') return <Link2 className={cls} />;
  if (contentType === 'color') return <Palette className={cls} />;
  if (contentType === 'files') return <FileIcon className={cls} />;
  return <Type className={cls} />;
}

export const PinImageWindow: React.FC = () => {
  const [cardId, setCardId] = useState<number>(0);
  const [card, setCard] = useState<PinnedCard | null>(null);
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [imgVersion, setImgVersion] = useState<number>(0);
  const itemRef = useRef<ClipboardItem | null>(null);
  itemRef.current = item;
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [cardSurfaceStyle, setCardSurfaceStyle] = useState<'solid' | 'glass' | 'frost'>('solid');
  const [language, setLanguage] = useState<AppLanguage>('zh-CN');
  const [ratio, setRatio] = useState<number>(1.33);
  const [naturalPx, setNaturalPx] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [opacity, setOpacity] = useState(1);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [stickyColor, setStickyColor] = useState<string>('default');
  const [collapsed, setCollapsed] = useState(false);
  const [stripEdge, setStripEdge] = useState<'left' | 'right' | null>(null);
  const [stripPeeking, setStripPeeking] = useState(false);
  const stripLeaveTimerRef = useRef<number | null>(null);
  const [noteFontSize, setNoteFontSize] = useState<number>(13);
  const [capsuleSize, setCapsuleSize] = useState<{ w: number; h: number }>({ w: 220, h: 36 });
  const capsuleSizeRef = useRef<{ w: number; h: number }>({ w: 220, h: 36 });
  capsuleSizeRef.current = capsuleSize;
  const [capsuleHovered, setCapsuleHovered] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [ctrlPreviewPos, setCtrlPreviewPos] = useState<'below' | 'above' | null>(null);
  const externalDraggingRef = useRef(false);
  const previewCloseTimerRef = useRef<number | null>(null);
  const [renamingCapsule, setRenamingCapsule] = useState(false);
  const [capsuleNameDraft, setCapsuleNameDraft] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const editingNoteRef = useRef(false);
  editingNoteRef.current = editingNote;
  const [noteDraft, setNoteDraft] = useState('');
  const [markdownPreviewEnabled, setMarkdownPreviewEnabled] = useState(true);
  const [imageEditorEnabled, setImageEditorEnabled] = useState(false);
  const [ocrEnabled, setOcrEnabled] = useState(true);
  const [mdRender, setMdRender] = useState(false);
  const noteSaveTimerRef = useRef<number | null>(null);
  const noteDraftRef = useRef('');
  noteDraftRef.current = noteDraft;
  const [hovered, setHovered] = useState(false);
  const [dockMenuOpen, setDockMenuOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 320
  );
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [liveTextEnabled, setLiveTextEnabled] = useState(false);
  const [morphing, setMorphing] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    const onBlur = () => setDockMenuOpen(false);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const endMorphAfterPaint = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setMorphing(false));
    });
  }, []);

  const savedSizeRef = useRef<{ w: number; h: number }>({ w: 360, h: 280 });
  const hintTimerRef = useRef<number | null>(null);
  const targetRatioFactorRef = useRef(1);
  const zoomInFlightRef = useRef(false);
  const zoomRafRef = useRef<number | null>(null);

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 1100);
  }, []);

  useTheme(theme);

  // Sync theme & display language
  useEffect(() => {
    void getSettings().then((s) => {
      setTheme(s.theme);
      setCardSurfaceStyle(s.cardSurfaceStyle ?? 'solid');
      setLanguage(s.language || 'zh-CN');
      setMarkdownPreviewEnabled(s.markdownPreviewEnabled !== false);
      setImageEditorEnabled(s.imageEditorEnabled === true);
      setOcrEnabled(s.ocrEnabled !== false);
      if (typeof s.fontSize === 'number') setNoteFontSize(s.fontSize);
    });
    let unsub: (() => void) | null = null;
    void subscribeSettingsUpdated((s) => {
      setTheme(s.theme);
      setCardSurfaceStyle(s.cardSurfaceStyle ?? 'solid');
      setLanguage(s.language || 'zh-CN');
      setMarkdownPreviewEnabled(s.markdownPreviewEnabled !== false);
      setImageEditorEnabled(s.imageEditorEnabled === true);
      setOcrEnabled(s.ocrEnabled !== false);
      if (typeof s.fontSize === 'number') setNoteFontSize(s.fontSize);
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
  }, []);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const params = new URLSearchParams(window.location.search);
    const cid = Number(params.get('cardId') || 0);
    const id = Number(params.get('id') || 0);
    const r = Number(params.get('ratio'));
    const nw = Number(params.get('nw'));
    const nh = Number(params.get('nh'));
    const startCollapsed = params.get('collapsed') === '1';
    const startStrip = params.get('strip');

    if (cid > 0) setCardId(cid);
    if (Number.isFinite(r) && r > 0.1 && r < 10) setRatio(r);
    if (Number.isFinite(nw) && nw > 0 && Number.isFinite(nh) && nh > 0) {
      setNaturalPx({ w: nw, h: nh });
    }
    if (startStrip === 'left' || startStrip === 'right') {
      setStripEdge(startStrip);
      setCollapsed(true);
    } else if (startCollapsed) {
      setCollapsed(true);
    }

    let unsubStrip: (() => void) | null = null;
    let unsubClip: (() => void) | null = null;
    void listen<{ cardId?: number; form: string; edge?: 'left' | 'right' | null }>('pin-strip-changed', (ev) => {
      if (ev.payload?.cardId && ev.payload.cardId !== cid) return;
      if (ev.payload?.form === 'strip') {
        setStripEdge(ev.payload.edge === 'left' ? 'left' : 'right');
        setStripPeeking(false);
        setCollapsed(true);
        if (!localStorage.getItem('likepaste_strip_hint_shown')) {
          localStorage.setItem('likepaste_strip_hint_shown', '1');
          flashHint('已贴边，拖离即可取消');
        }
      } else if (ev.payload?.form === 'capsule') {
        setStripEdge(null);
        setStripPeeking(false);
        setCollapsed(true);
      } else if (ev.payload?.form === 'card') {
        setStripEdge(null);
        setStripPeeking(false);
        setCollapsed(false);
      }
    }).then((fn) => {
      unsubStrip = fn;
    });

    // Live sync when original image or note is overwritten/edited
    void listen<{ item: ClipboardItem; changed: string[] }>('item-updated', (ev) => {
      const updated = ev.payload?.item;
      const changed = ev.payload?.changed ?? [];
      if (!updated) return;
      if (itemRef.current && updated.id === itemRef.current.id) {
        setItem(updated);
        if (
          (changed.includes('content') || changed.includes('alias')) &&
          !editingNoteRef.current &&
          noteSaveTimerRef.current === null
        ) {
          setNoteDraft(updated.textContent);
        }
        if (changed.includes('alias') || changed.includes('content')) {
          setCard((prev) => (prev ? { ...prev, title: updated.alias || null } : prev));
        }
        if (updated.contentType === 'image' && changed.includes('image')) {
          setImgVersion((v) => v + 1);
          setNaturalPx({ w: 0, h: 0 });
          flashHint('已同步最新图片');
        }
      }
    }).then((fn) => {
      unsubClip = fn;
    });

    const loadData = async () => {
      let targetItemId = id;
      const appSettings = await getSettings().catch(() => null);
      const defaultCapW = appSettings?.capsuleDefaultWidth || 220;
      if (cid > 0) {
        const persisted = await getPinnedCard(cid).catch(() => null);
        if (persisted) {
          setCard(persisted);
          setOpacity(persisted.opacity || 1);
          setAlwaysOnTop(persisted.alwaysOnTop);
          setStickyColor(persisted.color || 'default');
          const nextCap = { w: persisted.capsuleW || defaultCapW, h: persisted.capsuleH || 36 };
          capsuleSizeRef.current = nextCap;
          setCapsuleSize(nextCap);
          if (persisted.form === 'strip') {
            setStripEdge(persisted.dockEdge === 'left' ? 'left' : 'right');
            setCollapsed(true);
          } else {
            setStripEdge(null);
            setCollapsed(persisted.form === 'capsule' || startCollapsed);
          }
          const dpr = window.devicePixelRatio || 1;
          savedSizeRef.current = {
            w: Math.max(180, Math.round(persisted.w / dpr)),
            h: Math.max(120, Math.round(persisted.h / dpr)),
          };
          if (persisted.itemId) targetItemId = persisted.itemId;
        }
      } else {
        const nextCap = { w: defaultCapW, h: 36 };
        capsuleSizeRef.current = nextCap;
        setCapsuleSize(nextCap);
      }
      if (targetItemId > 0) {
        const found = await getItemById(targetItemId).catch(() => null);
        if (found) {
          setItem(found);
          setNoteDraft(found.textContent);
          setMdRender(false);
        }
      }
    };
    void loadData();
    return () => {
      unsubStrip?.();
      unsubClip?.();
      if (stripLeaveTimerRef.current) window.clearTimeout(stripLeaveTimerRef.current);
    };
  }, []);

  const persistCardPatch = useCallback(
    (patch: Parameters<typeof updatePinnedCard>[1]) => {
      if (cardId <= 0) return;
      void updatePinnedCard(cardId, patch)
        .then((updated) => {
          if (updated) setCard(updated);
        })
        .catch(() => {
          flashHint('保存失败');
        });
    },
    [cardId, flashHint]
  );

  const closeWindow = useCallback(async () => {
    if (noteSaveTimerRef.current) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    const curItem = itemRef.current;
    const curDraft = noteDraftRef.current;
    if (curItem && curDraft !== curItem.textContent) {
      try {
        await updateItemContent(curItem.id, curItem.alias ?? null, curDraft);
      } catch {
        // Best-effort flush before destroying window
      }
    }
    if (cardId > 0) {
      await closePinnedCard(cardId);
    } else {
      await getCurrentWindow().close();
    }
  }, [cardId]);

  const isImage = item?.contentType === 'image';

  // Reset to exact 1:1 native physical pixel size for razor-sharp clarity (image cards)
  const resetToNativeSize = useCallback(async () => {
    if (!isImage || naturalPx.w <= 0 || naturalPx.h <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const curPhysW = Math.max(1, window.innerWidth * dpr);
    const factor = naturalPx.w / curPhysW;
    if (Math.abs(factor - 1) < 0.01) {
      flashHint('100%');
      return;
    }
    try {
      await resizePinWindow(factor, ratio);
      flashHint('100%');
    } catch {
      // ignore
    }
  }, [isImage, naturalPx, ratio, flashHint]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (renamingCapsule || editingNote) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable =
        activeEl?.tagName === 'TEXTAREA' ||
        activeEl?.tagName === 'INPUT' ||
        Boolean(activeEl?.isContentEditable || activeEl?.closest('[contenteditable="true"]'));
      if (inEditable) {
        if (e.key === 'Escape') {
          e.preventDefault();
          activeEl?.blur();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (liveTextEnabled) {
          setLiveTextEnabled(false);
          flashHint('已退出选字模式');
          return;
        }
        closeWindow();
      } else if (e.key === '0' && isImage && !liveTextEnabled && !collapsed) {
        e.preventDefault();
        void resetToNativeSize();
      } else if (!isImage && !collapsed && (e.ctrlKey || e.metaKey)) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setNoteFontSize((prev) => {
            const next = Math.min(22, prev + 1);
            flashHint(`${next}px`);
            return next;
          });
        } else if (e.key === '-') {
          e.preventDefault();
          setNoteFontSize((prev) => {
            const next = Math.max(11, prev - 1);
            flashHint(`${next}px`);
            return next;
          });
        } else if (e.key === '0') {
          e.preventDefault();
          setNoteFontSize(13);
          flashHint('13px');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeWindow, liveTextEnabled, collapsed, isImage, flashHint, resetToNativeSize, renamingCapsule, editingNote]);

  // Damped 60fps zoom pump for image cards
  const pumpZoom = useCallback(() => {
    if (zoomInFlightRef.current) return;
    const remaining = targetRatioFactorRef.current;
    const diff = Math.abs(remaining - 1);
    if (diff < 0.004) {
      targetRatioFactorRef.current = 1;
      return;
    }
    const stepFactor = diff < 0.025 ? remaining : Math.pow(remaining, 0.44);
    targetRatioFactorRef.current = remaining / stepFactor;
    zoomInFlightRef.current = true;

    void resizePinWindow(stepFactor, ratio)
      .then((res) => {
        const newPhysW = res?.[0] ?? 0;
        if (naturalPx.w > 0 && newPhysW > 0) {
          flashHint(`${Math.round((newPhysW / naturalPx.w) * 100)}%`);
        }
      })
      .catch(() => {})
      .finally(() => {
        zoomInFlightRef.current = false;
        if (Math.abs(targetRatioFactorRef.current - 1) >= 0.004) {
          zoomRafRef.current = window.requestAnimationFrame(() => {
            zoomRafRef.current = null;
            pumpZoom();
          });
        } else {
          targetRatioFactorRef.current = 1;
        }
      });
  }, [ratio, naturalPx.w, flashHint]);

  useEffect(() => {
    return () => {
      if (zoomRafRef.current !== null) window.cancelAnimationFrame(zoomRafRef.current);
    };
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        setOpacity((prev) => {
          const next = Math.max(0.25, Math.min(1, +(prev + delta).toFixed(2)));
          flashHint(`${Math.round(next * 100)}%`);
          persistCardPatch({ opacity: next });
          return next;
        });
        return;
      }
      if (!isImage || collapsed) return;
      e.preventDefault();
      const clampedDelta = Math.max(-160, Math.min(160, e.deltaY));
      const tickFactor = Math.pow(1.00115, -clampedDelta);
      targetRatioFactorRef.current = Math.max(
        0.55,
        Math.min(1.85, targetRatioFactorRef.current * tickFactor)
      );
      if (!zoomInFlightRef.current && zoomRafRef.current === null) {
        zoomRafRef.current = window.requestAnimationFrame(() => {
          zoomRafRef.current = null;
          pumpZoom();
        });
      }
    },
    [isImage, collapsed, flashHint, pumpZoom, persistCardPatch]
  );

  const undockToForm = useCallback(
    async (toForm: 'capsule' | 'card') => {
      setMorphing(true);
      setRenamingCapsule(false);
      setEditingNote(false);
      setStripPeeking(false);
      try {
        if (cardId > 0) {
          const updated = await undockPinnedCard(cardId, toForm).catch(() => null);
          if (updated) setCard(updated);
        } else {
          const sz =
            toForm === 'card'
              ? new LogicalSize(savedSizeRef.current.w, savedSizeRef.current.h)
              : new LogicalSize(capsuleSize.w, capsuleSize.h);
          await getCurrentWindow().setSize(sz).catch(() => {});
        }
        setStripEdge(null);
        setCollapsed(toForm === 'capsule');
      } finally {
        endMorphAfterPaint();
      }
    },
    [cardId, capsuleSize.w, capsuleSize.h, endMorphAfterPaint]
  );

  const toggleCollapse = async () => {
    setMorphing(true);
    setRenamingCapsule(false);
    setEditingNote(false);
    setStripPeeking(false);
    if (previewCloseTimerRef.current) {
      window.clearTimeout(previewCloseTimerRef.current);
      previewCloseTimerRef.current = null;
    }
    if (ctrlPreviewPos) {
      setCtrlPreviewPos(null);
      if (cardId > 0) {
        await setCapsulePreviewMode(cardId, false, 0, 0).catch(() => {});
      }
    }
    try {
      if (!collapsed && !stripEdge) {
        savedSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
        const capW = Math.max(152, Math.min(380, capsuleSizeRef.current.w));
        const capH = Math.max(32, Math.min(56, capsuleSizeRef.current.h));
        await getCurrentWindow().setSize(new LogicalSize(capW, capH));
        setStripEdge(null);
        setCollapsed(true);
        persistCardPatch({ form: 'capsule', dockEdge: '', capsuleW: capW, capsuleH: capH });
      } else if (stripEdge) {
        await undockToForm('card');
      } else {
        if (
          !ctrlPreviewPos &&
          window.innerWidth >= 140 &&
          window.innerWidth <= 420 &&
          window.innerHeight >= 28 &&
          window.innerHeight <= 68
        ) {
          const curCap = {
            w: Math.max(152, Math.min(380, window.innerWidth)),
            h: Math.max(32, Math.min(56, window.innerHeight)),
          };
          capsuleSizeRef.current = curCap;
          setCapsuleSize(curCap);
        }
        await getCurrentWindow().setSize(
          new LogicalSize(savedSizeRef.current.w, savedSizeRef.current.h)
        );
        setStripEdge(null);
        setCollapsed(false);
        persistCardPatch({
          form: 'card',
          dockEdge: '',
          capsuleW: capsuleSizeRef.current.w,
          capsuleH: capsuleSizeRef.current.h,
        });
      }
    } catch {
      // Keep window state aligned if resize fails
    } finally {
      endMorphAfterPaint();
    }
  };

  const dockToScreenEdge = async (edge: 'left' | 'right' | 'auto') => {
    if (cardId <= 0) return;
    setMorphing(true);
    setRenamingCapsule(false);
    setEditingNote(false);
    setStripPeeking(false);
    setCollapsed(true);
    try {
      const resolved = await dockPinnedCardStrip(cardId, edge);
      setStripEdge(resolved === 'left' ? 'left' : 'right');
      if (!localStorage.getItem('likepaste_strip_hint_shown')) {
        localStorage.setItem('likepaste_strip_hint_shown', '1');
        flashHint('已贴边，拖离即可取消');
      }
    } catch {
      // ignore
    } finally {
      endMorphAfterPaint();
    }
  };

  const handleStripMouseEnter = () => {
    if (stripLeaveTimerRef.current) {
      window.clearTimeout(stripLeaveTimerRef.current);
      stripLeaveTimerRef.current = null;
    }
    if (!stripPeeking && cardId > 0) {
      setStripPeeking(true);
      void peekPinnedStrip(cardId, true).catch(() => {});
    }
  };

  const handleStripMouseLeave = () => {
    if (renamingCapsule) return;
    if (stripLeaveTimerRef.current) window.clearTimeout(stripLeaveTimerRef.current);
    stripLeaveTimerRef.current = window.setTimeout(() => {
      setStripPeeking(false);
      if (cardId > 0) {
        void peekPinnedStrip(cardId, false).catch(() => {});
      }
    }, 460);
  };

  const toggleAlwaysOnTop = () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    persistCardPatch({ alwaysOnTop: next });
    flashHint(next ? t('pin.topmost') : t('pin.normalLayer'));
  };

  const changeStickyColor = (colorId: string) => {
    setStickyColor(colorId);
    persistCardPatch({ color: colorId });
  };

  const resizeCapsuleByWheel = useCallback(
    async (e: React.WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        setOpacity((prev) => {
          const next = Math.max(0.25, Math.min(1, +(prev + delta).toFixed(2)));
          persistCardPatch({ opacity: next });
          return next;
        });
        return;
      }
      const grow = e.deltaY < 0;
      const cur = capsuleSizeRef.current;
      const nextW = Math.max(152, Math.min(380, cur.w + (grow ? 18 : -18)));
      const nextH = Math.max(32, Math.min(56, cur.h + (grow ? 2 : -2)));
      const nextCap = { w: nextW, h: nextH };
      capsuleSizeRef.current = nextCap;
      setCapsuleSize(nextCap);
      persistCardPatch({ capsuleW: nextW, capsuleH: nextH });
      if (!ctrlPreviewPos) {
        try {
          await getCurrentWindow().setSize(new LogicalSize(nextW, nextH));
        } catch {
          // ignore
        }
      }
    },
    [persistCardPatch, ctrlPreviewPos]
  );

  // Sync manual border-drag resizes of capsule back into capsuleSizeRef & DB
  useEffect(() => {
    if (!collapsed || stripEdge || ctrlPreviewPos) return;
    let timer: number | null = null;
    const onResize = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (w >= 140 && w <= 420 && h >= 28 && h <= 68) {
          const nextCap = {
            w: Math.max(152, Math.min(380, w)),
            h: Math.max(32, Math.min(56, h)),
          };
          capsuleSizeRef.current = nextCap;
          setCapsuleSize(nextCap);
          persistCardPatch({ capsuleW: nextCap.w, capsuleH: nextCap.h });
        }
      }, 140);
    };
    window.addEventListener('resize', onResize);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [collapsed, stripEdge, ctrlPreviewPos, persistCardPatch]);

  // Track Ctrl key state for real OS drag & capsule Ctrl-hover preview
  useEffect(() => {
    const syncKey = (e: KeyboardEvent) => setCtrlHeld(e.ctrlKey);
    const resetKey = () => setCtrlHeld(false);
    window.addEventListener('keydown', syncKey);
    window.addEventListener('keyup', syncKey);
    window.addEventListener('blur', resetKey);
    return () => {
      window.removeEventListener('keydown', syncKey);
      window.removeEventListener('keyup', syncKey);
      window.removeEventListener('blur', resetKey);
    };
  }, []);

  // Poll OS Ctrl key while hovering capsule (even if capsule window is unfocused)
  useEffect(() => {
    if (!capsuleHovered || !collapsed || stripEdge) return;
    let cancelled = false;
    const check = () => {
      if (externalDraggingRef.current) return;
      void isCtrlPressed().then((pressed) => {
        if (!cancelled) setCtrlHeld(pressed);
      });
    };
    check();
    const timer = window.setInterval(check, 120);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [capsuleHovered, collapsed, stripEdge]);

  // Open / close Ctrl+hover capsule card preview
  useEffect(() => {
    if (collapsed && !stripEdge && cardId > 0 && capsuleHovered && ctrlHeld && !renamingCapsule) {
      if (previewCloseTimerRef.current) {
        window.clearTimeout(previewCloseTimerRef.current);
        previewCloseTimerRef.current = null;
      }
      if (!ctrlPreviewPos) {
        void setCapsulePreviewMode(cardId, true, 300, 200)
          .then((pos) => {
            if (pos === 'below' || pos === 'above') setCtrlPreviewPos(pos);
          })
          .catch(() => {});
      }
      return;
    }
    if (ctrlPreviewPos && !externalDraggingRef.current && (!capsuleHovered || !ctrlHeld)) {
      if (previewCloseTimerRef.current) window.clearTimeout(previewCloseTimerRef.current);
      previewCloseTimerRef.current = window.setTimeout(() => {
        setCtrlPreviewPos(null);
        if (cardId > 0) {
          void setCapsulePreviewMode(cardId, false, 0, 0).catch(() => {});
        }
      }, 100);
    }
  }, [collapsed, stripEdge, cardId, capsuleHovered, ctrlHeld, renamingCapsule, ctrlPreviewPos]);

  const startCapsuleRename = () => {
    setCapsuleNameDraft(card?.title ?? item?.alias ?? '');
    setRenamingCapsule(true);
  };

  const commitCapsuleRename = async () => {
    const nextTitle = capsuleNameDraft.trim();
    setRenamingCapsule(false);
    if (cardId > 0) {
      // Save to pinned card's own independent title (does not pollute global item.alias)
      persistCardPatch({ title: nextTitle });
    } else if (item) {
      const updated = await updateItemContent(item.id, nextTitle || null, item.textContent).catch(
        () => null
      );
      if (updated) setItem(updated);
    }
  };

  const commitNoteEdit = async (explicitDraft?: string) => {
    setEditingNote(false);
    if (noteSaveTimerRef.current) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    const targetText = explicitDraft ?? noteDraftRef.current;
    if (!item || targetText === item.textContent) return;
    try {
      const updated = await updateItemContent(item.id, item.alias ?? null, targetText);
      setItem(updated);
      flashHint(language.startsWith('en') ? 'Saved' : '已保存');
    } catch {
      flashHint(language.startsWith('en') ? 'Save failed' : '保存失败');
    }
  };

  const handleWysiwygNoteChange = (next: string) => {
    setNoteDraft(next);
    if (noteSaveTimerRef.current) window.clearTimeout(noteSaveTimerRef.current);
    noteSaveTimerRef.current = window.setTimeout(() => {
      void commitNoteEdit(next);
    }, 480);
  };

  const toggleLiveText = useCallback(() => {
    setLiveTextEnabled((prev) => {
      const next = !prev;
      flashHint(next ? '已开启选字模式' : '已切回拖动模式');
      return next;
    });
  }, [flashHint]);

  const handleExternalDragStart = (e: React.DragEvent) => {
    if (!item || !(e.ctrlKey || ctrlHeld) || isImage || item.contentType === 'files') {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', item.textContent);
    e.dataTransfer.effectAllowed = 'copy';
    externalDraggingRef.current = true;
    flashHint('拖入目标文本框即可粘贴');
  };

  const handleExternalDragEnd = () => {
    externalDraggingRef.current = false;
    void isCtrlPressed().then((pressed) => {
      setCtrlHeld(pressed);
      if (!pressed && ctrlPreviewPos && cardId > 0) {
        setCtrlPreviewPos(null);
        void setCapsulePreviewMode(cardId, false, 0, 0).catch(() => {});
      }
    });
  };

  const startDrag = (
    e: React.MouseEvent,
    forceAllow = false,
    beforeDrag?: (altHeld: boolean) => Promise<void> | void
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, textarea, [data-pin-menu]')) return;
    if (liveTextEnabled && !forceAllow) return;

    // Ctrl+Drag for text/code/link/color uses HTML5 native draggable CF_UNICODETEXT drag
    if (e.ctrlKey && !isImage && item?.contentType !== 'files') {
      return;
    }

    const startX = e.screenX;
    const startY = e.screenY;
    const altHeld = e.altKey;
    const ctrlAtDown = e.ctrlKey;
    let triggered = false;

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    const onMove = (mv: MouseEvent) => {
      if (triggered) return;
      if (Math.hypot(mv.screenX - startX, mv.screenY - startY) < 4) return;
      triggered = true;
      cleanup();
      if (ctrlAtDown && item && (isImage || item.contentType === 'files')) {
        const filePath =
          item.contentType === 'files'
            ? item.textContent.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || ''
            : item.textContent;
        if (filePath) {
          externalDraggingRef.current = true;
          flashHint('拖入目标窗口即可发送');
          void startNativeFileDrag(filePath).finally(() => {
            externalDraggingRef.current = false;
          });
        }
        return;
      }
      void (async () => {
        if (beforeDrag) {
          await beforeDrag(altHeld);
        } else if (altHeld && (collapsed || stripEdge)) {
          await undockToForm('card');
        }
        await getCurrentWindow().startDragging();
      })();
    };

    const onUp = () => {
      cleanup();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const openNativeMenu = useCallback(() => {
    if (!item || cardId <= 0) return;
    void showPinContextMenu({
      cardId,
      isImage,
      isEditableMd: item.contentType === 'text' || item.contentType === 'code',
      collapsed,
      stripEdge,
      alwaysOnTop,
      liveText: liveTextEnabled,
      mdRender,
      opacity,
    });
  }, [cardId, item, isImage, collapsed, stripEdge, alwaysOnTop, liveTextEnabled, mdRender, opacity]);

  const menuActionRef = useRef<(action: string) => void>(() => {});
  menuActionRef.current = (action: string) => {
    if (!item) return;
    switch (action) {
      case 'expand':
        void undockToForm('card');
        break;
      case 'capsule':
        if (stripEdge) void undockToForm('capsule');
        else void toggleCollapse();
        break;
      case 'dock_left':
        void dockToScreenEdge('left');
        break;
      case 'dock_right':
        void dockToScreenEdge('right');
        break;
      case 'live_text':
        toggleLiveText();
        break;
      case 'native_size':
        void resetToNativeSize();
        break;
      case 'md_render':
        setMdRender((v) => !v);
        break;
      case 'rename_title':
        startCapsuleRename();
        break;
      case 'edit':
        if (isImage) {
          if (imageEditorEnabled) void openImageStudio(item.id);
        } else {
          void undockToForm('card').then(() => setEditingNote(true));
        }
        break;
      case 'copy':
        if (isImage) {
          void pasteItem(item, false, false).then(() => flashHint('已复制'));
        } else {
          void copyTextOnly(noteDraft || item.textContent).then(() => flashHint('已复制'));
        }
        break;
      case 'topmost':
        toggleAlwaysOnTop();
        break;
      case 'reset_opacity':
        setOpacity(1);
        persistCardPatch({ opacity: 1 });
        flashHint('100%');
        break;
      case 'close':
        closeWindow();
        break;
    }
  };

  useEffect(() => {
    let unsub: (() => void) | null = null;
    void listen<string>('pin-menu-action', (ev) => {
      if (ev.payload) menuActionRef.current(ev.payload);
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openNativeMenu();
  };

  const activeTheme = STICKY_THEMES.find((c) => c.id === stickyColor) ?? STICKY_THEMES[0];
  const activeSurfaceCls = `${activeTheme[cardSurfaceStyle]} ${SURFACE_SHADOW_CLS} ${
    cardSurfaceStyle === 'frost'
      ? 'backdrop-blur-3xl backdrop-saturate-150'
      : cardSurfaceStyle === 'glass'
        ? 'backdrop-blur-2xl backdrop-saturate-125'
        : ''
  }`;
  const contentDotColor =
    item?.contentType === 'color'
      ? item.textContent.trim()
      : item
        ? TYPE_META[item.contentType]?.color ?? activeTheme.dot
        : activeTheme.dot;

  if (!item) {
    return (
      <div className="relative flex h-screen w-screen items-center justify-center rounded-xl bg-zinc-900/85 text-xs text-white/75 backdrop-blur-xl">
        <span>...</span>
        <button
          type="button"
          title={t('pin.close')}
          onClick={closeWindow}
          className="absolute top-1.5 right-1.5 rounded-full p-1 text-white/60 hover:bg-red-500/80 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  // ---------- 0. Docked Screen Edge Strip Mode (single-card slim edge tab) ----------
  if (stripEdge) {
    if (!stripPeeking) {
      return (
        <div
          onMouseEnter={handleStripMouseEnter}
          onMouseMove={handleStripMouseEnter}
          onMouseDown={(e) =>
            startDrag(e, true, (altHeld) => undockToForm(altHeld ? 'card' : 'capsule'))
          }
          onDoubleClick={() => void undockToForm('card')}
          onContextMenu={handleContextMenu}
          title={`${getCapsuleFallbackLabel(card, item)} · 拖离取消贴边 · 双击展开`}
          className={[
            'flex h-screen w-screen cursor-grab items-center bg-transparent active:cursor-grabbing',
            stripEdge === 'left' ? 'justify-start' : 'justify-end',
          ].join(' ')}
        >
            <div
              className={[
                'flex h-[52px] w-[7px] items-center justify-center border bg-zinc-900/86 transition-all hover:w-[9px] hover:bg-zinc-900/96',
                stripEdge === 'left'
                  ? 'rounded-r-lg border-l-0 border-white/20'
                  : 'rounded-l-lg border-r-0 border-white/20',
              ].join(' ')}
            >
            <span
              style={{ backgroundColor: contentDotColor }}
              className="h-7 w-[3px] rounded-full shadow-xs"
            />
          </div>
        </div>
      );
    }

    return (
      <div
        onMouseEnter={handleStripMouseEnter}
        onMouseMove={handleStripMouseEnter}
        onMouseLeave={handleStripMouseLeave}
        className={[
          'flex h-screen w-screen items-center bg-transparent',
          stripEdge === 'left' ? 'pl-1.5 pr-1' : 'pr-1.5 pl-1',
        ].join(' ')}
      >
        <div
          style={{ opacity: morphing ? 0 : opacity }}
          onMouseDown={(e) =>
            startDrag(e, true, (altHeld) => undockToForm(altHeld ? 'card' : 'capsule'))
          }
          onDoubleClick={() => void undockToForm('card')}
          onContextMenu={handleContextMenu}
          className={`flex h-[38px] w-full cursor-grab items-center justify-between gap-1.5 rounded-full border px-2.5 text-[11px] font-medium select-none active:cursor-grabbing ${activeSurfaceCls}`}
        >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            style={{ backgroundColor: contentDotColor }}
            className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/25"
          />
          {renderPinTypeIcon(item.contentType)}
          <span className="truncate">{getCapsuleFallbackLabel(card, item)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title={t('pin.expand')}
            onClick={() => void undockToForm('card')}
            className="flex h-5 w-5 items-center justify-center rounded-full opacity-80 transition-colors hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
          >
            <Maximize2 className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="flex h-5 w-5 items-center justify-center rounded-full opacity-75 transition-colors hover:bg-red-500/85 hover:text-white hover:opacity-100"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </div>
        </div>
      </div>
    );
  }

  // ---------- 1. Capsule Mode (all card types, TYPE_META icon + color dot, Ctrl+Hover preview & Ctrl+Drag) ----------
  if (collapsed) {
    const canHtml5CtrlDrag = !isImage && item.contentType !== 'files' && !renamingCapsule;
    const capsuleAcrylicActive =
      !ctrlPreviewPos && (cardSurfaceStyle === 'glass' || cardSurfaceStyle === 'frost');
    const capsulePill = (
      <div
        style={
          ctrlPreviewPos
            ? { width: capsuleSize.w, height: capsuleSize.h, opacity: morphing ? 0 : opacity }
            : { opacity: morphing ? 0 : opacity }
        }
        draggable={ctrlHeld && canHtml5CtrlDrag}
        onMouseEnter={(e) => {
          setCapsuleHovered(true);
          if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
        }}
        onMouseLeave={() => {
          if (!ctrlPreviewPos) setCapsuleHovered(false);
        }}
        onMouseMove={(e) => {
          if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
        }}
        onMouseDownCapture={(e) => {
          if (e.ctrlKey && canHtml5CtrlDrag) {
            (e.currentTarget as HTMLElement).draggable = true;
            setCtrlHeld(true);
          }
        }}
        onDragStart={handleExternalDragStart}
        onDragEnd={handleExternalDragEnd}
        onWheel={(e) => void resizeCapsuleByWheel(e)}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('input, button')) return;
          startDrag(e, true);
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('input, button')) return;
          void toggleCollapse();
        }}
        onContextMenu={handleContextMenu}
        title="按住 Ctrl 预览并拖拽到其他应用 · 滚轮调大小 · 双击展开"
        className={[
          'flex items-center justify-between gap-2 border text-[11.5px] font-medium select-none',
          capsuleAcrylicActive
            ? 'rounded-[8px] border-white/60 px-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1px_0_rgba(15,23,42,0.08)] dark:border-white/22 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.26),inset_0_-1px_0_rgba(0,0,0,0.32)]'
            : 'rounded-full px-3',
          ctrlPreviewPos ? 'shrink-0' : 'h-screen w-screen',
          ctrlHeld ? 'cursor-grab ring-2 ring-blue-500/70' : 'cursor-move',
          activeSurfaceCls,
        ].join(' ')}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            style={{ backgroundColor: contentDotColor }}
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/25"
          />
          {renderPinTypeIcon(item.contentType)}
          {renamingCapsule ? (
            <input
              type="text"
              autoFocus
              value={capsuleNameDraft}
              onChange={(e) => setCapsuleNameDraft(e.target.value)}
              onBlur={() => void commitCapsuleRename()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitCapsuleRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenamingCapsule(false);
                }
              }}
              placeholder={t('pin.renameCapsule')}
              className="min-w-0 flex-1 rounded-md bg-black/10 px-1.5 py-0.5 text-[11px] outline-none ring-1 ring-blue-400/70 dark:bg-white/12"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                startCapsuleRename();
              }}
              title={t('pin.renameCapsule')}
              className="cursor-text truncate"
            >
              {getCapsuleFallbackLabel(card, item)}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {cardId > 0 && (
            <button
              type="button"
              title="贴边隐藏（自动就近贴靠左/右边缘）"
              onClick={() => void dockToScreenEdge('auto')}
              className="flex h-6 w-6 items-center justify-center rounded-full opacity-70 transition-colors hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
            >
              <PanelRightClose className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            title={t('pin.expand')}
            onClick={() => void toggleCollapse()}
            className="flex h-6 w-6 items-center justify-center rounded-full opacity-75 transition-colors hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="flex h-6 w-6 items-center justify-center rounded-full opacity-75 transition-colors hover:bg-red-500/85 hover:text-white hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    );

    if (!ctrlPreviewPos) {
      return capsulePill;
    }

    return (
      <div
        onMouseEnter={() => setCapsuleHovered(true)}
        onMouseLeave={() => setCapsuleHovered(false)}
        onMouseMove={(e) => {
          if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
        }}
        className={[
          'flex h-screen w-screen flex-col items-start bg-transparent select-none',
          ctrlPreviewPos === 'above' ? 'flex-col-reverse justify-end' : '',
        ].join(' ')}
      >
        {capsulePill}
        <div className="h-2 shrink-0" />
        <div
          draggable={ctrlHeld && canHtml5CtrlDrag}
          onMouseDownCapture={(e) => {
            if (e.ctrlKey && canHtml5CtrlDrag) {
              (e.currentTarget as HTMLElement).draggable = true;
              setCtrlHeld(true);
            }
          }}
          onDragStart={handleExternalDragStart}
          onDragEnd={handleExternalDragEnd}
          onMouseDown={(e) => startDrag(e, true)}
          className={`flex h-[200px] w-[300px] shrink-0 cursor-grab flex-col overflow-hidden rounded-2xl border active:cursor-grabbing ${activeSurfaceCls}`}
        >
          <div className="min-h-0 flex-1 overflow-hidden p-2.5">
            {isImage ? (
              <img
                src={resolveImageSrc(item.textContent, 800)}
                alt={item.previewTitle || '胶囊预览'}
                draggable={false}
                className="h-full w-full rounded-lg object-contain"
              />
            ) : item.contentType === 'color' ? (
              <div className="flex h-full flex-col items-center justify-center gap-2">
                <div
                  style={{ backgroundColor: item.textContent.trim() }}
                  className="h-20 w-36 rounded-xl border border-black/15 shadow-inner dark:border-white/20"
                />
                <span className="font-code-modern text-xs font-semibold">
                  {item.textContent.trim()}
                </span>
              </div>
            ) : (
              <pre className="font-md-editor h-full overflow-hidden whitespace-pre-wrap break-words text-[12px] leading-relaxed opacity-90">
                {item.textContent}
              </pre>
            )}
          </div>
          <div className="flex h-6 shrink-0 items-center justify-between border-t border-black/8 px-2.5 text-[10px] opacity-65 dark:border-white/10">
            <span>{TYPE_META[item.contentType]?.label || item.contentType}</span>
            <span>按住 Ctrl 拖出到目标应用粘贴</span>
          </div>
        </div>
      </div>
    );
  }

  // ---------- 2. Image Pin Card Mode (1:1 crisp full-bleed + smooth zoom + optional Live Text) ----------
  if (isImage) {
    const pinActions: Array<{
      key: string;
      label: string;
      title: string;
      icon: React.ReactNode;
      active?: boolean;
      onClick: () => void;
    }> = [
      {
        key: 'copy',
        label: t('pin.copy'),
        title: t('pin.copy'),
        icon: <Copy className="h-3.5 w-3.5" />,
        onClick: () => {
          void pasteItem(item, false, false).then(() => flashHint('已复制'));
        },
      },
      {
        key: 'capsule',
        label: t('pin.toCapsule'),
        title: t('pin.toCapsule'),
        icon: <Minimize2 className="h-3.5 w-3.5" />,
        onClick: () => void toggleCollapse(),
      },
      ...(cardId > 0
        ? [
            {
              key: 'dock',
              label: language.startsWith('en') ? 'Dock to Edge' : '贴边隐藏',
              title: '贴边隐藏（一键就近贴靠左/右边缘）',
              icon: <PanelRightClose className="h-3.5 w-3.5" />,
              onClick: () => void dockToScreenEdge('auto'),
            },
          ]
        : []),
      ...(imageEditorEnabled
        ? [
            {
              key: 'edit',
              label: t('pin.edit'),
              title: t('pin.edit'),
              icon: <Pencil className="h-3.5 w-3.5" />,
              onClick: () => void openImageStudio(item.id),
            },
          ]
        : []),
      ...(ocrEnabled
        ? [
            {
              key: 'live',
              label: t('pin.liveText'),
              title: t('pin.liveText'),
              icon: <ScanText className="h-3.5 w-3.5" />,
              active: liveTextEnabled,
              onClick: toggleLiveText,
            },
          ]
        : []),
    ];

    const maxSlots = Math.max(2, Math.floor((viewportWidth - 28) / 26));
    const visibleActions =
      pinActions.length <= maxSlots
        ? pinActions
        : pinActions.slice(0, Math.max(2, maxSlots - 1));
    const hiddenActions = pinActions.slice(visibleActions.length);
    const controlsVisible = hovered || liveTextEnabled || dockMenuOpen;

    return (
      <div
        style={{ opacity: morphing ? 0 : opacity }}
        onMouseEnter={(e) => {
          setHovered(true);
          if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
        }}
        onMouseLeave={() => {
          setHovered(false);
          setDockMenuOpen(false);
          setCtrlHeld(false);
        }}
        onMouseMove={(e) => {
          if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
        }}
        onWheel={handleWheel}
        onMouseDown={(e) => startDrag(e)}
        onContextMenu={handleContextMenu}
        onDoubleClick={(e) => {
          if (liveTextEnabled) return;
          if (!(e.target as HTMLElement).closest('button, [data-pin-menu]')) {
            void toggleCollapse();
          }
        }}
        className={[
          'relative flex h-screen w-screen items-center justify-center overflow-hidden rounded-lg bg-transparent select-none',
          ctrlHeld && hovered ? 'cursor-grab ring-2 ring-blue-500/75' : liveTextEnabled ? 'cursor-text' : 'cursor-move',
        ].join(' ')}
      >
        {liveTextEnabled ? (
          <LiveTextImage
            item={item}
            interactive={true}
            autoFetchLayout={true}
            onItemUpdated={(updated) => setItem(updated)}
            onCopiedText={(txt) =>
              flashHint(
                language.startsWith('en') ? `${txt.length} chars` : `${txt.length} 字`
              )
            }
          />
        ) : (
          <img
            key={`${item.textContent}-${imgVersion}`}
            src={resolveImageSrc(item.textContent, Math.max(card?.w ?? 0, card?.h ?? 0) > 640 ? 2048 : 1024)}
            alt={item.previewTitle || '悬浮贴图'}
            draggable={false}
            decoding="async"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalPx({ w: img.naturalWidth, h: img.naturalHeight });
                setRatio(Math.max(0.25, Math.min(4.0, img.naturalWidth / img.naturalHeight)));
              }
            }}
            className="block h-full w-full select-none object-contain"
          />
        )}

        <div
          className={[
            'pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset transition-colors duration-150',
            liveTextEnabled ? 'ring-blue-400/75' : hovered ? 'ring-white/28' : 'ring-transparent',
          ].join(' ')}
        />

        {/* Floating Title Rename Pill (Image Pin Mode) */}
        {renamingCapsule && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-2 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/22 bg-zinc-950/55 px-2.5 py-1 shadow-[0_8px_24px_-4px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl backdrop-saturate-150"
          >
            <input
              autoFocus
              value={capsuleNameDraft}
              onChange={(e) => setCapsuleNameDraft(e.target.value)}
              onBlur={() => void commitCapsuleRename()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitCapsuleRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenamingCapsule(false);
                }
              }}
              placeholder={language.startsWith('en') ? 'Enter title...' : '输入标题...'}
              className="w-36 bg-transparent text-[11px] font-medium text-white outline-none placeholder:text-white/40"
            />
          </div>
        )}

        {/* Top-Left Standalone Frosted-Glass Pin Orb */}
        <button
          type="button"
          title={alwaysOnTop ? t('pin.topmost') : t('pin.normalLayer')}
          onClick={toggleAlwaysOnTop}
          className={[
            'absolute top-2 left-2 z-30 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-white/26 bg-zinc-950/40 shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105',
            controlsVisible
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-1 opacity-0',
            alwaysOnTop
              ? 'text-sky-300 hover:bg-white/20 hover:text-white'
              : 'text-white/55 hover:bg-white/20 hover:text-white',
          ].join(' ')}
        >
          {alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
        </button>

        {/* Top-Right Standalone Frosted-Glass Close Orb */}
        <button
          type="button"
          title={t('pin.close')}
          onClick={closeWindow}
          className={[
            'absolute top-2 right-2 z-30 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-white/26 bg-zinc-950/40 text-white/90 shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105 hover:border-red-300/60 hover:bg-red-500/80 hover:text-white',
            controlsVisible
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-1 opacity-0',
          ].join(' ')}
        >
          <X className="h-3.5 w-3.5" />
        </button>

        {/* Bottom-Center Frosted-Glass Dock (Priority: Copy -> Capsule -> Dock -> Edit -> LiveText) */}
        <div
          className={[
            'absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 transition-all duration-150',
            controlsVisible
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-1 opacity-0',
          ].join(' ')}
        >
          <div
            onMouseDown={(e) => startDrag(e, true)}
            className="relative flex cursor-move items-center gap-0.5 rounded-full border border-white/24 bg-zinc-950/42 px-1.5 py-1 text-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-2xl backdrop-saturate-150"
          >
            {visibleActions.map((act) => (
              <button
                key={act.key}
                type="button"
                title={act.title}
                onClick={act.onClick}
                className={[
                  'flex h-6 w-6 items-center justify-center rounded-full transition-colors',
                  act.active
                    ? 'bg-blue-500/80 text-white shadow-sm'
                    : 'text-white/90 hover:bg-white/20 hover:text-white',
                ].join(' ')}
              >
                {act.icon}
              </button>
            ))}
            {hiddenActions.length > 0 && (
              <button
                type="button"
                title={language.startsWith('en') ? 'More Actions' : '更多操作'}
                onClick={() => setDockMenuOpen((v) => !v)}
                className={[
                  'flex h-6 w-6 items-center justify-center rounded-full transition-colors',
                  dockMenuOpen
                    ? 'bg-white/22 text-white'
                    : 'text-white/90 hover:bg-white/20 hover:text-white',
                ].join(' ')}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            )}
            {hiddenActions.length > 0 && dockMenuOpen && (
              <div
                data-pin-menu="1"
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute right-0 bottom-full z-40 mb-1.5 min-w-[124px] rounded-xl border border-white/22 bg-zinc-950/72 p-1 text-[11px] text-white/90 shadow-[0_14px_32px_-6px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150"
              >
                {hiddenActions.map((act) => (
                  <button
                    key={act.key}
                    type="button"
                    onClick={() => {
                      act.onClick();
                      setDockMenuOpen(false);
                    }}
                    className={[
                      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/15',
                      act.active ? 'text-blue-300' : '',
                    ].join(' ')}
                  >
                    {act.icon}
                    <span>{act.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {hint && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-white/22 bg-zinc-950/55 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl backdrop-saturate-150">
            <Check className="h-3 w-3 text-emerald-400" />
            {hint}
          </div>
        )}
      </div>
    );
  }

  // ---------- 3. General Desktop Sticky Card Mode (Proposal A: Borderless Header + Top-Right Glass Orbs + Bottom Pill Dock) ----------
  const isEditable = item.contentType === 'text' || item.contentType === 'code' || item.contentType === 'link';
  const canCardCtrlDrag = item.contentType !== 'files' && !editingNote;
  const stickyControlsVisible = hovered || editingNote || colorPickerOpen;

  return (
    <div
      style={{ opacity: morphing ? 0 : opacity }}
      draggable={ctrlHeld && canCardCtrlDrag}
      onMouseEnter={(e) => {
        setHovered(true);
        if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
      }}
      onMouseLeave={() => {
        setHovered(false);
        setColorPickerOpen(false);
        setCtrlHeld(false);
      }}
      onMouseMove={(e) => {
        if (e.ctrlKey !== ctrlHeld) setCtrlHeld(e.ctrlKey);
      }}
      onMouseDownCapture={(e) => {
        if (e.ctrlKey && canCardCtrlDrag) {
          (e.currentTarget as HTMLElement).draggable = true;
          setCtrlHeld(true);
        }
      }}
      onDragStart={handleExternalDragStart}
      onDragEnd={handleExternalDragEnd}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      className={`relative flex h-screen w-screen flex-col overflow-hidden border ${cardSurfaceStyle === 'solid' ? 'rounded-2xl' : 'rounded-[8px]'} ${ctrlHeld && hovered ? 'ring-2 ring-blue-500/75' : ''} ${activeSurfaceCls}`}
    >
      {/* Borderless Minimal Draggable Header */}
      <header
        onMouseDown={(e) => startDrag(e, true)}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) void toggleCollapse();
        }}
        className="relative flex h-8 shrink-0 cursor-move items-center gap-1.5 px-3 pt-1 pr-20 select-none"
      >
        <div className="relative flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            title="切换便签底色"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setColorPickerOpen((v) => !v);
            }}
            style={{ backgroundColor: activeTheme.dot }}
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-transparent transition-transform hover:scale-125 hover:ring-blue-400/50"
          />
          {colorPickerOpen && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute top-6 left-0 z-40 flex items-center gap-1.5 rounded-full border border-black/10 bg-white/95 px-2 py-1 shadow-xl backdrop-blur-xl dark:border-white/15 dark:bg-zinc-900/95"
            >
              {STICKY_THEMES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    changeStickyColor(c.id);
                    setColorPickerOpen(false);
                  }}
                  style={{ backgroundColor: c.dot }}
                  className={[
                    'h-3 w-3 rounded-full transition-transform hover:scale-125',
                    stickyColor === c.id ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900' : 'opacity-75',
                  ].join(' ')}
                />
              ))}
            </div>
          )}
          {renamingCapsule ? (
            <input
              autoFocus
              value={capsuleNameDraft}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => setCapsuleNameDraft(e.target.value)}
              onBlur={() => void commitCapsuleRename()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitCapsuleRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenamingCapsule(false);
                }
              }}
              placeholder={language.startsWith('en') ? 'Enter title...' : '输入标题...'}
              className="min-w-0 flex-1 rounded bg-black/8 px-1.5 py-0.5 text-[11.5px] font-semibold outline-none dark:bg-white/12"
            />
          ) : (
            <div className="flex min-w-0 items-center gap-1">
              <span
                title="双击修改标题"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  startCapsuleRename();
                }}
                className="cursor-text truncate text-[11.5px] font-semibold opacity-88"
              >
                {getCapsuleFallbackLabel(card, item)}
              </span>
              <button
                type="button"
                title="修改标题"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  startCapsuleRename();
                }}
                className={`rounded p-0.5 opacity-0 transition-opacity hover:bg-black/8 dark:hover:bg-white/12 ${
                  hovered ? 'opacity-65 hover:opacity-100' : 'pointer-events-none'
                }`}
              >
                <Pencil className="h-2.5 w-2.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Top-Right Standalone Frosted-Glass Orbs */}
      <div
        className={[
          'absolute top-2 right-2 z-30 flex items-center gap-1.5 transition-all duration-150',
          stickyControlsVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-1 opacity-0',
        ].join(' ')}
      >
        {isEditable && editingNote && (
          <button
            type="button"
            title={t('pin.done')}
            onClick={() => void commitNoteEdit()}
            className={`${GLASS_ORB_CLS} border-blue-400/50 bg-blue-500 text-white hover:bg-blue-600 dark:border-blue-300/50 dark:bg-blue-500 dark:text-white`}
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          title={alwaysOnTop ? t('pin.topmost') : t('pin.normalLayer')}
          onClick={toggleAlwaysOnTop}
          className={[
            GLASS_ORB_CLS,
            alwaysOnTop
              ? 'text-sky-500 dark:text-sky-300'
              : 'opacity-70 hover:opacity-100',
          ].join(' ')}
        >
          {alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          title={t('pin.close')}
          onClick={closeWindow}
          className={`${GLASS_ORB_CLS} hover:border-red-300/60 hover:bg-red-500/85 hover:text-white dark:hover:border-red-300/60 dark:hover:bg-red-500/85 dark:hover:text-white`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Bottom-Center Frosted-Glass Pill Dock */}
      <div
        className={[
          'absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 transition-all duration-150',
          stickyControlsVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-1 opacity-0',
        ].join(' ')}
      >
        <div
          onMouseDown={(e) => startDrag(e, true)}
          className={GLASS_DOCK_CLS}
        >
          <button
            type="button"
            title={t('pin.copy')}
            onClick={async () => {
              await copyTextOnly(noteDraft || item.textContent);
              flashHint('已复制');
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-black/8 dark:hover:bg-white/20"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('pin.toCapsule')}
            onClick={() => void toggleCollapse()}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-black/8 dark:hover:bg-white/20"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          {cardId > 0 && (
            <button
              type="button"
              title="贴边隐藏（一键就近贴靠左/右边缘）"
              onClick={() => void dockToScreenEdge('auto')}
              className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-black/8 dark:hover:bg-white/20"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}
          {markdownPreviewEnabled &&
            (item.contentType === 'text' || item.contentType === 'code') && (
              <button
                type="button"
                title={
                  language.startsWith('en') ? 'Markdown WYSIWYG' : 'Markdown 所见即所得'
                }
                onClick={() => {
                  if (!mdRender && hasComplexMarkdown(noteDraft)) {
                    setEditingNote(true);
                    flashHint(language.startsWith('en') ? 'Source mode protects tables/math' : '检测到表格或公式，已自动使用源码模式以保护格式');
                    return;
                  }
                  if (editingNote) setEditingNote(false);
                  setMdRender((v) => !v);
                }}
                className={[
                  'flex h-6 w-6 items-center justify-center rounded-full transition-colors',
                  mdRender
                    ? 'bg-blue-500/85 text-white shadow-xs'
                    : 'hover:bg-black/8 dark:hover:bg-white/20',
                ].join(' ')}
              >
                <Code2 className="h-3.5 w-3.5" />
              </button>
            )}
          <button
            type="button"
            title="更多操作（胶囊 / 置顶 / Markdown / 贴边）"
            onClick={(e) => {
              e.stopPropagation();
              openNativeMenu();
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-black/8 dark:hover:bg-white/20"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Sticky Card Body */}
      <div
        style={{ fontSize: `${noteFontSize}px` }}
        className="shelf-scroll-y min-h-0 flex-1 overflow-auto px-3.5 pt-1.5 pb-11"
      >
        {item.contentType === 'color' ? (
          <div
            style={{ backgroundColor: item.textContent.trim() }}
            className="flex h-full min-h-[120px] items-center justify-center rounded-xl font-mono text-xl font-bold text-white shadow-inner"
          >
            {item.textContent.trim().toUpperCase()}
          </div>
        ) : item.contentType === 'files' ? (
          <div data-user-content="1" className="space-y-1.5">
            {item.textContent
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
              .map((filePath, idx) => {
                const name = filePath.split(/[/\\]/).pop() || filePath;
                return (
                  <div
                    key={`${filePath}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-black/8 bg-black/[0.03] px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium">{name}</div>
                      <div className="truncate font-mono text-[10px] opacity-55">{filePath}</div>
                    </div>
                    <button
                      type="button"
                      title="打开所在文件夹"
                      onClick={() => void revealInExplorer(filePath)}
                      className="shrink-0 rounded-md p-1 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
          </div>
        ) : item.contentType === 'link' && !editingNote ? (
          <div onDoubleClick={() => setEditingNote(true)} className="space-y-2.5">
            <div className="break-all font-mono leading-relaxed select-text">
              {item.textContent}
            </div>
            <button
              type="button"
              onClick={() => void openExternalUrl(item.textContent.trim())}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
            >
              <ExternalLink className="h-3 w-3" />
              打开链接
            </button>
          </div>
        ) : editingNote ? (
          <textarea
            autoFocus
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => void commitNoteEdit()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                void commitNoteEdit();
              }
            }}
            spellCheck={false}
            style={{ fontSize: `${noteFontSize}px` }}
            className={`h-full min-h-[160px] w-full resize-none bg-transparent outline-none ${
              item.contentType === 'text' ? 'font-md-editor' : 'font-code-modern'
            }`}
          />
        ) : mdRender && markdownPreviewEnabled ? (
          <LazyMarkdownEditor
            key={item.id}
            value={noteDraft}
            compact
            autoFocus={true}
            fontSize={noteFontSize}
            onChange={handleWysiwygNoteChange}
            onBlurFlush={() => void commitNoteEdit()}
          />
        ) : (
          <div
            data-user-content="1"
            onDoubleClick={() => {
              if (!isEditable) return;
              if (item.contentType === 'text' && markdownPreviewEnabled) {
                if (hasComplexMarkdown(noteDraft)) {
                  setEditingNote(true);
                  flashHint(language.startsWith('en') ? 'Source mode protects tables/math' : '检测到表格或公式，已自动使用源码模式以保护格式');
                } else {
                  setMdRender(true);
                }
              } else {
                setEditingNote(true);
              }
            }}
            className="whitespace-pre-wrap break-words font-sans leading-relaxed select-text"
          >
            {noteDraft}
          </div>
        )}
      </div>

      {/* Invisible 4-Corner Frameless Resize Hotspots */}
      {(
        [
          { dir: 'SouthEast', cls: 'bottom-0 right-0 cursor-nwse-resize' },
          { dir: 'SouthWest', cls: 'bottom-0 left-0 cursor-nesw-resize' },
          { dir: 'NorthEast', cls: 'top-0 right-0 cursor-nesw-resize' },
          { dir: 'NorthWest', cls: 'top-0 left-0 cursor-nwse-resize' },
        ] as const
      ).map(({ dir, cls }) => (
        <div
          key={dir}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void getCurrentWindow().startResizeDragging(dir);
          }}
          className={`absolute z-30 h-2.5 w-2.5 ${cls}`}
        />
      ))}

      {hint && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/78 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-lg backdrop-blur-md">
          <Check className="h-3 w-3 text-emerald-400" />
          {hint}
        </div>
      )}
    </div>
  );
};
