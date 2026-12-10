import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Pin, ScanText, Wand2, X } from 'lucide-react';
import {
  copyTextOnly,
  getSettings,
  hideImageQuickAccess,
  openImageStudio,
  openPinImageWindow,
  resolveImageSrc,
  runItemOcr,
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
  const [ocrBusy, setOcrBusy] = useState(false);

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
    }, 180);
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
      setOcrBusy(false);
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
      remainingRef.current = Math.max(1200, remainingRef.current - elapsed);
      clearTimers();
    }
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (visible && !ocrBusy) {
      startCountdown(remainingRef.current);
    }
  };

  const handlePin = async () => {
    if (!payload) return;
    await openPinImageWindow(payload.itemId);
    dismiss();
  };

  const handleStudio = async () => {
    if (!payload) return;
    await openImageStudio(payload.itemId);
    dismiss();
  };

  const handleOcr = async () => {
    if (!payload || ocrBusy) return;
    clearTimers();
    setOcrBusy(true);
    setStatusMsg('正在本地 OCR 识别...');
    try {
      const updated = await runItemOcr(payload.itemId);
      if (updated.ocrText && updated.ocrText.trim()) {
        await copyTextOnly(updated.ocrText);
        setStatusMsg(`已复制 ${updated.ocrText.length} 字`);
      } else {
        setStatusMsg('未识别到文字');
      }
    } catch {
      setStatusMsg('OCR 识别失败');
    } finally {
      setOcrBusy(false);
      startCountdown(2200);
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
      startCountdown(1800);
    }
  };

  if (!payload) return null;

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-transparent p-1.5 select-none">
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={[
          'relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/92 shadow-2xl backdrop-blur-2xl transition-all duration-200 dark:border-white/14 dark:bg-zinc-900/92',
          visible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-95 opacity-0',
        ].join(' ')}
      >
        {/* Top Thumbnail Preview Area */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-900/[0.05] px-2.5 pt-2 pb-1.5 dark:bg-black/45">
          <img
            src={resolveImageSrc(payload.imagePath)}
            alt="剪贴板图片"
            draggable={false}
            onClick={() => void handleStudio()}
            title="点击打开美化与标注编辑器"
            className="max-h-full max-w-full cursor-pointer rounded-lg object-contain shadow-sm transition-transform hover:scale-[1.02]"
          />

          {/* Top-left source badge */}
          <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="max-w-[110px] truncate">{payload.sourceApp}</span>
            {payload.width > 0 && payload.height > 0 && (
              <span className="font-mono text-[9.5px] text-white/75">
                {payload.width}×{payload.height}
              </span>
            )}
          </div>

          {/* Top-right close */}
          <button
            type="button"
            onClick={dismiss}
            title="关闭"
            className="absolute top-1.5 right-1.5 rounded-full bg-black/45 p-1 text-white/85 transition-colors hover:bg-black/75 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>

          {/* Status overlay pill */}
          {statusMsg && (
            <div className="absolute right-2 bottom-1.5 flex items-center gap-1 rounded-full bg-blue-500/95 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
              <Check className="h-3 w-3" />
              {statusMsg}
            </div>
          )}
        </div>

        {/* Bottom CleanShot-style Quick Action Strip */}
        <div className="grid shrink-0 grid-cols-4 gap-1 border-t border-slate-900/8 bg-white/75 px-2 py-1.5 dark:border-white/10 dark:bg-zinc-900/80">
          <button
            type="button"
            onClick={() => void handlePin()}
            title="悬浮贴图置顶到屏幕"
            className="flex items-center justify-center gap-1 rounded-lg bg-blue-500/10 py-1.5 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-500 hover:text-white dark:text-blue-400"
          >
            <Pin className="h-3.5 w-3.5" />
            贴图
          </button>
          <button
            type="button"
            onClick={() => void handleStudio()}
            title="美化套壳与标注打码"
            className="flex items-center justify-center gap-1 rounded-lg bg-fuchsia-500/10 py-1.5 text-[11px] font-semibold text-fuchsia-600 transition-colors hover:bg-fuchsia-500 hover:text-white dark:text-fuchsia-400"
          >
            <Wand2 className="h-3.5 w-3.5" />
            美化
          </button>
          <button
            type="button"
            disabled={ocrBusy}
            onClick={() => void handleOcr()}
            title="本地离线 OCR 提取图片文字并复制"
            className="flex items-center justify-center gap-1 rounded-lg bg-violet-500/10 py-1.5 text-[11px] font-semibold text-violet-600 transition-colors hover:bg-violet-500 hover:text-white disabled:opacity-50 dark:text-violet-400"
          >
            <ScanText className="h-3.5 w-3.5" />
            取字
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            title="另存为 PNG 到桌面"
            className="flex items-center justify-center gap-1 rounded-lg bg-slate-900/6 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-900/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            保存
          </button>
        </div>

        {/* Subtle countdown bar at bottom */}
        {!hovered && !ocrBusy && (
          <div className="h-[2px] w-full bg-slate-900/5 dark:bg-white/5">
            <div
              key={payload.itemId}
              style={{
                animation: `qa-shrink ${payload.durationMs || 5000}ms linear forwards`,
              }}
              className="h-full bg-gradient-to-r from-blue-500 via-fuchsia-500 to-violet-500"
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
