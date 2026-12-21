import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Minimize2, PictureInPicture2, Trash2, X } from 'lucide-react';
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
import type { CardSurfaceStyle, ImageQuickAccessPayload, ThemeMode } from '../types';
import { useTheme } from '../hooks/useTheme';
import {
  applyPinAllOutcome,
  computeCardDisplaySize,
  computeQaStackLayout,
  formatPinErrorMessage,
  mergeQaBatch,
  type QaStackCard,
} from '../lib/imageQuickAccessState';

type StackCard = QaStackCard;

const RING_R = 11.5;
const RING_C = 2 * Math.PI * RING_R;

interface QuickAccessCardProps {
  card: StackCard;
  compact: boolean;
  cardScale: number;
  language: 'zh-CN' | 'en-US';
  busy?: boolean;
  surfaceStyle?: CardSurfaceStyle;
  pinCardsEnabled: boolean;
  imageEditorEnabled: boolean;
  stackPaused: boolean;
  syncResetNonce: number;
  blurResetNonce: number;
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
  language,
  busy = false,
  surfaceStyle = 'solid',
  pinCardsEnabled,
  imageEditorEnabled,
  stackPaused,
  syncResetNonce,
  blurResetNonce,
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
    if (blurResetNonce === 0) return;
    setHovered(false);
  }, [blurResetNonce]);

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
  const isEn = language === 'en-US';
  const showLabels = cardSize.w >= 200;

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
        surfaceStyle === 'solid'
          ? 'group relative flex shrink-0 flex-col overflow-hidden rounded-2xl bg-zinc-900/60 shadow-[0_14px_34px_rgba(0,0,0,0.46),0_2px_8px_rgba(0,0,0,0.28)] ring-1 ring-inset ring-white/18 backdrop-blur-xl transition-all duration-250'
          : 'group relative flex shrink-0 flex-col overflow-hidden rounded-[8px] bg-zinc-900/56 shadow-[0_14px_34px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.26)] ring-1 ring-inset ring-white/40 backdrop-blur-xl transition-all duration-250 dark:ring-white/22',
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
        title={
          isEn
            ? imageEditorEnabled
              ? 'Drag out to paste directly · Click to preview & edit'
              : 'Drag out to paste directly · Click to preview'
            : imageEditorEnabled
              ? '按住拖出直接粘贴到外部软件 · 单击预览与编辑'
              : '按住拖出直接粘贴到外部软件 · 单击预览'
        }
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
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/28 via-black/8 to-transparent" />
      </div>

      {/* Top-Left Standalone Frosted-Glass Download Orb */}
      <button
        type="button"
        onClick={() => onSave(card)}
        title={isEn ? 'Save image to folder (Desktop by default)' : '静默保存图片到指定目录（默认桌面）'}
        aria-label={isEn ? 'Save image' : '保存图片'}
        className="absolute top-3 left-3 z-30 flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/26 bg-zinc-950/40 text-white/90 shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105 hover:bg-white/22 hover:text-white"
      >
        <Download className="h-4 w-4" />
      </button>

      {/* Top-Right Standalone Frosted-Glass Orbs: Delete + Countdown Close Ring */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onDelete(card)}
          title={isEn ? 'Delete this image item' : '删除此图片记录'}
          aria-label={isEn ? 'Delete image' : '删除图片'}
          className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/26 bg-zinc-950/40 text-white/85 shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105 hover:border-red-300/60 hover:bg-red-500/75 hover:text-white"
        >
          <Trash2 className="h-[15px] w-[15px]" />
        </button>
        <button
          type="button"
          onClick={() => onDismiss(card.uid)}
          title={isEn ? 'Close' : '关闭'}
          aria-label={isEn ? 'Close' : '关闭'}
          className="relative flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/26 bg-zinc-950/40 text-white/90 shadow-[0_6px_16px_-3px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:scale-105 hover:bg-white/20"
        >
          <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 30 30">
            <circle
              cx="15"
              cy="15"
              r={RING_R}
              fill="none"
              stroke="rgba(255,255,255,0.20)"
              strokeWidth="1.8"
            />
            <circle
              cx="15"
              cy="15"
              r={RING_R}
              fill="none"
              stroke="rgba(255,255,255,0.88)"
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
          <X className="relative h-3.5 w-3.5" />
        </button>
      </div>

      {/* Transient Status Pill */}
      {card.statusMsg && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-white/24 bg-zinc-950/60 px-3 py-1 text-[11px] font-semibold text-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl backdrop-saturate-150">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {card.statusMsg}
        </div>
      )}

      {/* Sleek Frosted-Glass Bottom Dock: Pin / Capsule (compact labels >= 200px) */}
      {pinCardsEnabled && (
        <div className="pointer-events-none absolute right-2 bottom-2.5 left-2 flex justify-center">
          <div
            className={[
              'pointer-events-auto flex items-center gap-1 rounded-full border border-white/24 bg-zinc-950/42 py-1 shadow-[0_8px_24px_-4px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-200 group-hover:border-white/32',
              showLabels ? 'px-2.5' : 'px-2',
            ].join(' ')}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const r = cardRef.current?.getBoundingClientRect();
                onPin(card, r ? { left: r.left, top: r.top } : undefined);
              }}
              title={isEn ? 'Pin floating image on screen' : '悬浮贴图置顶到屏幕'}
              aria-label={isEn ? 'Pin' : '悬浮贴图'}
              className={[
                'flex h-7 items-center justify-center rounded-full text-[11px] font-medium whitespace-nowrap text-white/90 transition-colors hover:bg-white/20 hover:text-white disabled:pointer-events-none disabled:opacity-45',
                showLabels ? 'gap-1.5 px-2' : 'w-7',
              ].join(' ')}
            >
              <PictureInPicture2 className="h-[15px] w-[15px]" />
              {showLabels && <span>{isEn ? 'Pin' : '贴图'}</span>}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const r = cardRef.current?.getBoundingClientRect();
                onCapsule(card, r ? { left: r.left, top: r.top } : undefined);
              }}
              title={isEn ? 'Collapse to floating capsule' : '直接转化为悬浮胶囊'}
              aria-label={isEn ? 'Capsule' : '悬浮胶囊'}
              className={[
                'flex h-7 items-center justify-center rounded-full text-[11px] font-medium whitespace-nowrap text-white/90 transition-colors hover:bg-white/20 hover:text-white disabled:pointer-events-none disabled:opacity-45',
                showLabels ? 'gap-1.5 px-2' : 'w-7',
              ].join(' ')}
            >
              <Minimize2 className="h-[15px] w-[15px]" />
              {showLabels && <span>{isEn ? 'Capsule' : '胶囊'}</span>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const ImageQuickAccessWindow: React.FC<{ embedded?: boolean }> = ({
  embedded = false,
}) => {
  const [cards, setCards] = useState<StackCard[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [stackHovered, setStackHovered] = useState(false);
  const [syncTimer, setSyncTimer] = useState(false);
  const [maxCards, setMaxCards] = useState(3);
  const maxCardsRef = useRef(3);
  const [syncResetNonce, setSyncResetNonce] = useState(0);
  const [blurResetNonce, setBlurResetNonce] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [cardSurfaceStyle, setCardSurfaceStyle] = useState<CardSurfaceStyle>('solid');
  const [language, setLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [pinCardsEnabled, setPinCardsEnabled] = useState(true);
  const [imageEditorEnabled, setImageEditorEnabled] = useState(false);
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
  const stackLayout = React.useMemo(
    () =>
      computeQaStackLayout(
        cards,
        activeCards.length,
        Boolean(bannerError),
        window.screen?.availHeight || 900
      ),
    [cards, activeCards.length, bannerError]
  );
  const compactMode = stackLayout.compactMode;
  const stackScale = stackLayout.scale;

  // Keep native window tightly sized to exact aspect-ratio card stack + soft shadow margin
  useEffect(() => {
    if (!initialized) return;
    if (cards.length === 0) {
      setStackHovered(false);
      void hideImageQuickAccess();
    } else {
      void resizeImageQuickAccessStack(cards.length, stackLayout.width, stackLayout.height);
    }
  }, [initialized, cards.length, stackLayout.width, stackLayout.height]);

  useEffect(() => {
    const onBlur = () => {
      setStackHovered(false);
      setBlurResetNonce((n) => n + 1);
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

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
            setCardSurfaceStyle(s.cardSurfaceStyle || 'solid');
            setLanguage(s.language === 'en-US' ? 'en-US' : 'zh-CN');
            setSyncTimer(s.imageQuickAccessSyncTimer === true);
            setPinCardsEnabled(s.pinCardsEnabled !== false);
            setImageEditorEnabled(s.imageEditorEnabled === true);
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
          setCardSurfaceStyle(settingsRes.cardSurfaceStyle || 'solid');
          setLanguage(settingsRes.language === 'en-US' ? 'en-US' : 'zh-CN');
          setSyncTimer(settingsRes.imageQuickAccessSyncTimer === true);
          setPinCardsEnabled(settingsRes.pinCardsEnabled !== false);
          setImageEditorEnabled(settingsRes.imageEditorEnabled === true);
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
          if (!embedded) {
            await notifyWindowReady('image_quick_access').catch(() => {});
          }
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
  }, [embedded]);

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
      setStackHovered(false);
      setBlurResetNonce((n) => n + 1);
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
    setStackHovered(false);
    setBlurResetNonce((n) => n + 1);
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
      if (failedUids.size === 0 && succeededUids.size >= cards.length) {
        void hideImageQuickAccess();
      } else if (failedUids.size > 0) {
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
      className={[
        'h-screen w-screen overflow-x-hidden bg-transparent p-4 select-none',
        stackLayout.needsScroll ? 'shelf-scroll-y overflow-y-auto' : 'overflow-y-hidden',
      ].join(' ')}
    >
      <div className="flex min-h-full w-full flex-col items-end justify-end gap-3">
        {(activeCards.length >= 2 || bannerError) && (
          <div
            className={`sticky top-0 z-20 flex max-w-full shrink-0 items-center gap-2 border border-white/24 bg-zinc-950/46 px-2.5 py-1 text-[11px] font-medium text-white shadow-[0_8px_24px_-4px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-2xl backdrop-saturate-150 ${
              cardSurfaceStyle === 'solid' ? 'rounded-full' : 'rounded-[8px]'
            }`}
          >
            {bannerError ? (
              <span className="truncate text-rose-300" title={bannerError}>
                {bannerError}
              </span>
            ) : (
              <span className="text-white/80 tabular-nums">{`${activeCards.length}/${maxCards} 张图片`}</span>
            )}
            {pinCardsEnabled && activeCards.length >= 2 && (
              <button
                type="button"
                disabled={pinningAll || pinningUids.size > 0}
                onClick={() => void handlePinAll()}
                className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10.5px] font-semibold text-white transition-colors hover:bg-white/25 disabled:pointer-events-none disabled:opacity-45"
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
            language={language}
            busy={pinningAll || pinningUids.has(card.uid)}
            surfaceStyle={cardSurfaceStyle}
            pinCardsEnabled={pinCardsEnabled}
            imageEditorEnabled={imageEditorEnabled}
            stackPaused={syncTimer ? stackHovered : false}
            syncResetNonce={syncResetNonce}
            blurResetNonce={blurResetNonce}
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
