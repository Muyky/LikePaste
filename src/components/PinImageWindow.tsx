import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Maximize2, Minimize2, ScanText, Wand2, X } from 'lucide-react';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import {
  getItemById,
  openImageStudio,
  pasteItem,
} from '../lib/api';
import { LiveTextImage } from './LiveTextImage';
import type { ClipboardItem } from '../types';

export const PinImageWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [opacity, setOpacity] = useState(1);
  const [liveTextMode, setLiveTextMode] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const savedSizeRef = useRef<{ w: number; h: number }>({ w: 420, h: 320 });
  const hintTimerRef = useRef<number | null>(null);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 1300);
  }, []);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('id'));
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
          flashHint(!v ? '已开启图内选字（按 T 恢复拖动）' : '已切换为拖动贴图模式');
          return !v;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeWindow, flashHint]);

  // Wheel: zoom window size; Ctrl+Wheel: adjust opacity
  const handleWheel = async (e: React.WheelEvent) => {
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

    if (collapsed) return;
    try {
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const curW = window.innerWidth;
      const curH = window.innerHeight;
      const nextW = Math.round(Math.max(180, Math.min(1200, curW * factor)));
      const nextH = Math.round(Math.max(120, Math.min(900, curH * factor)));
      await getCurrentWindow().setSize(new LogicalSize(nextW, nextH));
      flashHint(`${nextW} × ${nextH}`);
    } catch {
      // ignore in browser preview
    }
  };

  const toggleCollapse = async () => {
    try {
      if (!collapsed) {
        savedSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
        await getCurrentWindow().setSize(new LogicalSize(220, 40));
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
      <div className="flex h-screen w-screen items-center justify-center rounded-xl bg-zinc-900/90 text-xs text-white/75">
        加载贴图中...
      </div>
    );
  }

  return (
    <div
      style={{ opacity }}
      onWheel={(e) => void handleWheel(e)}
      className="group relative flex h-screen w-screen flex-col overflow-hidden rounded-xl border border-white/20 bg-zinc-950/92 shadow-2xl transition-opacity select-none"
    >
      {/* Top Drag Bar (always visible when collapsed, fades in on hover when expanded) */}
      <div
        onMouseDown={startDrag}
        onDoubleClick={() => void toggleCollapse()}
        className={[
          'flex h-8 shrink-0 cursor-move items-center justify-between gap-1.5 border-b border-white/10 bg-zinc-900/95 px-2 text-[11px] text-white/90 transition-opacity',
          collapsed ? 'opacity-100' : 'opacity-85 group-hover:opacity-100',
        ].join(' ')}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
          <span className="truncate font-medium">
            {item.alias || item.previewTitle || '悬浮贴图'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!collapsed && (
            <>
              <button
                type="button"
                title={liveTextMode ? '退出图内选字模式 (T)' : '开启图内实况选字 (T)'}
                onClick={() => {
                  setLiveTextMode((v) => {
                    flashHint(!v ? '已开启图内选字' : '已切回拖动模式');
                    return !v;
                  });
                }}
                className={[
                  'rounded-md p-1 transition-colors',
                  liveTextMode
                    ? 'bg-blue-500 text-white'
                    : 'text-white/70 hover:bg-white/12 hover:text-white',
                ].join(' ')}
              >
                <ScanText className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="复制原图到剪贴板"
                onClick={async () => {
                  await pasteItem(item, false, false);
                  flashHint('已复制图片');
                }}
                className="rounded-md p-1 text-white/70 transition-colors hover:bg-white/12 hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="打开美化与标注编辑器"
                onClick={() => void openImageStudio(item.id)}
                className="rounded-md p-1 text-white/70 transition-colors hover:bg-white/12 hover:text-fuchsia-300"
              >
                <Wand2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            title={collapsed ? '展开贴图' : '折叠为胶囊'}
            onClick={() => void toggleCollapse()}
            className="rounded-md p-1 text-white/70 transition-colors hover:bg-white/12 hover:text-white"
          >
            {collapsed ? <Maximize2 className="h-3 w-3" /> : <Minimize2 className="h-3 w-3" />}
          </button>
          <button
            type="button"
            title="关闭贴图 (Esc)"
            onClick={closeWindow}
            className="rounded-md p-1 text-white/70 transition-colors hover:bg-red-500/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Image Body */}
      {!collapsed && (
        <div
          onMouseDown={(e) => {
            if (!liveTextMode) startDrag(e);
          }}
          className={[
            'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/50 p-1',
            liveTextMode ? 'cursor-text' : 'cursor-move',
          ].join(' ')}
        >
          <LiveTextImage
            item={item}
            interactive={liveTextMode}
            autoFetchLayout={liveTextMode}
            imgClassName="rounded-md"
            onItemUpdated={(updated) => setItem(updated)}
            onCopiedText={(txt) => flashHint(`已复制 ${txt.length} 字`)}
          />

          {/* Floating Hint Pill */}
          {hint && (
            <div className="pointer-events-none absolute top-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/75 px-2.5 py-0.5 text-[10.5px] font-medium text-white shadow-lg backdrop-blur-md">
              <Check className="h-3 w-3 text-emerald-400" />
              {hint}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
