import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  Sparkles,
  X,
} from 'lucide-react';
import {
  executeSmartAction,
  getSettings,
  hideSmartAction,
  notifyWindowReady,
  subscribeSettingsUpdated,
  subscribeSmartActionShow,
  syncSmartActionSurface,
  takePendingSmartAction,
} from '../lib/api';
import type { CardSurfaceStyle, SmartActionButton, SmartActionPayload, ThemeMode } from '../types';

interface QueuedSmartAction extends SmartActionPayload {
  uid: string;
}

const MAX_SMART_QUEUE = 5;

export const SmartActionWindow: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [queue, setQueue] = useState<QueuedSmartAction[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [doneText, setDoneText] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [barDraining, setBarDraining] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [cardSurfaceStyle, setCardSurfaceStyle] = useState<CardSurfaceStyle>('solid');
  const [position, setPosition] = useState<string>('bottom-right');
  const pillContentRef = useRef<HTMLDivElement | null>(null);
  const lastSyncKeyRef = useRef<string>('');

  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const queueRef = useRef<QueuedSmartAction[]>([]);
  queueRef.current = queue;

  const payload = queue[Math.min(activeIndex, Math.max(0, queue.length - 1))] ?? null;

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismissAllSmooth = useCallback(() => {
    clearTimers();
    setPhase('out');
    hideTimerRef.current = window.setTimeout(() => {
      setQueue([]);
      setActiveIndex(0);
      void hideSmartAction();
    }, 180);
  }, [clearTimers]);

  const scheduleDismiss = useCallback(
    (delayMs: number) => {
      clearTimers();
      timerRef.current = window.setTimeout(() => {
        dismissAllSmooth();
      }, delayMs);
    },
    [clearTimers, dismissAllSmooth]
  );

  const removeActiveOrHide = useCallback(
    (uid: string) => {
      const remaining = queueRef.current.filter((item) => item.uid !== uid);
      if (remaining.length === 0) {
        dismissAllSmooth();
        return;
      }
      setDoneText(null);
      setQueue(remaining);
      setActiveIndex((idx) => Math.min(idx, remaining.length - 1));
    },
    [dismissAllSmooth]
  );

  useEffect(() => {
    const apply = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply(theme);
  }, [theme]);

  useEffect(() => {
    void getSettings().then((s) => {
      setTheme(s.theme);
      setCardSurfaceStyle(s.cardSurfaceStyle || 'solid');
      setPosition(s.smartActionPosition || 'bottom-right');
    });
    let unSettings: (() => void) | undefined;
    let unSmart: (() => void) | undefined;

    void subscribeSettingsUpdated((s) => {
      setTheme(s.theme);
      setCardSurfaceStyle(s.cardSurfaceStyle || 'solid');
      setPosition(s.smartActionPosition || 'bottom-right');
    }).then((fn) => {
      unSettings = fn;
    });

    const pushSmartAction = (next: SmartActionPayload) => {
      clearTimers();
      setDoneText(null);
      setHovered(false);
      setBarDraining(false);

      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const dedupKey = `${next.title}::${next.actions[0]?.value ?? ''}`;
      const filtered = queueRef.current.filter(
        (item) => `${item.title}::${item.actions[0]?.value ?? ''}` !== dedupKey
      );
      const nextQueue = [...filtered, { ...next, uid }].slice(-MAX_SMART_QUEUE);
      setQueue(nextQueue);
      setActiveIndex(nextQueue.length - 1);
      setPhase('in');
      scheduleDismiss(next.durationMs || 4000);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setBarDraining(true));
      });
    };

    let cancelled = false;
    void (async () => {
      const fn = await subscribeSmartActionShow(pushSmartAction);
      if (cancelled) {
        fn();
        return;
      }
      unSmart = fn;
      const pending = await takePendingSmartAction();
      if (cancelled) return;
      if (pending) pushSmartAction(pending);
      if (!embedded) {
        await notifyWindowReady('smart_action');
      }
    })();

    return () => {
      cancelled = true;
      clearTimers();
      unSettings?.();
      unSmart?.();
    };
  }, [clearTimers, embedded, scheduleDismiss]);

  const handleAction = async (btn: SmartActionButton) => {
    if (!payload) return;
    const currentUid = payload.uid;
    clearTimers();
    try {
      await executeSmartAction(btn.kind, btn.value);
      setDoneText(btn.kind === 'copy-text' ? '已复制 ✓' : '已打开 ✓');
      timerRef.current = window.setTimeout(() => {
        removeActiveOrHide(currentUid);
        if (queueRef.current.length > 1) {
          scheduleDismiss(payload.durationMs || 4000);
        }
      }, 480);
    } catch {
      removeActiveOrHide(currentUid);
    }
  };

  const acrylicActive = cardSurfaceStyle === 'glass' || cardSurfaceStyle === 'frost';

  useLayoutEffect(() => {
    if (!payload) {
      lastSyncKeyRef.current = '';
      return;
    }
    if (!acrylicActive) {
      const key = `solid:${position}`;
      if (lastSyncKeyRef.current !== key) {
        lastSyncKeyRef.current = key;
        void syncSmartActionSurface(440, 56);
      }
      return;
    }
    const el = pillContentRef.current;
    if (!el) return;
    const measuredW = Math.min(440, Math.max(220, Math.ceil(el.scrollWidth) + 20));
    const measuredH = 40;
    const key = `${cardSurfaceStyle}:${theme}:${position}:${measuredW}x${measuredH}`;
    if (lastSyncKeyRef.current !== key) {
      lastSyncKeyRef.current = key;
      void syncSmartActionSurface(measuredW, measuredH);
    }
  }, [payload, doneText, queue.length, cardSurfaceStyle, theme, position, acrylicActive]);

  if (!payload) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const getBtnIcon = (kind: SmartActionButton['kind']) => {
    if (kind === 'open-url') return ExternalLink;
    if (kind === 'reveal-file' || kind === 'open-file') return FolderOpen;
    return Copy;
  };

  const safeIdx = Math.min(activeIndex, queue.length - 1);

  const alignClass =
    position === 'bottom-right' || position === 'top-right'
      ? 'justify-end'
      : position === 'bottom-left' || position === 'top-left'
        ? 'justify-start'
        : 'justify-center';

  return (
    <div
      className={
        acrylicActive
          ? 'h-screen w-screen bg-transparent'
          : `flex h-screen w-screen items-center bg-transparent px-1.5 py-1 ${alignClass}`
      }
    >
      <div
        onMouseEnter={() => {
          setHovered(true);
          clearTimers();
        }}
        onMouseLeave={() => {
          setHovered(false);
          if (!doneText) {
            scheduleDismiss(1800);
          }
        }}
        onWheel={(e) => {
          if (queue.length <= 1) return;
          e.preventDefault();
          setActiveIndex((idx) =>
            e.deltaY > 0
              ? (idx + 1) % queue.length
              : (idx - 1 + queue.length) % queue.length
          );
        }}
        className={[
          'relative flex items-center gap-2 border pl-2.5 pr-1.5 transition-all duration-180',
          acrylicActive
            ? cardSurfaceStyle === 'frost'
              ? 'h-screen w-screen justify-between rounded-[8px] border-white/60 bg-white/52 text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1px_0_rgba(15,23,42,0.08)] backdrop-blur-3xl backdrop-saturate-150 dark:border-white/22 dark:bg-zinc-900/48 dark:text-slate-100 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.26),inset_0_-1px_0_rgba(0,0,0,0.32)]'
              : 'h-screen w-screen justify-between rounded-[8px] border-white/60 bg-white/52 text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1px_0_rgba(15,23,42,0.08)] backdrop-blur-2xl backdrop-saturate-125 dark:border-white/22 dark:bg-zinc-900/46 dark:text-slate-100 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.26),inset_0_-1px_0_rgba(0,0,0,0.32)]'
            : 'h-[42px] max-w-full rounded-full border-slate-900/10 bg-white/88 text-slate-800 shadow-[0_4px_12px_rgba(15,23,42,0.16)] backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/88 dark:text-slate-100 dark:shadow-[0_4px_14px_rgba(0,0,0,0.42)]',
          phase === 'out'
            ? 'translate-y-1 scale-[0.97] opacity-0'
            : 'translate-y-0 scale-100 opacity-100',
        ].join(' ')}
      >
        <div
          ref={pillContentRef}
          className={acrylicActive ? 'flex min-w-0 flex-1 items-center justify-between gap-2' : 'contents'}
        >
        {/* Left: Queue pager or soft category icon + truncated title */}
        {queue.length > 1 ? (
          <div className="flex h-6 shrink-0 items-center rounded-full bg-slate-900/6 px-1 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((idx) => (idx - 1 + queue.length) % queue.length)
              }
              className="rounded-full p-0.5 hover:bg-slate-900/10 dark:hover:bg-white/15"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <span className="px-0.5 tabular-nums">
              {safeIdx + 1}/{queue.length}
            </span>
            <button
              type="button"
              onClick={() => setActiveIndex((idx) => (idx + 1) % queue.length)}
              className="rounded-full p-0.5 hover:bg-slate-900/10 dark:hover:bg-white/15"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <span
            style={{ backgroundColor: `${payload.accent}26`, color: payload.accent }}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          >
            <Sparkles className="h-3 w-3" />
          </span>
        )}

        <span
          title={payload.subtitle}
          className="max-w-[165px] min-w-0 truncate text-xs font-medium text-slate-800 dark:text-slate-100"
        >
          {payload.title}
        </span>

        <div className="h-4 w-px shrink-0 bg-slate-900/10 dark:bg-white/12" />

        {/* Middle/Right: Done confirmation or compact pill action buttons */}
        {doneText ? (
          <span className="inline-flex shrink-0 items-center gap-1 px-1.5 text-[11.5px] font-semibold text-emerald-500">
            <Check className="h-3 w-3" />
            {doneText}
          </span>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            {payload.actions.map((btn) => {
              const BtnIcon = getBtnIcon(btn.kind);
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => void handleAction(btn)}
                  className={[
                    'flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-all',
                    btn.primary
                      ? 'bg-blue-500 text-white shadow-xs hover:bg-blue-600'
                      : 'bg-slate-900/6 text-slate-700 hover:bg-slate-900/12 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/18',
                  ].join(' ')}
                >
                  <BtnIcon className="h-3 w-3" />
                  {btn.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Far Right: Countdown ring close button */}
        <button
          type="button"
          title="关闭"
          onClick={() => removeActiveOrHide(payload.uid)}
          className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <svg className="pointer-events-none absolute inset-0 h-7 w-7 -rotate-90" viewBox="0 0 28 28">
            <circle
              cx="14"
              cy="14"
              r="11"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeWidth="1.8"
            />
            <circle
              cx="14"
              cy="14"
              r="11"
              fill="none"
              stroke={payload.accent}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray={69.12}
              strokeDashoffset={hovered || !barDraining ? 0 : 69.12}
              style={{
                transition:
                  hovered || !barDraining
                    ? 'none'
                    : `stroke-dashoffset ${payload.durationMs || 4000}ms linear`,
              }}
            />
          </svg>
          <X className="relative h-3 w-3" />
        </button>
        </div>
      </div>
    </div>
  );
};
