import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  takePendingSmartAction,
} from '../lib/api';
import type { SmartActionButton, SmartActionPayload, ThemeMode } from '../types';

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
    void getSettings().then((s) => setTheme(s.theme));
    let unSettings: (() => void) | undefined;
    let unSmart: (() => void) | undefined;

    void subscribeSettingsUpdated((s) => setTheme(s.theme)).then((fn) => {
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

  if (!payload) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const getBtnIcon = (kind: SmartActionButton['kind']) => {
    if (kind === 'open-url') return ExternalLink;
    if (kind === 'reveal-file' || kind === 'open-file') return FolderOpen;
    return Copy;
  };

  const safeIdx = Math.min(activeIndex, queue.length - 1);

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-transparent p-1">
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
          'relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-900/12 bg-white/95 px-3 py-2 text-slate-800 shadow-2xl backdrop-blur-2xl transition-all duration-180 dark:border-white/14 dark:bg-zinc-900/95 dark:text-slate-100',
          phase === 'out'
            ? 'translate-y-1.5 scale-[0.97] opacity-0'
            : 'translate-y-0 scale-100 opacity-100',
        ].join(' ')}
      >
        {/* Top Row: Badge + Title + Multi-Link Carousel Pager + Close */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              style={{ backgroundColor: payload.accent }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs"
            >
              <Sparkles className="h-2.5 w-2.5" />
              {payload.badge}
            </span>
            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              {payload.title}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {queue.length > 1 && (
              <div className="flex items-center rounded-full bg-slate-900/6 px-1 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex((idx) => (idx - 1 + queue.length) % queue.length)
                  }
                  className="rounded-full p-0.5 hover:bg-slate-900/10 dark:hover:bg-white/15"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <span className="px-1 tabular-nums">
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
            )}
            <button
              type="button"
              title="关闭"
              onClick={() => removeActiveOrHide(payload.uid)}
              className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <svg className="pointer-events-none absolute inset-0 h-6 w-6 -rotate-90" viewBox="0 0 24 24">
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeWidth="1.8"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  stroke={payload.accent}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeDasharray={56.55}
                  strokeDashoffset={hovered || !barDraining ? 0 : 56.55}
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

        {/* Bottom Row: Subtitle + Clickable Action Buttons */}
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-400 dark:text-slate-400">
            {doneText ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-500">
                <Check className="h-3 w-3" />
                {doneText}
              </span>
            ) : hovered ? (
              '悬停已暂停关闭 · 点击执行'
            ) : (
              payload.subtitle
            )}
          </span>

          {!doneText && (
            <div className="flex shrink-0 items-center gap-1.5">
              {payload.actions.map((btn) => {
                const BtnIcon = getBtnIcon(btn.kind);
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => void handleAction(btn)}
                    className={[
                      'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all',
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
        </div>
      </div>
    </div>
  );
};
