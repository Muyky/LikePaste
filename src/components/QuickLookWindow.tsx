import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardCopy, FileText, X } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import {
  closeQuickLook,
  getQuickLookItem,
  getSettings,
  navigateQuickLook,
  pasteItem,
  resolveImageSrc,
} from '../lib/api';
import type { AppSettings, ClipboardItem, ThemeMode } from '../types';

export const QuickLookWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');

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
    void getQuickLookItem().then(setItem);

    let unItem: (() => void) | undefined;
    let unSettings: (() => void) | undefined;

    void listen<ClipboardItem>('quicklook-item', (e) => {
      setItem(e.payload);
    }).then((fn) => {
      unItem = fn;
    });

    void listen<AppSettings>('settings-updated', (e) => {
      setTheme(e.payload.theme);
    }).then((fn) => {
      unSettings = fn;
    });

    return () => {
      unItem?.();
      unSettings?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        void closeQuickLook();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void navigateQuickLook(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void navigateQuickLook(1);
      } else if (e.key === 'Enter' && item) {
        e.preventDefault();
        void pasteItem(item, e.shiftKey, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item]);

  if (!item) {
    return (
      <div className="flex h-screen w-screen items-center justify-center rounded-2xl bg-white/90 text-xs text-slate-500 backdrop-blur-2xl dark:bg-zinc-900/90 dark:text-slate-400">
        正在加载预览...
      </div>
    );
  }

  const isImage = item.contentType === 'image';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/92 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/92">
      {/* Draggable Titlebar */}
      <div
        data-tauri-drag-region
        className="flex h-12 shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-4 dark:border-white/10"
      >
        <div className="pointer-events-none flex items-center gap-2.5">
          {item.sourceIcon ? (
            <img
              src={resolveImageSrc(item.sourceIcon)}
              alt={item.sourceApp}
              className="h-5 w-5 rounded object-contain"
            />
          ) : (
            <span
              style={{ backgroundColor: item.sourceColor }}
              className="h-3 w-3 rounded-full"
            />
          )}
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {item.sourceApp}
          </span>
          <span className="rounded-md bg-slate-900/6 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
            {isImage ? item.previewTitle || 'PNG 图片' : `${item.charCount} 字符`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void closeQuickLook()}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Preview Area (unconstrained height) */}
      <div className="flex-1 overflow-auto p-5">
        {item.contentType === 'color' ? (
          <div
            style={{ backgroundColor: item.textContent.trim() }}
            className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl font-mono text-3xl font-bold text-white shadow-inner"
          >
            <span>{item.textContent.trim().toUpperCase()}</span>
          </div>
        ) : isImage ? (
          <div className="flex h-full items-center justify-center rounded-xl bg-slate-900/[0.04] p-3 dark:bg-black/40">
            <img
              src={resolveImageSrc(item.textContent)}
              alt={item.previewTitle || '剪贴板图片'}
              className="max-h-full max-w-full rounded-lg object-contain shadow-lg"
            />
          </div>
        ) : (
          <pre className="min-h-full whitespace-pre-wrap break-words rounded-xl bg-slate-900/[0.04] p-4 font-mono text-[13.5px] leading-relaxed text-slate-800 select-text dark:bg-black/35 dark:text-slate-100">
            {item.textContent}
          </pre>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex h-12 shrink-0 items-center justify-between border-t border-slate-900/8 px-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-900/5 p-0.5 dark:bg-white/8">
            <button
              type="button"
              title="上一条 (←)"
              onClick={() => void navigateQuickLook(-1)}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="下一条 (→)"
              onClick={() => void navigateQuickLook(1)}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            ← → 切换 · Space/Esc 关闭 · Enter 粘贴
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!isImage && (
            <button
              type="button"
              onClick={() => void pasteItem(item, true, true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-900/10 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/5 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <FileText className="h-3.5 w-3.5" />
              纯文本粘贴 (Shift+Enter)
            </button>
          )}
          <button
            type="button"
            onClick={() => void pasteItem(item, false, true)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-600"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            立即粘贴 (Enter)
          </button>
        </div>
      </div>
    </div>
  );
};
