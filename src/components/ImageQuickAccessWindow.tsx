import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, GripHorizontal, Pin, X } from 'lucide-react';
import {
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

interface StackCard extends ImageQuickAccessPayload {
  uid: string;
  closing?: boolean;
  statusMsg?: string | null;
}

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

interface QuickAccessCardProps {
  card: StackCard;
  onDismiss: (uid: string) => void;
  onPin: (card: StackCard) => void;
  onPreview: (card: StackCard) => void;
  onSave: (card: StackCard) => void;
}

const QuickAccessCard: React.FC<QuickAccessCardProps> = ({
  card,
  onDismiss,
  onPin,
  onPreview,
  onSave,
}) => {
  const [hovered, setHovered] = useState(false);
  const [draining, setDraining] = useState(false);
  const [draggingOut, setDraggingOut] = useState(false);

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
    const raf = requestAnimationFrame(() => setDraining(true));
    startTimer(card.durationMs || 5000);
    return () => {
      cancelAnimationFrame(raf);
      clearTimer();
    };
  }, [card.durationMs, startTimer, clearTimer]);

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

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        height: 158,
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={[
        'group relative flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-white/18 bg-zinc-950/90 shadow-2xl backdrop-blur-2xl transition-all duration-250',
        card.closing
          ? 'translate-x-5 scale-95 opacity-0'
          : 'translate-x-0 scale-100 opacity-100',
        draggingOut ? 'ring-2 ring-blue-400/80' : '',
      ].join(' ')}
    >
      {/* Draggable / Clickable Thumbnail Area */}
      <div
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={handleThumbPointerUp}
        onPointerCancel={() => {
          pointerDownRef.current = null;
        }}
        title="拖出直接发送/粘贴到外部软件 · 单击预览"
        className="relative flex min-h-0 flex-1 cursor-grab items-center justify-center overflow-hidden px-2.5 pt-2 pb-10 active:cursor-grabbing"
      >
        <img
          src={resolveImageSrc(card.imagePath)}
          alt="剪贴板图片"
          draggable={false}
          className="max-h-full max-w-full rounded-lg object-contain shadow-md transition-transform duration-200 group-hover:scale-[1.02]"
        />

        {/* Drag cue pill on hover */}
        <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[9.5px] font-medium text-white/85 backdrop-blur-md">
          <GripHorizontal className="h-2.5 w-2.5 text-white/70" />
          {hovered
            ? '可拖出粘贴 · 单击预览'
            : card.width > 0 && card.height > 0
              ? `${card.width}×${card.height}`
              : card.sourceApp}
        </div>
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

      {/* CleanShot-style Simplified 3-Button Floating Bar: 贴图 / 保存 / 关闭 */}
      <div className="absolute right-2 bottom-2 left-2">
        <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-white/12 bg-zinc-900/82 p-1 shadow-lg backdrop-blur-xl">
          <button
            type="button"
            onClick={() => onPin(card)}
            title="悬浮贴图置顶到屏幕"
            className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
          >
            <Pin className="h-3.5 w-3.5 text-blue-400" />
            贴图
          </button>
          <button
            type="button"
            onClick={() => onSave(card)}
            title="另存为 PNG 到桌面"
            className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            保存
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.uid)}
            title="关闭卡片"
            className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export const ImageQuickAccessWindow: React.FC = () => {
  const [cards, setCards] = useState<StackCard[]>([]);
  const [theme, setTheme] = useState<ThemeMode>('dark');

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    getSettings()
      .then((s) => setTheme(s.theme))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const isDark =
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', isDark);
  }, [theme]);

  // Keep native window height tightly synced to active card count (stack grows upward from bottom-right)
  useEffect(() => {
    if (cards.length === 0) {
      void hideImageQuickAccess();
    } else {
      void resizeImageQuickAccessStack(cards.length);
    }
  }, [cards.length]);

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
    (card: StackCard) => {
      handleDismiss(card.uid, true);
      void openPinImageWindow(card.itemId);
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
          prev.map((c) => (c.uid === card.uid ? { ...c, statusMsg: '已保存到桌面' } : c))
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
    <div className="flex h-screen w-screen flex-col justify-end gap-2.5 bg-transparent p-1.5 select-none">
      {cards.map((card) => (
        <QuickAccessCard
          key={card.uid}
          card={card}
          onDismiss={handleDismiss}
          onPin={handlePin}
          onPreview={handlePreview}
          onSave={handleSave}
        />
      ))}
    </div>
  );
};
