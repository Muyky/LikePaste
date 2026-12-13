import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Eye, Minimize2, PictureInPicture2, Trash2, X } from 'lucide-react';
import {
  deleteItem,
  getSettings,
  hideImageQuickAccess,
  openPinImageWindow,
  openQuickLookById,
  resizeImageQuickAccessStack,
  resolveImageSrc,
  saveItemImageToDesktop,
  startNativeFileDrag,
  subscribeImageQuickAccessShow,
} from '../lib/api';
import type { ImageQuickAccessPayload, ThemeMode } from '../types';
import { useTheme } from '../hooks/useTheme';

interface StackCard extends ImageQuickAccessPayload {
  uid: string;
  closing?: boolean;
  statusMsg?: string | null;
}

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

const CARD_GAP = 12;
const SHADOW_PAD = 32; // 16px transparent margin on each side so soft outer shadow never clips

function computeCardDisplaySize(imgW: number, imgH: number): { w: number; h: number } {
  if (!imgW || !imgH) return { w: 240, h: 152 };
  const maxW = 300;
  const maxH = 240;
  const minW = 188;
  const minH = 112;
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
  stackPaused: boolean;
  onDismiss: (uid: string) => void;
  onPin: (card: StackCard, cardTop?: number) => void;
  onCapsule: (card: StackCard, cardTop?: number) => void;
  onPreview: (card: StackCard) => void;
  onSave: (card: StackCard) => void;
  onDelete: (card: StackCard) => void;
}

const QuickAccessCard: React.FC<QuickAccessCardProps> = ({
  card,
  stackPaused,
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

  const cardSize = computeCardDisplaySize(card.width, card.height);

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        width: cardSize.w,
        height: cardSize.h,
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={[
        'group relative flex shrink-0 flex-col overflow-hidden rounded-2xl bg-zinc-950/92 shadow-[0_14px_34px_rgba(0,0,0,0.46),0_2px_8px_rgba(0,0,0,0.28)] ring-1 ring-inset ring-white/18 backdrop-blur-2xl transition-all duration-250',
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
          src={resolveImageSrc(card.imagePath)}
          alt="剪贴板图片"
          draggable={false}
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
            onClick={() => onPin(card, cardRef.current?.getBoundingClientRect().top)}
            title="悬浮贴图置顶到屏幕"
            aria-label="悬浮贴图"
            className="flex h-7 w-7 items-center justify-center rounded-full text-sky-400 transition-all hover:scale-105 hover:bg-sky-500/20 hover:text-sky-300"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onCapsule(card, cardRef.current?.getBoundingClientRect().top)}
            title="直接转化为悬浮胶囊"
            aria-label="悬浮胶囊"
            className="flex h-7 w-7 items-center justify-center rounded-full text-violet-400 transition-all hover:scale-105 hover:bg-violet-500/20 hover:text-violet-300"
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
  const [stackHovered, setStackHovered] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    getSettings()
      .then((s) => setTheme(s.theme))
      .catch(() => {});
  }, []);

  useTheme(theme);

  // Keep native window tightly sized to exact aspect-ratio card stack + soft shadow margin
  useEffect(() => {
    if (cards.length === 0) {
      setStackHovered(false);
      void hideImageQuickAccess();
    } else {
      const sizes = cards.map((c) => computeCardDisplaySize(c.width, c.height));
      const maxW = Math.max(...sizes.map((s) => s.w));
      const headerExtra = cards.length >= 2 ? 36 : 0;
      const sumH =
        sizes.reduce((acc, s) => acc + s.h, 0) +
        Math.max(0, sizes.length - 1) * CARD_GAP +
        headerExtra;
      void resizeImageQuickAccessStack(cards.length, maxW + SHADOW_PAD, sumH + SHADOW_PAD);
    }
  }, [cards]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeImageQuickAccessShow((next) => {
      const uid = `${next.itemId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setCards((prev) => {
        // Deduplicate same itemId if already in stack, push newest to the bottom (older cards shift upward!)
        const filtered = prev.filter((c) => !c.closing && c.itemId !== next.itemId);
        const nextList = [...filtered, { ...next, uid }];
        return nextList.slice(-3); // max 3 stacked cards
      });
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const handleDismiss = useCallback((uid: string, immediate = false) => {
    if (immediate) {
      setCards((prev) => {
        const next = prev.filter((c) => c.uid !== uid);
        if (next.length === 0) {
          void hideImageQuickAccess();
        }
        return next;
      });
      return;
    }
    setCards((prev) => prev.map((c) => (c.uid === uid ? { ...c, closing: true } : c)));
    window.setTimeout(() => {
      setCards((prev) => {
        const next = prev.filter((c) => c.uid !== uid);
        if (next.length === 0) {
          void hideImageQuickAccess();
        }
        return next;
      });
    }, 180);
  }, []);

  const handlePin = useCallback(
    (card: StackCard, cardTop?: number) => {
      const sz = computeCardDisplaySize(card.width, card.height);
      // Launch pin while image_quick_access is still visible so Rust anchors beside it
      void openPinImageWindow(card.itemId, false, sz.w, sz.h, cardTop).finally(() => {
        handleDismiss(card.uid, true);
      });
    },
    [handleDismiss]
  );

  const handlePinAll = useCallback(async () => {
    const snapshot = [...cards];
    for (const c of snapshot) {
      const sz = computeCardDisplaySize(c.width, c.height);
      await openPinImageWindow(c.itemId, false, sz.w, sz.h);
    }
    setCards([]);
    void hideImageQuickAccess();
  }, [cards]);

  const handleClearAll = useCallback(() => {
    setCards([]);
    void hideImageQuickAccess();
  }, []);

  const handleCapsule = useCallback(
    (card: StackCard, cardTop?: number) => {
      const sz = computeCardDisplaySize(card.width, card.height);
      void openPinImageWindow(card.itemId, true, sz.w, sz.h, cardTop).finally(() => {
        handleDismiss(card.uid, true);
      });
    },
    [handleDismiss]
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

  // Support Space key to QuickLook preview the latest stacked image while overlay is active
  useEffect(() => {
    if (cards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        const latest = cards[cards.length - 1];
        if (latest) handlePreview(latest);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        const latest = cards[cards.length - 1];
        if (latest) handleDismiss(latest.uid, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cards, handlePreview, handleDismiss]);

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
      className="flex h-screen w-screen flex-col items-end justify-end gap-3 bg-transparent p-4 select-none"
    >
      {cards.length >= 2 && (
        <div className="flex items-center gap-2 rounded-full border border-white/16 bg-zinc-900/86 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg ring-1 ring-inset ring-white/10 backdrop-blur-2xl">
          <span className="text-white/80 tabular-nums">{cards.length} 张图片</span>
          <button
            type="button"
            onClick={() => void handlePinAll()}
            className="rounded-full bg-sky-500/25 px-2 py-0.5 text-[10.5px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/40 hover:text-white"
          >
            全部贴图
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] text-white/75 transition-colors hover:bg-white/20 hover:text-white"
          >
            全部关闭
          </button>
        </div>
      )}
      {cards.map((card) => (
        <QuickAccessCard
          key={card.uid}
          card={card}
          stackPaused={stackHovered}
          onDismiss={handleDismiss}
          onPin={handlePin}
          onCapsule={handleCapsule}
          onPreview={handlePreview}
          onSave={handleSave}
          onDelete={handleDelete}
        />
      ))}
    </div>
  );
};
