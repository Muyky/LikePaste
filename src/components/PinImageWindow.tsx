import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  GripHorizontal,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeftClose,
  PanelRightClose,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  ScanText,
  Type,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import {
  closePinnedCard,
  copyTextOnly,
  detachItemFromPinnedCard,
  dockPinnedCardStrip,
  getItemById,
  getPinnedCard,
  getSettings,
  openExternalUrl,
  openImageStudio,
  pasteItem,
  peekPinnedStrip,
  resizePinWindow,
  resolveImageSrc,
  revealInExplorer,
  subscribeSettingsUpdated,
  undockPinnedCard,
  updateItemContent,
  updatePinnedCard,
} from '../lib/api';
import { translate } from '../lib/i18n';
import { TYPE_META } from '../lib/itemUtils';
import type { AppLanguage, ClipboardItem, PinnedCard, ThemeMode } from '../types';
import { LiveTextImage } from './LiveTextImage';
import { looksLikeMarkdown, MarkdownView } from './MarkdownView';

const STICKY_THEMES = [
  { id: 'default', dot: '#64748B', light: 'bg-white/94 text-slate-800 border-slate-900/12', dark: 'dark:bg-zinc-900/94 dark:text-slate-100 dark:border-white/14' },
  { id: 'yellow', dot: '#F59E0B', light: 'bg-amber-50/96 text-amber-950 border-amber-400/35', dark: 'dark:bg-amber-950/92 dark:text-amber-50 dark:border-amber-400/30' },
  { id: 'blue', dot: '#3B82F6', light: 'bg-sky-50/96 text-sky-950 border-sky-400/35', dark: 'dark:bg-slate-900/94 dark:text-sky-50 dark:border-sky-400/30' },
  { id: 'green', dot: '#10B981', light: 'bg-emerald-50/96 text-emerald-950 border-emerald-400/35', dark: 'dark:bg-emerald-950/92 dark:text-emerald-50 dark:border-emerald-400/30' },
  { id: 'pink', dot: '#EC4899', light: 'bg-rose-50/96 text-rose-950 border-rose-400/35', dark: 'dark:bg-rose-950/92 dark:text-rose-50 dark:border-rose-400/30' },
  { id: 'purple', dot: '#8B5CF6', light: 'bg-violet-50/96 text-violet-950 border-violet-400/35', dark: 'dark:bg-violet-950/92 dark:text-violet-50 dark:border-violet-400/30' },
] as const;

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
  const [extraItems, setExtraItems] = useState<ClipboardItem[]>([]);
  const [imgVersion, setImgVersion] = useState<number>(0);
  const itemRef = useRef<ClipboardItem | null>(null);
  itemRef.current = item;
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
  const [capsuleSize, setCapsuleSize] = useState<{ w: number; h: number }>({ w: 220, h: 38 });
  const [renamingCapsule, setRenamingCapsule] = useState(false);
  const [capsuleNameDraft, setCapsuleNameDraft] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [mdRender, setMdRender] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [liveTextEnabled, setLiveTextEnabled] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [hint, setHint] = useState<string | null>(null);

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

  // Sync theme & display language
  useEffect(() => {
    const applyTheme = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && prefersDark));
    };
    void getSettings().then((s) => {
      applyTheme(s.theme);
      setLanguage(s.language || 'zh-CN');
    });
    let unsub: (() => void) | null = null;
    void subscribeSettingsUpdated((s) => {
      applyTheme(s.theme);
      setLanguage(s.language || 'zh-CN');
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
    let unsubCard: (() => void) | null = null;
    let unsubClip: (() => void) | null = null;
    void listen<{ form: string; edge?: 'left' | 'right' | null }>('pin-strip-changed', (ev) => {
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

    const hydrateExtras = async (ids?: number[]) => {
      if (!ids || ids.length === 0) {
        setExtraItems([]);
        return;
      }
      const fetched = await Promise.all(ids.map((eid) => getItemById(eid).catch(() => null)));
      setExtraItems(fetched.filter((x): x is ClipboardItem => x !== null));
    };

    void listen<PinnedCard>('pin-card-updated', (ev) => {
      if (ev.payload && ev.payload.id === cid) {
        setCard(ev.payload);
        void hydrateExtras(ev.payload.extraItemIds);
        flashHint(`已合并 (${1 + (ev.payload.extraItemIds?.length || 0)})`);
      }
    }).then((fn) => {
      unsubCard = fn;
    });

    // Live sync when original image or note is overwritten/edited
    void listen<ClipboardItem>('clipboard-updated', (ev) => {
      const updated = ev.payload;
      if (!updated) return;
      if (itemRef.current && updated.id === itemRef.current.id) {
        setItem(updated);
        setNoteDraft(updated.textContent);
        if (updated.contentType === 'image') {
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
      if (cid > 0) {
        const persisted = await getPinnedCard(cid).catch(() => null);
        if (persisted) {
          setCard(persisted);
          void hydrateExtras(persisted.extraItemIds);
          setOpacity(persisted.opacity || 1);
          setAlwaysOnTop(persisted.alwaysOnTop);
          setStickyColor(persisted.color || 'default');
          setCapsuleSize({ w: persisted.capsuleW || 220, h: persisted.capsuleH || 38 });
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
      }
      if (targetItemId > 0) {
        const found = await getItemById(targetItemId).catch(() => null);
        if (found) {
          setItem(found);
          setNoteDraft(found.textContent);
          setMdRender(
            (found.contentType === 'text' || found.contentType === 'code') &&
              looksLikeMarkdown(found.textContent)
          );
        }
      }
    };
    void loadData();
    return () => {
      unsubStrip?.();
      unsubCard?.();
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
        .catch(() => {});
    },
    [cardId]
  );

  const closeWindow = useCallback(() => {
    if (cardId > 0) {
      void closePinnedCard(cardId);
    } else {
      void getCurrentWindow().close();
    }
  }, [cardId]);

  const isImage = item?.contentType === 'image';

  // Reset to exact 1:1 native physical pixel size for razor-sharp clarity (image cards)
  const resetToNativeSize = useCallback(async () => {
    setCtxMenu(null);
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
    if (!ctxMenu) return;
    const dismiss = () => setCtxMenu(null);
    window.addEventListener('mousedown', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('mousedown', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [ctxMenu]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (renamingCapsule || editingNote) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (ctxMenu) {
          setCtxMenu(null);
          return;
        }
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
  }, [closeWindow, ctxMenu, liveTextEnabled, collapsed, isImage, flashHint, resetToNativeSize, renamingCapsule, editingNote]);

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
      setCtxMenu(null);
      setRenamingCapsule(false);
      setEditingNote(false);
      setStripPeeking(false);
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
    },
    [cardId, capsuleSize.w, capsuleSize.h]
  );

  const toggleCollapse = async () => {
    setCtxMenu(null);
    setRenamingCapsule(false);
    setEditingNote(false);
    setStripPeeking(false);
    try {
      if (!collapsed && !stripEdge) {
        savedSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
        await getCurrentWindow().setSize(new LogicalSize(capsuleSize.w, capsuleSize.h));
        setStripEdge(null);
        setCollapsed(true);
        persistCardPatch({ form: 'capsule', dockEdge: '' });
      } else if (stripEdge) {
        await undockToForm('card');
      } else {
        await getCurrentWindow().setSize(
          new LogicalSize(savedSizeRef.current.w, savedSizeRef.current.h)
        );
        setStripEdge(null);
        setCollapsed(false);
        persistCardPatch({ form: 'card', dockEdge: '' });
      }
    } catch {
      // Keep window state aligned if resize fails
    }
  };

  const dockToScreenEdge = async (edge: 'left' | 'right' | 'auto') => {
    if (cardId <= 0) return;
    setCtxMenu(null);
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
    }, 320);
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
      const nextW = Math.max(152, Math.min(380, capsuleSize.w + (grow ? 18 : -18)));
      const nextH = Math.max(32, Math.min(56, capsuleSize.h + (grow ? 2 : -2)));
      setCapsuleSize({ w: nextW, h: nextH });
      persistCardPatch({ capsuleW: nextW, capsuleH: nextH });
      try {
        await getCurrentWindow().setSize(new LogicalSize(nextW, nextH));
      } catch {
        // ignore
      }
    },
    [capsuleSize, persistCardPatch]
  );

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

  const commitNoteEdit = async () => {
    setEditingNote(false);
    if (!item || noteDraft === item.textContent) return;
    try {
      const updated = await updateItemContent(item.id, item.alias ?? null, noteDraft);
      setItem(updated);
      flashHint('已保存');
    } catch {
      // ignore
    }
  };

  const toggleLiveText = useCallback(() => {
    setCtxMenu(null);
    setLiveTextEnabled((prev) => {
      const next = !prev;
      flashHint(next ? '已开启选字模式' : '已切回拖动模式');
      return next;
    });
  }, [flashHint]);

  const startDrag = (
    e: React.MouseEvent,
    forceAllow = false,
    beforeDrag?: (altHeld: boolean) => Promise<void> | void
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, textarea, [data-pin-menu]')) return;
    if (liveTextEnabled && !forceAllow) return;

    const startX = e.screenX;
    const startY = e.screenY;
    const altHeld = e.altKey;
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

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 192;
    const menuH = isImage ? 290 : 250;
    const x = Math.max(6, Math.min(window.innerWidth - menuW - 6, e.clientX));
    const y = Math.max(6, Math.min(window.innerHeight - menuH - 6, e.clientY));
    setCtxMenu({ x, y });
  };

  const activeTheme = STICKY_THEMES.find((c) => c.id === stickyColor) ?? STICKY_THEMES[0];
  const contentDotColor =
    item?.contentType === 'color'
      ? item.textContent.trim()
      : item
        ? TYPE_META[item.contentType]?.color ?? activeTheme.dot
        : activeTheme.dot;

  const renderUnifiedContextMenu = () => {
    if (!ctxMenu || !item) return null;
    return (
      <div
        data-pin-menu="1"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }}
        className="fixed z-50 w-48 rounded-xl border border-white/15 bg-zinc-900/95 p-1 text-[11.5px] text-white/90 shadow-2xl backdrop-blur-xl"
      >
        {/* Unified Form Switcher */}
        <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-white/45 uppercase">
          形态切换
        </div>
        {(collapsed || stripEdge) && (
          <button
            type="button"
            onClick={() => void undockToForm('card')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
          >
            <Maximize2 className="h-3.5 w-3.5 text-sky-400" />
            {t('pin.expand')}
          </button>
        )}
        {(!collapsed || stripEdge) && (
          <button
            type="button"
            onClick={() =>
              stripEdge ? void undockToForm('capsule') : void toggleCollapse()
            }
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
          >
            <Minimize2 className="h-3.5 w-3.5 text-white/75" />
            {t('pin.toCapsule')}
          </button>
        )}
        {cardId > 0 && stripEdge !== 'left' && (
          <button
            type="button"
            onClick={() => void dockToScreenEdge('left')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
          >
            <PanelLeftClose className="h-3.5 w-3.5 text-white/75" />
            贴靠屏幕左边
          </button>
        )}
        {cardId > 0 && stripEdge !== 'right' && (
          <button
            type="button"
            onClick={() => void dockToScreenEdge('right')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
          >
            <PanelRightClose className="h-3.5 w-3.5 text-white/75" />
            贴靠屏幕右边
          </button>
        )}

        <div className="my-1 h-px bg-white/10" />

        {isImage && (
          <>
            <button
              type="button"
              onClick={toggleLiveText}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
            >
              <span className="flex items-center gap-2">
                <ScanText className="h-3.5 w-3.5 text-blue-400" />
                {t('pin.liveText')}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${liveTextEnabled ? 'bg-blue-500 text-white' : 'bg-white/10 text-white/55'}`}
              >
                {liveTextEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void resetToNativeSize()}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
            >
              <span className="flex items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5 text-white/70" />
                {t('pin.nativeSize')}
              </span>
              <span className="font-mono text-[9.5px] text-white/45">0</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            setCtxMenu(null);
            if (isImage) {
              void openImageStudio(item.id);
            } else {
              void undockToForm('card').then(() => setEditingNote(true));
            }
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
        >
          <Pencil className="h-3.5 w-3.5 text-white/75" />
          {t('pin.edit')}
        </button>

        <button
          type="button"
          onClick={async () => {
            setCtxMenu(null);
            if (isImage) {
              await pasteItem(item, false, false);
            } else {
              await copyTextOnly(noteDraft || item.textContent);
            }
            flashHint('已复制');
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
        >
          <Copy className="h-3.5 w-3.5 text-white/75" />
          {t('pin.copy')}
        </button>

        <button
          type="button"
          onClick={() => {
            setCtxMenu(null);
            toggleAlwaysOnTop();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/12"
        >
          {alwaysOnTop ? (
            <PinOff className="h-3.5 w-3.5 text-white/70" />
          ) : (
            <Pin className="h-3.5 w-3.5 text-sky-400" />
          )}
          {alwaysOnTop ? t('pin.normalLayer') : t('pin.topmost')}
        </button>

        <div className="my-1 h-px bg-white/10" />
        <button
          type="button"
          onClick={closeWindow}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-400 hover:bg-red-500/20"
        >
          <X className="h-3.5 w-3.5" />
          {t('pin.close')}
        </button>
      </div>
    );
  };

  if (!item) {
    return (
      <div className="flex h-screen w-screen items-center justify-center rounded-xl bg-zinc-900/85 text-xs text-white/75 backdrop-blur-xl">
        ...
      </div>
    );
  }

  // ---------- 0. Docked Screen Edge Strip Mode (single or multi-entry docked strip) ----------
  const allEntries: ClipboardItem[] = [item, ...extraItems];
  const isMultiEntry = allEntries.length > 1;

  if (stripEdge) {
    if (!stripPeeking) {
      return (
        <div
          onMouseEnter={handleStripMouseEnter}
          onMouseDown={(e) =>
            startDrag(e, true, (altHeld) => undockToForm(altHeld ? 'card' : 'capsule'))
          }
          onDoubleClick={() => void undockToForm('card')}
          onContextMenu={handleContextMenu}
          title={`${getCapsuleFallbackLabel(card, item)}${isMultiEntry ? ` 等 ${allEntries.length} 项` : ''} · 拖离取消贴边 · 双击展开`}
          className={[
            'flex h-screen w-screen cursor-grab flex-col items-center justify-center gap-1 border bg-zinc-900/80 backdrop-blur-xl transition-all hover:bg-zinc-900/94 active:cursor-grabbing',
            stripEdge === 'left'
              ? 'rounded-r-xl border-l-0 border-white/22'
              : 'rounded-l-xl border-r-0 border-white/22',
          ].join(' ')}
        >
          {isMultiEntry ? (
            <>
              <span className="text-[9px] font-bold text-white/90">{allEntries.length}</span>
              <div className="flex flex-col gap-0.5">
                {allEntries.slice(0, 4).map((entry) => (
                  <span
                    key={entry.id}
                    style={{
                      backgroundColor:
                        entry.contentType === 'color'
                          ? entry.textContent.trim()
                          : TYPE_META[entry.contentType]?.color ?? activeTheme.dot,
                    }}
                    className="h-2 w-1.5 rounded-full"
                  />
                ))}
              </div>
            </>
          ) : (
            <span
              style={{ backgroundColor: contentDotColor }}
              className="h-12 w-1.5 rounded-full shadow-sm"
            />
          )}
          {renderUnifiedContextMenu()}
        </div>
      );
    }

    if (isMultiEntry) {
      return (
        <div
          style={{ opacity }}
          onMouseEnter={handleStripMouseEnter}
          onMouseLeave={handleStripMouseLeave}
          onContextMenu={handleContextMenu}
          className={`flex h-screen w-screen flex-col overflow-hidden rounded-2xl border p-1.5 text-[11.5px] shadow-2xl backdrop-blur-2xl select-none ${activeTheme.light} ${activeTheme.dark}`}
        >
          <div
            onMouseDown={(e) =>
              startDrag(e, true, () => undockToForm('capsule'))
            }
            className="mb-1 flex h-6 shrink-0 cursor-grab items-center justify-between px-1.5 text-[10.5px] font-semibold opacity-75 active:cursor-grabbing"
          >
            <span>贴边合集 ({allEntries.length})</span>
            <button
              type="button"
              title={t('pin.close')}
              onClick={closeWindow}
              className="rounded-full p-0.5 hover:bg-red-500/80 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="shelf-scroll-y min-h-0 flex-1 space-y-1 overflow-y-auto">
            {allEntries.map((entry) => {
              const dot =
                entry.contentType === 'color'
                  ? entry.textContent.trim()
                  : TYPE_META[entry.contentType]?.color ?? activeTheme.dot;
              const label = getCapsuleFallbackLabel(null, entry);
              return (
                <div
                  key={entry.id}
                  onDoubleClick={() =>
                    void detachItemFromPinnedCard(cardId, entry.id, true)
                  }
                  className="group flex h-8 items-center justify-between gap-1.5 rounded-xl bg-black/[0.04] px-2 transition-colors hover:bg-black/[0.09] dark:bg-white/[0.05] dark:hover:bg-white/[0.11]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span
                      style={{ backgroundColor: dot }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    {renderPinTypeIcon(entry.contentType)}
                    <span className="truncate text-[11px] font-medium">{label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                    <button
                      type="button"
                      title="复制"
                      onClick={async () => {
                        if (entry.contentType === 'image') {
                          await pasteItem(entry, false, false);
                        } else {
                          await copyTextOnly(entry.textContent);
                        }
                        flashHint('已复制');
                      }}
                      className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/15"
                    >
                      <Copy className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      title="摘出为独立卡片"
                      onClick={() =>
                        void detachItemFromPinnedCard(cardId, entry.id, true)
                      }
                      className="rounded p-1 hover:bg-blue-500/20 hover:text-blue-500"
                    >
                      <Maximize2 className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      title="移除"
                      onClick={() =>
                        void detachItemFromPinnedCard(cardId, entry.id, false)
                      }
                      className="rounded p-1 hover:bg-red-500/20 hover:text-red-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {renderUnifiedContextMenu()}
        </div>
      );
    }

    return (
      <div
        style={{ opacity }}
        onMouseEnter={handleStripMouseEnter}
        onMouseLeave={handleStripMouseLeave}
        onMouseDown={(e) =>
          startDrag(e, true, (altHeld) => undockToForm(altHeld ? 'card' : 'capsule'))
        }
        onDoubleClick={() => void undockToForm('card')}
        onContextMenu={handleContextMenu}
        className={`flex h-screen w-screen cursor-grab items-center justify-between gap-2 rounded-full border px-3 text-[11.5px] font-medium shadow-xl backdrop-blur-2xl select-none active:cursor-grabbing ${activeTheme.light} ${activeTheme.dark}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            style={{ backgroundColor: contentDotColor }}
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/25"
          />
          {renderPinTypeIcon(item.contentType)}
          <span className="truncate">{getCapsuleFallbackLabel(card, item)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title={t('pin.expand')}
            onClick={() => void undockToForm('card')}
            className="rounded-full p-1 opacity-80 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="rounded-full p-1 opacity-75 hover:bg-red-500/80 hover:text-white hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        {renderUnifiedContextMenu()}
      </div>
    );
  }

  // ---------- 1. Capsule Mode (all card types, TYPE_META icon + color dot, 2 actions) ----------
  if (collapsed) {
    return (
      <div
        style={{ opacity }}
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
        title="拖到边缘贴边 · 滚轮调大小 · 双击展开"
        className={`flex h-screen w-screen cursor-move items-center justify-between gap-2 rounded-full border px-3 text-[11.5px] font-medium shadow-lg backdrop-blur-2xl select-none ${activeTheme.light} ${activeTheme.dark}`}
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
          {isMultiEntry && (
            <span className="mr-0.5 rounded-full bg-blue-500/18 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300">
              {allEntries.length}
            </span>
          )}
          {cardId > 0 && (
            <button
              type="button"
              title="贴边隐藏（自动就近贴靠左/右边缘）"
              onClick={() => void dockToScreenEdge('auto')}
              className="rounded-full p-1 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
            >
              <PanelRightClose className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            title={t('pin.expand')}
            onClick={() => void toggleCollapse()}
            className="rounded-full p-1 opacity-75 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="rounded-full p-1 opacity-75 hover:bg-red-500/80 hover:text-white hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        {renderUnifiedContextMenu()}
      </div>
    );
  }

  // ---------- 2. Image Pin Card Mode (1:1 crisp full-bleed + smooth zoom + optional Live Text) ----------
  if (isImage) {
    return (
      <div
        style={{ opacity }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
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
          'relative flex h-screen w-screen items-center justify-center overflow-hidden rounded-lg bg-zinc-950 select-none',
          liveTextEnabled ? 'cursor-text' : 'cursor-move',
        ].join(' ')}
      >
        {liveTextEnabled ? (
          <LiveTextImage
            item={item}
            interactive={true}
            autoFetchLayout={true}
            onItemUpdated={(updated) => setItem(updated)}
            onCopiedText={(txt) => flashHint(`${txt.length} 字`)}
          />
        ) : (
          <img
            key={`${item.textContent}-${imgVersion}`}
            src={resolveImageSrc(item.textContent, 2048)}
            alt={item.previewTitle || '悬浮贴图'}
            draggable={false}
            decoding="sync"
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
            'pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset',
            liveTextEnabled ? 'ring-blue-400/75' : 'ring-white/22',
          ].join(' ')}
        />

        {/* Floating Hover Pill */}
        <div
          onMouseDown={(e) => startDrag(e, true)}
          className={[
            'absolute top-2 left-1/2 z-30 flex -translate-x-1/2 cursor-move items-center gap-0.5 rounded-full border border-white/15 bg-zinc-900/85 px-1.5 py-1 text-white shadow-xl backdrop-blur-xl transition-all duration-150',
            hovered || liveTextEnabled
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-1.5 opacity-0',
          ].join(' ')}
        >
          <button
            type="button"
            title={t('pin.liveText')}
            onClick={toggleLiveText}
            className={[
              'rounded-full p-1.5 transition-colors',
              liveTextEnabled ? 'bg-blue-500 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white',
            ].join(' ')}
          >
            <ScanText className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={alwaysOnTop ? t('pin.topmost') : t('pin.normalLayer')}
            onClick={toggleAlwaysOnTop}
            className={[
              'rounded-full p-1.5 transition-colors',
              alwaysOnTop ? 'text-sky-400 hover:bg-white/15' : 'text-white/55 hover:bg-white/15',
            ].join(' ')}
          >
            {alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title={t('pin.copy')}
            onClick={async () => {
              await pasteItem(item, false, false);
              flashHint('已复制');
            }}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('pin.edit')}
            onClick={() => void openImageStudio(item.id)}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('pin.toCapsule')}
            onClick={() => void toggleCollapse()}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          {cardId > 0 && (
            <button
              type="button"
              title="贴边隐藏（一键就近贴靠左/右边缘）"
              onClick={() => void dockToScreenEdge('auto')}
              className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}
          <span className="mx-0.5 h-3.5 w-px bg-white/15" />
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="rounded-full p-1.5 text-white/80 hover:bg-red-500/85 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {renderUnifiedContextMenu()}

        {hint && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/78 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-lg backdrop-blur-md">
            <Check className="h-3 w-3 text-emerald-400" />
            {hint}
          </div>
        )}
      </div>
    );
  }

  // ---------- 3. General Desktop Sticky Card Mode (Text / Markdown / Code / Link / Color / Files) ----------
  const isEditable = item.contentType === 'text' || item.contentType === 'code' || item.contentType === 'link';

  return (
    <div
      style={{ opacity }}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      className={`relative flex h-screen w-screen flex-col overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-2xl ${activeTheme.light} ${activeTheme.dark}`}
    >
      {/* Draggable Sticky Header */}
      <header
        onMouseDown={(e) => startDrag(e, true)}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) void toggleCollapse();
        }}
        className="flex h-9 shrink-0 cursor-move items-center justify-between gap-2 border-b border-black/8 px-3 select-none dark:border-white/10"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            style={{ backgroundColor: activeTheme.dot }}
            className="h-2.5 w-2.5 shrink-0 rounded-full"
          />
          <span className="truncate text-[11.5px] font-semibold">
            {getCapsuleFallbackLabel(card, item)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {/* 6 Low-Saturation Sticky Color Dots */}
          <div className="mr-1 hidden items-center gap-1 sm:flex">
            {STICKY_THEMES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => changeStickyColor(c.id)}
                style={{ backgroundColor: c.dot }}
                className={[
                  'h-2.5 w-2.5 rounded-full transition-transform hover:scale-125',
                  stickyColor === c.id ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900' : 'opacity-65',
                ].join(' ')}
              />
            ))}
          </div>

          {isEditable && (
            <button
              type="button"
              title={editingNote ? t('pin.done') : t('pin.edit')}
              onClick={() => (editingNote ? void commitNoteEdit() : setEditingNote(true))}
              className={`rounded-md p-1 transition-colors ${editingNote ? 'bg-blue-500 text-white' : 'opacity-70 hover:bg-black/8 hover:opacity-100 dark:hover:bg-white/12'}`}
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          {(item.contentType === 'text' || item.contentType === 'code') && !editingNote && (
            <button
              type="button"
              title="Markdown"
              onClick={() => setMdRender((v) => !v)}
              className={`rounded-md p-1 transition-colors ${mdRender ? 'bg-blue-500/18 text-blue-500' : 'opacity-70 hover:bg-black/8 hover:opacity-100 dark:hover:bg-white/12'}`}
            >
              <Code2 className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            title={t('pin.copy')}
            onClick={async () => {
              await copyTextOnly(noteDraft || item.textContent);
              flashHint('已复制');
            }}
            className="rounded-md p-1 opacity-70 hover:bg-black/8 hover:opacity-100 dark:hover:bg-white/12"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={alwaysOnTop ? t('pin.topmost') : t('pin.normalLayer')}
            onClick={toggleAlwaysOnTop}
            className={`rounded-md p-1 transition-colors ${alwaysOnTop ? 'text-blue-500' : 'opacity-55 hover:opacity-100'}`}
          >
            {alwaysOnTop ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
          </button>
          <button
            type="button"
            title={t('pin.toCapsule')}
            onClick={() => void toggleCollapse()}
            className="rounded-md p-1 opacity-70 hover:bg-black/8 hover:opacity-100 dark:hover:bg-white/12"
          >
            <Minimize2 className="h-3 w-3" />
          </button>
          {cardId > 0 && (
            <button
              type="button"
              title="贴边隐藏（一键就近贴靠左/右边缘）"
              onClick={() => void dockToScreenEdge('auto')}
              className="rounded-md p-1 opacity-70 hover:bg-black/8 hover:opacity-100 dark:hover:bg-white/12"
            >
              <PanelRightClose className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            title={t('pin.close')}
            onClick={closeWindow}
            className="rounded-md p-1 opacity-70 hover:bg-red-500/80 hover:text-white hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </header>

      {/* Sticky Card Body */}
      <div
        style={{ fontSize: `${noteFontSize}px` }}
        className="shelf-scroll-y min-h-0 flex-1 overflow-auto p-3.5"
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
            className="h-full min-h-[160px] w-full resize-none bg-transparent font-mono leading-relaxed outline-none"
          />
        ) : mdRender ? (
          <div onDoubleClick={() => setEditingNote(true)} className="cursor-text">
            <MarkdownView content={noteDraft} />
          </div>
        ) : (
          <div
            data-user-content="1"
            onDoubleClick={() => isEditable && setEditingNote(true)}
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

      {/* Explicit Form Switcher Grip (bottom-right) */}
      <button
        type="button"
        title="形态切换 / 贴边"
        onClick={(e) => {
          e.stopPropagation();
          setCtxMenu({
            x: Math.max(6, window.innerWidth - 198),
            y: Math.max(6, window.innerHeight - 256),
          });
        }}
        className="absolute right-2 bottom-2 z-20 rounded-md p-1 opacity-35 transition-opacity hover:bg-black/8 hover:opacity-90 dark:hover:bg-white/12"
      >
        <GripHorizontal className="h-3.5 w-3.5" />
      </button>

      {renderUnifiedContextMenu()}

      {hint && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/78 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-lg backdrop-blur-md">
          <Check className="h-3 w-3 text-emerald-400" />
          {hint}
        </div>
      )}
    </div>
  );
};
