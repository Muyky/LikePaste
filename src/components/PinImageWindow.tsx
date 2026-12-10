import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Maximize2, Pencil, ScanText, X } from 'lucide-react';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import {
  getItemById,
  openImageStudio,
  pasteItem,
  resizePinWindow,
} from '../lib/api';
import { LiveTextImage } from './LiveTextImage';
import type { ClipboardItem } from '../types';

export const PinImageWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [ratio, setRatio] = useState<number>(1.33);
  const [opacity, setOpacity] = useState(1);
  const [liveTextMode, setLiveTextMode] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const savedSizeRef = useRef<{ w: number; h: number }>({ w: 420, h: 300 });
  const hintTimerRef = useRef<number | null>(null);
  const wheelBusyRef = useRef(false);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 1200);
  }, []);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('id'));
    const r = Number(params.get('ratio'));
    if (Number.isFinite(r) && r > 0.1 && r < 10) {
      setRatio(r);
    }
    if (id > 0) {
      getItemById(id)
        .then((found) => {
          if (found) setItem(found);
        })
        .catch(() => {});
    }
  }, []);

  const closeWindow = useCallback(() => {
    void getCurrentWindow().close();
  }, []);

  // Keyboard shortcuts: Esc to close, T to toggle Live Text
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWindow();
      } else if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey) {
        setLiveTextMode((v) => {
          flashHint(!v ? '实况选字模式（按 T 恢复拖动）' : '拖动贴图模式');
          return !v;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeWindow, flashHint]);

  // Wheel: smooth center-anchored atomic resize in Rust; Ctrl+Wheel: opacity
  const handleWheel = useCallback(
    async (e: React.WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        setOpacity((prev) => {
          const next = Math.max(0.25, Math.min(1, +(prev + delta).toFixed(2)));
          flashHint(`透明度 ${Math.round(next * 100)}%`);
          return next;
        });
        return;
      }

      if (collapsed || wheelBusyRef.current) return;
      wheelBusyRef.current = true;
      try {
        const factor = e.deltaY < 0 ? 1.09 : 0.91;
        await resizePinWindow(factor, ratio);
      } catch {
        // ignore in browser preview
      } finally {
        window.setTimeout(() => {
          wheelBusyRef.current = false;
        }, 32);
      }
    },
    [collapsed, ratio, flashHint]
  );

  const toggleCollapse = async () => {
    try {
      if (!collapsed) {
        savedSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
        await getCurrentWindow().setSize(new LogicalSize(188, 36));
        setCollapsed(true);
      } else {
        await getCurrentWindow().setSize(
          new LogicalSize(savedSizeRef.current.w, savedSizeRef.current.h)
        );
        setCollapsed(false);
      }
    } catch {
      setCollapsed((v) => !v);
    }
  };

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    void getCurrentWindow().startDragging();
  };

  if (!item) {
    return (
      <div className="flex h-screen w-screen items-center justify-center rounded-xl bg-zinc-900/85 text-xs text-white/75 backdrop-blur-xl">
        加载中...
      </div>
    );
  }

  // Collapsed compact pill mode
  if (collapsed) {
    return (
      <div
        onMouseDown={startDrag}
        onDoubleClick={() => void toggleCollapse()}
        className="flex h-screen w-screen cursor-move items-center justify-between gap-2 rounded-full border border-white/20 bg-zinc-900/92 px-3 text-[11px] font-medium text-white shadow-xl backdrop-blur-xl select-none"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
          <span className="truncate">{item.alias || '已折叠贴图'}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="展开贴图"
            onClick={() => void toggleCollapse()}
            className="rounded-full p-1 text-white/75 hover:bg-white/15 hover:text-white"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="关闭 (Esc)"
            onClick={closeWindow}
            className="rounded-full p-1 text-white/75 hover:bg-red-500/80 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ opacity }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onWheel={(e) => void handleWheel(e)}
      onMouseDown={(e) => {
        if (!liveTextMode) startDrag(e);
      }}
      onDoubleClick={(e) => {
        if (!liveTextMode && !(e.target as HTMLElement).closest('button')) {
          void toggleCollapse();
        }
      }}
      className={[
        'relative flex h-screen w-screen items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-zinc-950/90 shadow-2xl transition-opacity duration-150 select-none',
        liveTextMode ? 'cursor-text' : 'cursor-move',
      ].join(' ')}
    >
      {/* Pure full-bleed image with optional Live Text overlay */}
      <LiveTextImage
        item={item}
        interactive={liveTextMode}
        autoFetchLayout={liveTextMode}
        className="h-full w-full"
        imgClassName="h-full w-full object-contain"
        onItemUpdated={(updated) => setItem(updated)}
        onCopiedText={(txt) => flashHint(`已复制 ${txt.length} 字`)}
      />

      {/* CleanShot-style Floating Hover Pill (invisible when not hovered) */}
      <div
        onMouseDown={startDrag}
        className={[
          'absolute top-2 left-1/2 z-30 flex -translate-x-1/2 cursor-move items-center gap-0.5 rounded-full border border-white/15 bg-zinc-900/82 px-1.5 py-1 text-white shadow-xl backdrop-blur-xl transition-all duration-200',
          hovered || liveTextMode
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-1.5 opacity-0',
        ].join(' ')}
      >
        <button
          type="button"
          title={liveTextMode ? '退出图内选字 (T)' : '图内实况选字 (T)'}
          onClick={() => {
            setLiveTextMode((v) => {
              flashHint(!v ? '实况选字已开启' : '拖动贴图模式');
              return !v;
            });
          }}
          className={[
            'rounded-full p-1.5 transition-colors',
            liveTextMode ? 'bg-blue-500 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white',
          ].join(' ')}
        >
          <ScanText className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="复制图片"
          onClick={async () => {
            await pasteItem(item, false, false);
            flashHint('已复制图片');
          }}
          className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="编辑图片"
          onClick={() => void openImageStudio(item.id)}
          className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-white/15" />
        <button
          type="button"
          title="关闭贴图 (Esc)"
          onClick={closeWindow}
          className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-red-500/85 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Transient feedback toast */}
      {hint && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/78 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-lg backdrop-blur-md">
          <Check className="h-3 w-3 text-emerald-400" />
          {hint}
        </div>
      )}
    </div>
  );
};
