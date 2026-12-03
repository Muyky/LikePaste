import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { getSettings, resolveImageSrc } from '../lib/api';
import { playCopySound } from '../lib/sound';
import type { AppSettings, ClipboardItem, ThemeMode } from '../types';

function summarizeItem(item: ClipboardItem): string {
  switch (item.contentType) {
    case 'image':
      return item.previewTitle ? `已复制图片 · ${item.previewTitle}` : '已复制图片';
    case 'color':
      return `已复制颜色 · ${item.textContent.trim().toUpperCase()}`;
    case 'files':
      return `已复制 ${item.previewTitle || '文件'}`;
    case 'link':
      return `已复制链接 · ${item.previewTitle || 'URL'}`;
    case 'code':
      return `已复制${item.previewTitle || '代码'} · ${item.charCount} 字`;
    default:
      return `已复制 · ${item.charCount} 字符`;
  }
}

export const CopyToastView: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [seq, setSeq] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [soundEnabled, setSoundEnabled] = useState(false);

  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, [theme]);

  useEffect(() => {
    void getSettings().then((s) => {
      setTheme(s.theme);
      setSoundEnabled(s.soundEnabled);
    });

    let unToast: (() => void) | undefined;
    let unSettings: (() => void) | undefined;

    void listen<ClipboardItem>('copy-toast', (e) => {
      setItem(e.payload);
      setSeq((n) => n + 1);
    }).then((fn) => {
      unToast = fn;
    });

    void listen<AppSettings>('settings-updated', (e) => {
      setTheme(e.payload.theme);
      setSoundEnabled(e.payload.soundEnabled);
    }).then((fn) => {
      unSettings = fn;
    });

    return () => {
      unToast?.();
      unSettings?.();
    };
  }, []);

  useEffect(() => {
    if (seq > 0 && soundEnabled) {
      playCopySound();
    }
  }, [seq, soundEnabled]);

  if (!item) return null;

  return (
    <div className="pointer-events-none flex h-screen w-screen items-center justify-center bg-transparent">
      <div
        key={seq}
        className="animate-toast-pill flex h-8 max-w-full items-center gap-2 rounded-full border border-slate-900/15 bg-white/96 px-3.5 text-xs font-medium text-slate-800 dark:border-white/15 dark:bg-zinc-900/96 dark:text-slate-100"
      >
        {item.contentType === 'color' ? (
          <span
            style={{ backgroundColor: item.textContent.trim() }}
            className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/15 dark:ring-white/25"
          />
        ) : item.sourceIcon ? (
          <img
            src={resolveImageSrc(item.sourceIcon)}
            alt=""
            className="h-4 w-4 shrink-0 rounded object-contain"
          />
        ) : (
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </span>
        )}
        <span className="truncate">{summarizeItem(item)}</span>
      </div>
    </div>
  );
};
