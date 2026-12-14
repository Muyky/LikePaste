import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Eye, Minimize2, PictureInPicture2, Trash2, X } from 'lucide-react';
import {
  deleteItem,
  getSettings,
  hideImageQuickAccess,
  notifyWindowReady,
  openPinImageWindow,
  openQuickLookById,
  resizeImageQuickAccessStack,
  resolveImageSrc,
  saveItemImageToDesktop,
  startNativeFileDrag,
  subscribeImageQuickAccessClear,
  subscribeImageQuickAccessShow,
  subscribeImageQuickAccessShowBatch,
  subscribeItemDeleted,
  subscribeSettingsUpdated,
  takePendingImageQa,
} from '../lib/api';
import type { ImageQuickAccessPayload, ThemeMode } from '../types';
import { useTheme } from '../hooks/useTheme';
import {
  applyPinAllOutcome,
  formatPinErrorMessage,
  mergeQaBatch,
  type QaStackCard,
} from '../lib/imageQuickAccessState';

type StackCard = QaStackCard;

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

const CARD_GAP = 12;
const SHADOW_PAD = 32; // 16px transparent margin on each side so soft outer shadow never clips

function computeCardDisplaySize(
  imgW: number,
  imgH: number,
  compact = false,
  scale = 1
): { w: number; h: number } {
  const s = Math.max(0.58, Math.min(1, scale));
  if (!imgW || !imgH) {
    return compact
      ? { w: Math.round(220 * s), h: Math.round(132 * s) }
      : { w: Math.round(240 * s), h: Math.round(152 * s) };
  }
  const maxW = Math.round((compact ? 260 : 300) * s);
  const maxH = Math.round((compact ? 156 : 240) * s);
  const minW = Math.round((compact ? 156 : 184) * s);
  const minH = Math.round((compact ? 88 : 112) * s);
  const fit = Math.min(maxW / imgW, maxH / imgH, 1);
  let w = imgW * fit;
  let h = imgH * fit;
  if (w < minW && h < minH) {
    const up = Math.min(Math.max(minW / w, minH / h), Math.min(maxW / w, maxH / h));
    w *= up;
    h *= up;
  }
  return {
    w: Math.round(Math.max(minW, Math.min(maxW, w))),
    h: Math.round(Math.max(minH, Math.min(maxH, h))),
  };
}

interface QuickAccessCardProps {
  card: StackCard;
  compact: boolean;
  cardScale: number;
  busy?: boolean;
  stackPaused: boolean;
  syncResetNonce: number;
  syncTimer: boolean;
  registerCardEl: (uid: string, el: HTMLDivElement | null) => void;
  onDismiss: (uid: string) => void;
  onPin: (card: StackCard, rect?: { left: number; top: number }) => void;
  onCapsule: (card: StackCard, rect?: { left: number; top: number }) => void;
  onPreview: (card: StackCard) => void;
  onSave: (card: StackCard) => void;
  onDelete: (card: StackCard) => void;
}

const QuickAccessCard: React.FC<QuickAccessCardProps> = ({
  card,
  compact,
  cardScale,
  busy = false,
  stackPaused,
  syncResetNonce,
  syncTimer,
  registerCardEl,
  onDismiss,
  onPin,
  onCapsule,
  onPreview,
  onSave,
  onDelete,
}) => {
  const [hovered, setHovered] = useState(false);
  const [draining, setDraining] = useState(false);
  const [draggingOut, setDraggingOut] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(card.durationMs || 5000);
  const startedAtRef = useRef<number>(Date.now());
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const startTimer = useCallback(
    (ms: number) => {
      clearTimer();
      remainingRef.current = Math.max(800, ms);
      startedAtRef.current = Date.now();
      timerRef.current = window.setTimeout(() => {
        onDismiss(card.uid);
      }, remainingRef.current);
    },
    [clearTimer, onDismiss, card.uid]
  );

  useEffect(() => {
    if (!syncTimer || syncResetNonce === 0 || card.closing) return;
    remainingRef.current = card.durationMs || 5000;
    if (!stackPaused && !hovered) {
      setDraining(false);
      const raf = requestAnimationFrame(() => setDraining(true));
      startTimer(remainingRef.current);
      return () => cancelAnimationFrame(raf);
    }
  }, [syncResetNonce, syncTimer, card.durationMs, card.closing, stackPaused, hovered, startTimer]);

  useEffect(() => {
    if (stackPaused) {
      setDraining(false);
      if (timerRef.current) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(1500, remainingRef.current - elapsed);
        clearTimer();
      }
    } else if (!hovered && !card.closing) {
      const raf = requestAnimationFrame(() => setDraining(true));
      startTimer(remainingRef.current);
      return () => cancelAnimationFrame(raf);
    }
  }, [stackPaused, hovered, card.closing, startTimer, clearTimer]);

  const handleMouseEnter = () => {
    setHovered(true);
    setDraining(false);
    if (timerRef.current) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(1500, remainingRef.current - elapsed);
      clearTimer();
    }
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (!card.closing) {
      requestAnimationFrame(() => setDraining(true));
      startTimer(remainingRef.current);
    }
  };

  const handleThumbPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
    draggedRef.current = false;
  };

  const handleThumbPointerMove = (e: React.PointerEvent) => {
    if (!pointerDownRef.current || draggedRef.current) return;
    const dist = Math.hypot(
      e.clientX - pointerDownRef.current.x,
      e.clientY - pointerDownRef.current.y
    );
    if (dist > 6) {
      draggedRef.current = true;
      pointerDownRef.current = null;
      clearTimer();
      setDraggingOut(true);
      void startNativeFileDrag(card.imagePath).finally(() => {
        setDraggingOut(false);
        startTimer(2600);
      });
    }
  };

  const handleThumbPointerUp = () => {
    const wasClick = Boolean(pointerDownRef.current) && !draggedRef.current;
    pointerDownRef.current = null;
    if (wasClick) {
      onPreview(card);
    }
  };

  const cardSize = computeCardDisplaySize(card.width, card.height, compact, cardScale);
  const [fallbackRawSrc, setFallbackRawSrc] = useState(false);

  return (
    <div
      ref={(el) => {
        cardRef.current = el;
        registerCardEl(card.uid, el);
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        width: cardSize.w,
        height: cardSize.h,
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={[
        'group relative flex shrink-0 flex-col overflow-hidden rounded-2xl bg-zinc-950/95 shadow-[0_14px_34px_rgba(0,0,0,0.46),0_2px_8px_rgba(0,0,0,0.28)] ring-1 ring-inset ring-white/18 transition-all duration-250',
        card.closing
          ? 'translate-x-5 scale-95 opacity-0'
          : 'translate-x-0 scale-100 opacity-100',
        draggingOut ? 'ring-2 ring-sky-400/85' : '',
      ].join(' ')}
    >
      {/* Draggable / Clickable Full-Bleed Image Surface */}
      <div
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={handleThumbPointerUp}
        onPointerCancel={() => {
          pointerDownRef.current = null;
        }}
        title="按住拖出直接粘贴到外部软件 · 单击预览"
        className="relative flex h-full w-full cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
      >
        <img
          src={fallbackRawSrc ? resolveImageSrc(card.imagePath) : resolveImageSrc(card.imagePath, 480)}
          alt="剪贴板图片"
          draggable={false}
          onError={() => {
            if (!fallbackRawSrc) setFallbackRawSrc(true);
          }}
          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
        />
        {/* Subtle bottom vignette to anchor floating glass dock */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/62 via-black/18 to-transparent" />
      </div>

      {/* Circular Countdown Ring around Top-Right Close Button */}
      <button
        type="button"
        onClick={() => onDismiss(card.uid)}
        title="关闭"
        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white/90 backdrop-blur-md transition-colors hover:bg-black/80 hover:text-white"
      >
        <svg className="pointer-events-none absolute inset-0 h-6 w-6 -rotate-90" viewBox="0 0 24 24">
          <circle
            cx="12"
            cy="12"
            r={RING_R}
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.8"
          />
          <circle
            cx="12"
            cy="12"
            r={RING_R}
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray={RING_C}
            strokeDashoffset={hovered || !draining ? 0 : RING_C}
            style={{
              transition:
                hovered || !draining
                  ? 'none'
                  : `stroke-dashoffset ${remainingRef.current}ms linear`,
            }}
          />
        </svg>
        <X className="relative h-3 w-3" />
      </button>

      {/* Transient Status Pill */}
      {card.statusMsg && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-black/82 px-3 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {card.statusMsg}
        </div>
      )}

      {/* Sleek Frosted Glass Floating Dock: Preview / Pin / Capsule | Save / Delete */}
      <div className="pointer-events-none absolute right-2 bottom-2.5 left-2 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-white/16 bg-zinc-900/76 px-1.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.48)] ring-1 ring-inset ring-white/10 backdrop-blur-2xl transition-all duration-200 group-hover:border-white/25 group-hover:bg-zinc-900/90">
          <button
            type="button"
            onClick={() => onPreview(card)}
            title="预览与编辑 (Space)"
            aria-label="预览"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/85 transition-all hover:scale-105 hover:bg-white/16 hover:text-white"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const r = cardRef.current?.getBoundingClientRect();
              onPin(card, r ? { left: r.left, top: r.top } : undefined);
            }}
            title="悬浮贴图置顶到屏幕"
            aria-label="悬浮贴图"
            className="flex h-7 w-7 items-center justify-center rounded-full text-sky-400 transition-all hover:scale-105 hover:bg-sky-500/20 hover:text-sky-300 disabled:pointer-events-none disabled:opacity-45"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const r = cardRef.current?.getBoundingClientRect();
              onCapsule(card, r ? { left: r.left, top: r.top } : undefined);
            }}
            title="直接转化为悬浮胶囊"
            aria-label="悬浮胶囊"
            className="flex h-7 w-7 items-center justify-center rounded-full text-violet-400 transition-all hover:scale-105 hover:bg-violet-500/20 hover:text-violet-300 disabled:pointer-events-none disabled:opacity-45"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-white/16" />
          <button
            type="button"
            onClick={() => onSave(card)}
            title="静默保存图片到指定目录（默认桌面）"
            aria-label="保存图片"
            className="flex h-7 w-7 items-center justify-center rounded-full text-emerald-400 transition-all hover:scale-105 hover:bg-emerald-500/20 hover:text-emerald-300"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(card)}
            title="删除此图片记录"
            aria-label="删除图片"
            className="flex h-7 w-7 items-center justify-center rounded-full text-rose-400 transition-all hover:scale-105 hover:bg-rose-500/20 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const ImageQuickAccessWindow: React.FC = () => {
  const [cards, setCards] = useState<StackCard[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [stackHovered, setStackHovered] = useState(false);
  const [syncTimer, setSyncTimer] = useState(false);
  const [maxCards, setMaxCards] = useState(3);
  const maxCardsRef = useRef(3);
  const [syncResetNonce, setSyncResetNonce] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [language, setLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [pinningUids, setPinningUids] = useState<Set<string>>(() => new Set());
  const [pinningAll, setPinningAll] = useState(false);
  const pinningUidsRef = useRef<Set<string>>(new Set());
  const pinningAllRef = useRef(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const cardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const formatPinError = useCallback(
    (err: unknown): string => formatPinErrorMessage(err, language),
    [language]
  );

  const showBannerError = useCallback((msg: string) => {
    setBannerError(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerError(null);
      bannerTimerRef.current = null;
    }, 3200);
  }, []);

  const registerCardEl = useCallback((uid: string, el: HTMLDivElement | null) => {
    if (el) cardElsRef.current.set(uid, el);
    else cardElsRef.current.delete(uid);
  }, []);

  useTheme(theme);

  const activeCards = cards.filter((c) => !c.closing);
  const compactMode = activeCards.length >= 3;
  const stackScale = React.useMemo(() => {
    if (cards.length === 0) return 1;
    const baseSizes = cards.map((c) => computeCardDisplaySize(c.width, c.height, compactMode, 1));
    const headerExtra = activeCards.length >= 2 || bannerError ? 40 : 0;
    const gapsH = Math.max(0, baseSizes.length - 1) * CARD_GAP;
    const rawCardsH = baseSizes.reduce((acc, s) => acc + s.h, 0);
    const availH = Math.max(360, Math.floor((window.screen?.availHeight || 900) * 0.8));
    const maxCardsBudget = availH - SHADOW_PAD - headerExtra - gapsH;
    if (rawCardsH <= maxCardsBudget || rawCardsH <= 0) return 1;
    return Math.max(0.62, Math.min(1, maxCardsBudget / rawCardsH));
  }, [cards, activeCards.length, compactMode, bannerError]);

  // Keep native window tightly sized to exact aspect-ratio card stack + soft shadow margin
  useEffect(() => {
    if (!initialized) return;
    if (cards.length === 0) {
      setStackHovered(false);
      void hideImageQuickAccess();
    } else {
      const sizes = cards.map((c) =>
        computeCardDisplaySize(c.width, c.height, compactMode, stackScale)
      );
      const maxW = Math.max(...sizes.map((s) => s.w));
      const headerExtra = activeCards.length >= 2 || bannerError ? 40 : 0;
      const sumH =
        sizes.reduce((acc, s) => acc + s.h, 0) +
        Math.max(0, sizes.length - 1) * CARD_GAP +
        headerExtra;
      void resizeImageQuickAccessStack(cards.length, maxW + SHADOW_PAD, sumH + SHADOW_PAD);
    }
  }, [initialized, cards, activeCards.length, compactMode, stackScale, bannerError]);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const pushQaBatch = (batch: ImageQuickAccessPayload[]) => {
      if (batch.length === 0) return;
      const now = Date.now();
      setCards((prev) => mergeQaBatch(prev, batch, maxCardsRef.current, now));
      setBannerError(null);
      setSyncResetNonce((n) => n + 1);
    };

    void (async () => {
      try {
        const [settingsRes, unSettings, unShow, unBatch, unClear, unDeleted] = await Promise.all([
          getSettings().catch(() => null),
          subscribeSettingsUpdated((s) => {
            setTheme(s.theme);
            setLanguage(s.language === 'en-US' ? 'en-US' : 'zh-CN');
            setSyncTimer(s.imageQuickAccessSyncTimer === true);
            const cap = Math.max(1, Math.min(8, s.imageQuickAccessMaxCards ?? 3));
            maxCardsRef.current = cap;
            setMaxCards(cap);
            setCards((prev) => (prev.length > cap ? prev.slice(-cap) : prev));
          }).catch(() => () => {}),
          subscribeImageQuickAccessShow((next) => pushQaBatch([next])).catch(() => () => {}),
          subscribeImageQuickAccessShowBatch(pushQaBatch).catch(() => () => {}),
          subscribeImageQuickAccessClear(() => {
            setCards([]);
            setStackHovered(false);
            setBannerError(null);
          }).catch(() => () => {}),
          subscribeItemDeleted((deletedIds) => {
            const idSet = new Set(deletedIds);
            setCards((prev) => prev.filter((c) => !idSet.has(c.itemId)));
          }).catch(() => () => {}),
        ]);

        if (cancelled) {
          unSettings();
          unShow();
          unBatch();
          unClear();
          unDeleted();
          return;
        }
        unsubs.push(unSettings, unShow, unBatch, unClear, unDeleted);

        if (settingsRes) {
          setTheme(settingsRes.theme);
          setLanguage(settingsRes.language === 'en-US' ? 'en-US' : 'zh-CN');
          setSyncTimer(settingsRes.imageQuickAccessSyncTimer === true);
          const cap = Math.max(1, Math.min(8, settingsRes.imageQuickAccessMaxCards ?? 3));
          maxCardsRef.current = cap;
          setMaxCards(cap);
        }

        const pendingList = await takePendingImageQa().catch(() => []);
        if (cancelled) return;
        if (pendingList.length > 0) {
          pushQaBatch(pendingList);
        }
      } finally {
        if (!cancelled) {
          setInitialized(true);
          await notifyWindowReady('image_quick_access').catch(() => {});
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const fn of unsubs) fn();
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    };
  }, []);

  const removeCard = useCallback((uid: string) => {
    setCards((prev) => prev.filter((c) => c.uid !== uid));
  }, []);

  const handleDismiss = useCallback(
    (uid: string, immediate = false) => {
      if (immediate) {
        removeCard(uid);
        return;
      }
      setCards((prev) => prev.map((c) => (c.uid === uid ? { ...c, closing: true } : c)));
      window.setTimeout(() => {
        removeCard(uid);
      }, 180);
    },
    [removeCard]
  );

  const launchPin = useCallback(
    async (card: StackCard, isCapsule: boolean, rect?: { left: number; top: number }) => {
      if (pinningAllRef.current || pinningUidsRef.current.has(card.uid)) return;
      pinningUidsRef.current.add(card.uid);
      setPinningUids(new Set(pinningUidsRef.current));
      const sz = computeCardDisplaySize(card.width, card.height, compactMode, stackScale);
      try {
        await openPinImageWindow(card.itemId, isCapsule, sz.w, sz.h, undefined, rect?.top);
        removeCard(card.uid);
      } catch (e) {
        const msg = formatPinError(e);
        showBannerError(msg);
        setCards((prev) =>
          prev.map((c) => (c.uid === card.uid ? { ...c, statusMsg: msg } : c))
        );
        window.setTimeout(() => {
          setCards((prev) =>
            prev.map((c) => (c.uid === card.uid ? { ...c, statusMsg: null } : c))
          );
        }, 2000);
      } finally {
        pinningUidsRef.current.delete(card.uid);
        setPinningUids(new Set(pinningUidsRef.current));
      }
    },
    [compactMode, stackScale, removeCard, showBannerError, formatPinError]
  );

  const handlePin = useCallback(
    (card: StackCard, rect?: { left: number; top: number }) => {
      void launchPin(card, false, rect);
    },
    [launchPin]
  );

  const handlePinAll = useCallback(async () => {
    if (pinningAllRef.current || pinningUidsRef.current.size > 0) return;
    const snapshot = cards.filter((c) => !c.closing);
    if (snapshot.length === 0) return;

    pinningAllRef.current = true;
    setPinningAll(true);
    const succeededUids = new Set<string>();
    const failedUids = new Set<string>();
    let firstErr: string | null = null;
    try {
      for (const card of snapshot) {
        const sz = computeCardDisplaySize(card.width, card.height, compactMode, stackScale);
        try {
          await openPinImageWindow(card.itemId, false, sz.w, sz.h);
          succeededUids.add(card.uid);
        } catch (e) {
          failedUids.add(card.uid);
          if (!firstErr) firstErr = formatPinError(e);
        }
      }
      const failBadge = firstErr ?? (language === 'en-US' ? 'Pin failed' : '贴图失败');
      setCards((prev) => applyPinAllOutcome(prev, succeededUids, failedUids, failBadge));
      if (failedUids.size > 0) {
        showBannerError(firstErr ?? (language === 'en-US' ? 'Some images failed to pin' : '部分图片贴图失败'));
        window.setTimeout(() => {
          setCards((prev) =>
            prev.map((c) => (failedUids.has(c.uid) ? { ...c, statusMsg: null } : c))
          );
        }, 2200);
      }
    } finally {
      pinningAllRef.current = false;
      setPinningAll(false);
    }
  }, [cards, compactMode, stackScale, showBannerError, formatPinError, language]);

  const handleClearAll = useCallback(() => {
    if (pinningAllRef.current || pinningUidsRef.current.size > 0) return;
    setCards([]);
    setBannerError(null);
  }, []);

  const handleCapsule = useCallback(
    (card: StackCard, rect?: { left: number; top: number }) => {
      void launchPin(card, true, rect);
    },
    [launchPin]
  );

  const handleDelete = useCallback(
    (card: StackCard) => {
      handleDismiss(card.uid, true);
      void deleteItem(card.itemId).catch(() => {});
    },
    [handleDismiss]
  );

  const handlePreview = useCallback(
    (card: StackCard) => {
      handleDismiss(card.uid, true);
      void openQuickLookById(card.itemId, 'preview');
    },
    [handleDismiss]
  );

  // Support Space key to QuickLook preview the latest active stacked image while overlay is active
  useEffect(() => {
    if (activeCards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        const latest = activeCards[activeCards.length - 1];
        if (latest) handlePreview(latest);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        const latest = activeCards[activeCards.length - 1];
        if (latest) handleDismiss(latest.uid, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCards, handlePreview, handleDismiss]);

  const handleSave = useCallback((card: StackCard) => {
    void saveItemImageToDesktop(card.itemId)
      .then(() => {
        setCards((prev) =>
          prev.map((c) => (c.uid === card.uid ? { ...c, statusMsg: '已保存图片' } : c))
        );
        window.setTimeout(() => {
          setCards((prev) =>
            prev.map((c) => (c.uid === card.uid ? { ...c, statusMsg: null } : c))
          );
        }, 1400);
      })
      .catch(() => {});
  }, []);

  if (cards.length === 0) return null;

  return (
    <div
      onMouseEnter={() => setStackHovered(true)}
      onMouseLeave={() => setStackHovered(false)}
      className="shelf-scroll-y h-screen w-screen overflow-x-hidden overflow-y-auto bg-transparent p-4 select-none"
    >
      <div className="flex min-h-full w-full flex-col items-end gap-3">
        <div className="mt-auto" />
        {(activeCards.length >= 2 || bannerError) && (
          <div className="sticky top-0 z-20 flex max-w-full shrink-0 items-center gap-2 rounded-full border border-white/16 bg-zinc-900/86 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg ring-1 ring-inset ring-white/10 backdrop-blur-2xl">
            {bannerError ? (
              <span className="truncate text-rose-300" title={bannerError}>
                {bannerError}
              </span>
            ) : (
              <span className="text-white/80 tabular-nums">{`${activeCards.length}/${maxCards} 张图片`}</span>
            )}
            {activeCards.length >= 2 && (
              <button
                type="button"
                disabled={pinningAll || pinningUids.size > 0}
                onClick={() => void handlePinAll()}
                className="shrink-0 rounded-full bg-sky-500/25 px-2 py-0.5 text-[10.5px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/40 hover:text-white disabled:pointer-events-none disabled:opacity-45"
              >
                全部贴图
              </button>
            )}
            <button
              type="button"
              disabled={pinningAll || pinningUids.size > 0}
              onClick={handleClearAll}
              className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] text-white/75 transition-colors hover:bg-white/20 hover:text-white disabled:pointer-events-none disabled:opacity-45"
            >
              全部关闭
            </button>
          </div>
        )}
        {cards.map((card) => (
          <QuickAccessCard
            key={card.uid}
            card={card}
            compact={compactMode}
            cardScale={stackScale}
            busy={pinningAll || pinningUids.has(card.uid)}
            stackPaused={syncTimer ? stackHovered : false}
            syncResetNonce={syncResetNonce}
            syncTimer={syncTimer}
            registerCardEl={registerCardEl}
            onDismiss={handleDismiss}
            onPin={handlePin}
            onCapsule={handleCapsule}
            onPreview={handlePreview}
            onSave={handleSave}
            onDelete={handleDelete}
          />
        ))}
      </div>
    </div>
  );
};
