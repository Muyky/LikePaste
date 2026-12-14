import React, { useEffect, useState } from 'react';
import { Check, PictureInPicture2, ShieldAlert } from 'lucide-react';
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

export interface DragGhostState {
  active: boolean;
  title: string;
  contentType: string;
  insideMain: boolean;
}

export interface CopyToastViewProps {
  embedded?: boolean;
  initialItem?: ClipboardItem | null;
  initialSystemNotice?: string | null;
  initialDragGhost?: DragGhostState | null;
}

export const CopyToastView: React.FC<CopyToastViewProps> = ({
  embedded = false,
  initialItem = null,
  initialSystemNotice = null,
  initialDragGhost = null,
}) => {
  const [item, setItem] = useState<ClipboardItem | null>(initialItem);
  const [seq, setSeq] = useState(initialItem ? 1 : 0);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(initialDragGhost);
  const [systemNotice, setSystemNotice] = useState<string | null>(initialSystemNotice);

  useEffect(() => {
    setItem(initialItem);
    if (initialItem) setSeq((n) => n + 1);
  }, [initialItem]);

  useEffect(() => {
    setSystemNotice(initialSystemNotice);
  }, [initialSystemNotice]);

  useEffect(() => {
    setDragGhost(initialDragGhost);
  }, [initialDragGhost]);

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
    let unGhost: (() => void) | undefined;
    let unNotice: (() => void) | undefined;

    if (!embedded) {
      void listen<ClipboardItem>('copy-toast', (e) => {
        setSystemNotice(null);
        setItem(e.payload);
        setSeq((n) => n + 1);
      }).then((fn) => {
        unToast = fn;
      });

      void listen<{ message?: string }>('system-notice-toast', (e) => {
        const msg = e.payload?.message?.trim();
        if (msg) {
          setSystemNotice(msg);
        }
      }).then((fn) => {
        unNotice = fn;
      });
    }

    void listen<AppSettings>('settings-updated', (e) => {
      setTheme(e.payload.theme);
      setSoundEnabled(e.payload.soundEnabled);
    }).then((fn) => {
      unSettings = fn;
    });

    if (!embedded) {
      void listen<DragGhostState>('ctrl-drag-ghost', (e) => {
        if (e.payload?.active) {
          setDragGhost(e.payload);
        } else {
          setDragGhost(null);
        }
      }).then((fn) => {
        unGhost = fn;
      });
    }

    return () => {
      unToast?.();
      unSettings?.();
      unGhost?.();
      unNotice?.();
    };
  }, [embedded]);

  useEffect(() => {
    if (seq > 0 && soundEnabled) {
      playCopySound();
    }
  }, [seq, soundEnabled]);

  if (dragGhost?.active) {
    return (
      <div className="pointer-events-none flex h-screen w-screen items-center justify-center bg-transparent p-1">
        <div
          className={[
            'flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium shadow-lg transition-colors',
            dragGhost.insideMain
              ? 'border border-dashed border-slate-400/70 bg-white/92 text-slate-700 dark:border-white/30 dark:bg-zinc-900/92 dark:text-slate-200'
              : 'border border-blue-500/80 bg-white/96 text-slate-800 ring-2 ring-blue-500/25 dark:border-blue-400/80 dark:bg-zinc-900/96 dark:text-slate-100',
          ].join(' ')}
        >
          <span
            className={[
              'flex h-5 w-5 shrink-0 items-center justify-center rounded-lg',
              dragGhost.insideMain
                ? 'bg-slate-500/15 text-slate-500 dark:text-slate-300'
                : 'bg-blue-500 text-white',
            ].join(' ')}
          >
            <PictureInPicture2 className="h-3 w-3" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[11px] font-semibold">{dragGhost.title}</div>
            <div className="truncate text-[9.5px] opacity-65">
              {dragGhost.insideMain ? '拖出窗口松手贴图 · Esc 取消' : '松手贴为桌面卡片'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (systemNotice) {
    return (
      <div className="pointer-events-none flex h-screen w-screen items-center justify-center bg-transparent px-1">
        <div className="animate-toast-pill flex h-8 max-w-full items-center gap-2 rounded-full border border-amber-500/35 bg-amber-50/96 px-3.5 text-[11.5px] font-medium text-amber-900 shadow-md dark:border-amber-400/35 dark:bg-amber-950/95 dark:text-amber-100">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span className="truncate">{systemNotice}</span>
        </div>
      </div>
    );
  }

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
