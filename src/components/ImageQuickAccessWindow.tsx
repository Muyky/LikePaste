import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Pencil, Pin, X } from 'lucide-react';
import {
  getSettings,
  hideImageQuickAccess,
  openImageStudio,
  openPinImageWindow,
  resolveImageSrc,
  saveItemImageToDesktop,
  subscribeImageQuickAccessShow,
} from '../lib/api';
import type { ImageQuickAccessPayload, ThemeMode } from '../types';

export const ImageQuickAccessWindow: React.FC = () => {
  const [payload, setPayload] = useState<ImageQuickAccessPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const hideAnimRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(5000);
  const startedAtRef = useRef<number>(0);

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

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (hideAnimRef.current) {
      window.clearTimeout(hideAnimRef.current);
      hideAnimRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimers();
    setVisible(false);
    hideAnimRef.current = window.setTimeout(() => {
      void hideImageQuickAccess();
    }, 200);
  }, [clearTimers]);

  const startCountdown = useCallback(
    (ms: number) => {
      clearTimers();
      remainingRef.current = Math.max(800, ms);
      startedAtRef.current = Date.now();
      timerRef.current = window.setTimeout(() => {
        dismiss();
      }, remainingRef.current);
    },
    [clearTimers, dismiss]
  );

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeImageQuickAccessShow((next) => {
      setPayload(next);
      setStatusMsg(null);
      setHovered(false);
      setVisible(true);
      startCountdown(next.durationMs || 5000);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      clearTimers();
      unlisten?.();
    };
  }, [clearTimers, startCountdown]);

  const handleMouseEnter = () => {
    setHovered(true);
    if (timerRef.current) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(1500, remainingRef.current - elapsed);
      clearTimers();
    }
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (visible) {
      startCountdown(remainingRef.current);
    }
  };

  const handlePin = async () => {
    if (!payload) return;
    dismiss();
    try {
      await openPinImageWindow(payload.itemId);
    } catch {
      // ignore
    }
  };

  const handleEdit = async () => {
    if (!payload) return;
    dismiss();
    try {
      await openImageStudio(payload.itemId);
    } catch {
      // ignore
    }
  };

  const handleSave = async () => {
    if (!payload) return;
    clearTimers();
    try {
      await saveItemImageToDesktop(payload.itemId);
      setStatusMsg('已保存到桌面');
    } catch {
      setStatusMsg('保存失败');
    } finally {
      startCountdown(1600);
    }
  };

  if (!payload) return null;

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-transparent p-1.5 select-none">
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={[
          'group relative flex h-full w-full overflow-hidden rounded-2xl border border-white/18 bg-zinc-950/88 shadow-2xl backdrop-blur-2xl transition-all duration-250',
          visible ? 'translate-x-0 scale-100 opacity-100' : 'translate-x-4 scale-95 opacity-0',
        ].join(' ')}
      >
        {/* Clean full-bleed thumbnail preview */}
        <div
          onClick={() => void handleEdit()}
          title="点击直接编辑图片"
          className="relative flex h-full w-full cursor-pointer items-center justify-center overflow-hidden p-2 pb-10"
        >
          <img
            src={resolveImageSrc(payload.imagePath)}
            alt="剪贴板图片"
            draggable={false}
            className="max-h-full max-w-full rounded-lg object-contain shadow-md transition-transform duration-200 group-hover:scale-[1.02]"
          />
        </div>

        {/* Minimal size pill (top-left, subtle) */}
        {payload.width > 0 && payload.height > 0 && (
          <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/50 px-2 py-0.5 font-mono text-[9.5px] font-medium text-white/85 backdrop-blur-md">
            {payload.width}×{payload.height}
          </div>
        )}

        {/* Close button (top-right, fades in on hover) */}
        <button
          type="button"
          onClick={dismiss}
          title="关闭"
          className={[
            'absolute top-1.5 right-1.5 rounded-full bg-black/55 p-1 text-white/85 backdrop-blur-md transition-all duration-150 hover:bg-black/80 hover:text-white',
            hovered ? 'scale-100 opacity-100' : 'scale-90 opacity-60',
          ].join(' ')}
        >
          <X className="h-3 w-3" />
        </button>

        {/* Status Toast */}
        {statusMsg && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-black/80 px-3 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {statusMsg}
          </div>
        )}

        {/* CleanShot-style 3-button floating bottom pill: 贴图 / 编辑 / 保存 */}
        <div className="absolute right-2 bottom-2 left-2 flex items-center justify-center gap-1.5">
          <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-white/12 bg-zinc-900/82 p-1 shadow-lg backdrop-blur-xl">
            <button
              type="button"
              onClick={() => void handlePin()}
              title="悬浮贴图置顶到屏幕"
              className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Pin className="h-3.5 w-3.5 text-blue-400" />
              贴图
            </button>
            <button
              type="button"
              onClick={() => void handleEdit()}
              title="标注、打码与背景编辑"
              className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5 text-fuchsia-400" />
              编辑
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              title="另存为 PNG 到桌面"
              className="flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              保存
            </button>
          </div>
        </div>

        {/* Subtle countdown bar at very bottom edge */}
        {!hovered && (
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-white/5">
            <div
              key={payload.itemId}
              style={{
                animation: `qa-shrink ${payload.durationMs || 5000}ms linear forwards`,
              }}
              className="h-full bg-white/45"
            />
          </div>
        )}
      </div>

      <style>{`
        @keyframes qa-shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
};
