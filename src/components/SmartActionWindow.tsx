import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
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
  subscribeSettingsUpdated,
  subscribeSmartActionShow,
} from '../lib/api';
import type { SmartActionButton, SmartActionPayload, ThemeMode } from '../types';

export const SmartActionWindow: React.FC = () => {
  const [payload, setPayload] = useState<SmartActionPayload | null>(null);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [doneText, setDoneText] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [barDraining, setBarDraining] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');

  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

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

  const dismissSmooth = useCallback(() => {
    clearTimers();
    setPhase('out');
    hideTimerRef.current = window.setTimeout(() => {
      setPayload(null);
      void hideSmartAction();
    }, 180);
  }, [clearTimers]);

  const scheduleDismiss = useCallback(
    (delayMs: number) => {
      clearTimers();
      timerRef.current = window.setTimeout(() => {
        dismissSmooth();
      }, delayMs);
    },
    [clearTimers, dismissSmooth]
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

    void subscribeSmartActionShow((next) => {
      clearTimers();
      setDoneText(null);
      setHovered(false);
      setBarDraining(false);
      setPayload(next);
      setPhase('in');
      scheduleDismiss(next.durationMs || 4000);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setBarDraining(true));
      });
    }).then((fn) => {
      unSmart = fn;
    });

    return () => {
      clearTimers();
      unSettings?.();
      unSmart?.();
    };
  }, [clearTimers, scheduleDismiss]);

  const handleAction = async (btn: SmartActionButton) => {
    clearTimers();
    try {
      await executeSmartAction(btn.kind, btn.value);
      setDoneText(btn.kind === 'copy-text' ? '已复制 ✓' : '已打开 ✓');
      timerRef.current = window.setTimeout(() => {
        dismissSmooth();
      }, 520);
    } catch {
      dismissSmooth();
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
            scheduleDismiss(1600);
          }
        }}
        className={[
          'relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-900/12 bg-white/95 px-3 py-2 text-slate-800 shadow-2xl backdrop-blur-2xl transition-all duration-180 dark:border-white/14 dark:bg-zinc-900/95 dark:text-slate-100',
          phase === 'out'
            ? 'translate-y-1.5 scale-[0.97] opacity-0'
            : 'translate-y-0 scale-100 opacity-100',
        ].join(' ')}
      >
        {/* Top Row: Badge + Title + Close */}
        <div className="flex items-center justify-between gap-2">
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
          <button
            type="button"
            title="关闭"
            onClick={dismissSmooth}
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
