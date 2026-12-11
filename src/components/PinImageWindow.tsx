import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Maximize2, Minimize2, Pencil, RotateCcw, ScanText, X } from 'lucide-react';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import {
  getItemById,
  openImageStudio,
  pasteItem,
  resizePinWindow,
  resolveImageSrc,
  updateItemContent,
} from '../lib/api';
import type { ClipboardItem } from '../types';
import { LiveTextImage } from './LiveTextImage';

export const PinImageWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [ratio, setRatio] = useState<number>(1.33);
  const [naturalPx, setNaturalPx] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [opacity, setOpacity] = useState(1);
  const [collapsed, setCollapsed] = useState(false);
  const [capsuleSize, setCapsuleSize] = useState<{ w: number; h: number }>({ w: 204, h: 38 });
  const [renamingCapsule, setRenamingCapsule] = useState(false);
  const [capsuleNameDraft, setCapsuleNameDraft] = useState('');
  const [hovered, setHovered] = useState(false);
  const [liveTextEnabled, setLiveTextEnabled] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const savedSizeRef = useRef<{ w: number; h: number }>({ w: 420, h: 300 });
  const hintTimerRef = useRef<number | null>(null);
  const targetRatioFactorRef = useRef(1);
  const zoomInFlightRef = useRef(false);
  const zoomRafRef = useRef<number | null>(null);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 1100);
  }, []);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('id'));
    const r = Number(params.get('ratio'));
    const nw = Number(params.get('nw'));
    const nh = Number(params.get('nh'));
    const startCollapsed = params.get('collapsed') === '1';
    if (Number.isFinite(r) && r > 0.1 && r < 10) {
      setRatio(r);
    }
    if (Number.isFinite(nw) && nw > 0 && Number.isFinite(nh) && nh > 0) {
      setNaturalPx({ w: nw, h: nh });
      if (startCollapsed) {
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(220, Math.min(540, Math.round(nw / dpr)));
        const h = Math.max(140, Math.min(440, Math.round(w / (r > 0.1 ? r : 1.33))));
        savedSizeRef.current = { w, h };
      }
    }
    if (startCollapsed) {
      setCollapsed(true);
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

  // Reset to exact 1:1 native physical pixel size for razor-sharp clarity
  const resetToNativeSize = useCallback(async () => {
    setCtxMenu(null);
    if (naturalPx.w <= 0 || naturalPx.h <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const curPhysW = Math.max(1, window.innerWidth * dpr);
    const factor = naturalPx.w / curPhysW;
    if (Math.abs(factor - 1) < 0.01) {
      flashHint('当前已是 100% 原图');
      return;
    }
    try {
      await resizePinWindow(factor, ratio);
      flashHint('100% 原图大小');
    } catch {
      // ignore in browser preview
    }
  }, [naturalPx, ratio, flashHint]);

  // Dismiss context menu on outside click or blur
  useEffect(() => {
    if (!ctxMenu) return;
    const dismiss = () => setCtxMenu(null);
    window.addEventListener('mousedown', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      window.removeEventListener('mousedown', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [ctxMenu]);

  // Keyboard shortcuts: Esc closes menu -> exits live text -> closes window; '0' resets 100% native size
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (renamingCapsule) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (ctxMenu) {
          setCtxMenu(null);
          return;
        }
        if (liveTextEnabled) {
          setLiveTextEnabled(false);
          flashHint('已退出选字模式');
          return;
        }
        closeWindow();
      } else if (e.key === '0' && !liveTextEnabled && !collapsed) {
        e.preventDefault();
        void resetToNativeSize();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeWindow, ctxMenu, liveTextEnabled, collapsed, flashHint, resetToNativeSize, renamingCapsule]);

  // Damped 60fps zoom pump: smoothly interpolates toward accumulated wheel target without stutter
  const pumpZoom = useCallback(() => {
    if (zoomInFlightRef.current) return;
    const remaining = targetRatioFactorRef.current;
    const diff = Math.abs(remaining - 1);
    if (diff < 0.004) {
      targetRatioFactorRef.current = 1;
      return;
    }

    // Apply smooth exponential damping step (faster when far, buttery deceleration as it settles)
    const stepFactor = diff < 0.025 ? remaining : Math.pow(remaining, 0.44);
    targetRatioFactorRef.current = remaining / stepFactor;
    zoomInFlightRef.current = true;

    void resizePinWindow(stepFactor, ratio)
      .then((res) => {
        const newPhysW = res?.[0] ?? 0;
        if (naturalPx.w > 0 && newPhysW > 0) {
          const pct = Math.round((newPhysW / naturalPx.w) * 100);
          flashHint(`${pct}%`);
        }
      })
      .catch(() => {
        // ignore in browser preview
      })
      .finally(() => {
        zoomInFlightRef.current = false;
        if (Math.abs(targetRatioFactorRef.current - 1) >= 0.004) {
          zoomRafRef.current = window.requestAnimationFrame(() => {
            zoomRafRef.current = null;
            pumpZoom();
          });
        } else {
          targetRatioFactorRef.current = 1;
        }
      });
  }, [ratio, naturalPx.w, flashHint]);

  useEffect(() => {
    return () => {
      if (zoomRafRef.current !== null) {
        window.cancelAnimationFrame(zoomRafRef.current);
      }
    };
  }, []);

  // Wheel: smooth damped center-anchored resize in Rust; Ctrl+Wheel: opacity
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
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
      const clampedDelta = Math.max(-160, Math.min(160, e.deltaY));
      const tickFactor = Math.pow(1.00115, -clampedDelta);
      targetRatioFactorRef.current = Math.max(
        0.55,
        Math.min(1.85, targetRatioFactorRef.current * tickFactor)
      );
      if (!zoomInFlightRef.current && zoomRafRef.current === null) {
        zoomRafRef.current = window.requestAnimationFrame(() => {
          zoomRafRef.current = null;
          pumpZoom();
        });
      }
    },
    [collapsed, flashHint, pumpZoom]
  );

  const toggleCollapse = async () => {
    setCtxMenu(null);
    setRenamingCapsule(false);
    try {
      if (!collapsed) {
        savedSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
        await getCurrentWindow().setSize(new LogicalSize(capsuleSize.w, capsuleSize.h));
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

  const resizeCapsuleByWheel = useCallback(async (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setOpacity((prev) => Math.max(0.25, Math.min(1, +(prev + delta).toFixed(2))));
      return;
    }
    const grow = e.deltaY < 0;
    const nextW = Math.max(152, Math.min(380, capsuleSize.w + (grow ? 18 : -18)));
    const nextH = Math.max(32, Math.min(56, capsuleSize.h + (grow ? 2 : -2)));
    setCapsuleSize({ w: nextW, h: nextH });
    try {
      await getCurrentWindow().setSize(new LogicalSize(nextW, nextH));
    } catch {
      // ignore in browser preview
    }
  }, [capsuleSize]);

  const startCapsuleRename = () => {
    if (!item) return;
    setCapsuleNameDraft(item.alias ?? '');
    setRenamingCapsule(true);
  };

  const commitCapsuleRename = async () => {
    if (!item) {
      setRenamingCapsule(false);
      return;
    }
    const nextAlias = capsuleNameDraft.trim();
    setRenamingCapsule(false);
    if (nextAlias === (item.alias ?? '').trim()) return;
    try {
      const updated = await updateItemContent(item.id, nextAlias || null, item.textContent);
      setItem(updated);
    } catch {
      // ignore error
    }
  };

  const toggleLiveText = useCallback(() => {
    setCtxMenu(null);
    setLiveTextEnabled((prev) => {
      const next = !prev;
      flashHint(next ? '已开启选字模式（可划选图内文字）' : '已切回贴图拖动模式');
      return next;
    });
  }, [flashHint]);

  const startDrag = (e: React.MouseEvent, forceAllow = false) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, [data-pin-menu]')) return;
    if (liveTextEnabled && !forceAllow) return;
    void getCurrentWindow().startDragging();
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const menuW = 172;
    const menuH = 228;
    const x = Math.max(6, Math.min(window.innerWidth - menuW - 6, e.clientX));
    const y = Math.max(6, Math.min(window.innerHeight - menuH - 6, e.clientY));
    setCtxMenu({ x, y });
  };

  if (!item) {
    return (
      <div className="flex h-screen w-screen items-center justify-center rounded-lg bg-zinc-900/85 text-xs text-white/75 backdrop-blur-xl">
        加载中...
      </div>
    );
  }

  // Collapsed compact pill mode (resizable via wheel, supports inline rename synced to item alias)
  if (collapsed) {
    return (
      <div
        style={{ opacity }}
        onWheel={(e) => void resizeCapsuleByWheel(e)}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('input, button')) return;
          startDrag(e, true);
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('input, button')) return;
          void toggleCollapse();
        }}
        title="滚轮调节胶囊大小 · 双击展开贴图"
        className="flex h-screen w-screen cursor-move items-center justify-between gap-2 rounded-full border border-white/20 bg-zinc-900/92 px-3 text-[11.5px] font-medium text-white backdrop-blur-xl select-none"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
          {renamingCapsule ? (
            <input
              type="text"
              autoFocus
              value={capsuleNameDraft}
              onChange={(e) => setCapsuleNameDraft(e.target.value)}
              onBlur={() => void commitCapsuleRename()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitCapsuleRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenamingCapsule(false);
                }
              }}
              placeholder="输入胶囊名称..."
              className="min-w-0 flex-1 rounded-md bg-white/12 px-1.5 py-0.5 text-[11px] text-white outline-none ring-1 ring-blue-400/70"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                startCapsuleRename();
              }}
              title="双击重命名胶囊"
              className="truncate cursor-text"
            >
              {item.alias?.trim() || '已折叠贴图'}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {!renamingCapsule && (
            <button
              type="button"
              title="重命名胶囊"
              onClick={startCapsuleRename}
              className="rounded-full p-1 text-white/65 hover:bg-white/15 hover:text-white"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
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
      onWheel={handleWheel}
      onMouseDown={(e) => startDrag(e)}
      onContextMenu={handleContextMenu}
      onDoubleClick={(e) => {
        if (liveTextEnabled) return;
        if (!(e.target as HTMLElement).closest('button, [data-pin-menu]')) {
          void toggleCollapse();
        }
      }}
      className={[
        'relative flex h-screen w-screen items-center justify-center overflow-hidden rounded-lg bg-zinc-950 select-none',
        liveTextEnabled ? 'cursor-text' : 'cursor-move',
      ].join(' ')}
    >
      {/* Full-bleed exact 100%x100% image with zero border pixel inset so 1:1 display is razor-sharp */}
      {liveTextEnabled ? (
        <LiveTextImage
          item={item}
          interactive={true}
          autoFetchLayout={true}
          onItemUpdated={(updated) => setItem(updated)}
          onCopiedText={(txt) => flashHint(`已复制 ${txt.length} 字`)}
        />
      ) : (
        <img
          src={resolveImageSrc(item.textContent)}
          alt={item.previewTitle || '悬浮贴图'}
          draggable={false}
          decoding="sync"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0 && naturalPx.w === 0) {
              setNaturalPx({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className="block h-full w-full select-none object-fill"
        />
      )}

      {/* Zero-layout-cost crisp inset frame overlay (never steals 2px from image pixels or slows resize) */}
      <div
        className={[
          'pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset',
          liveTextEnabled ? 'ring-blue-400/75' : 'ring-white/22',
        ].join(' ')}
      />

      {/* CleanShot-style Floating Hover Pill (invisible when not hovered; always draggable even in Live Text mode) */}
      <div
        onMouseDown={(e) => startDrag(e, true)}
        className={[
          'absolute top-2 left-1/2 z-30 flex -translate-x-1/2 cursor-move items-center gap-0.5 rounded-full border border-white/15 bg-zinc-900/85 px-1.5 py-1 text-white shadow-xl backdrop-blur-xl transition-all duration-150',
          hovered || liveTextEnabled
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-1.5 opacity-0',
        ].join(' ')}
      >
        <button
          type="button"
          title={liveTextEnabled ? '退出选字模式（恢复整窗拖动）' : '开启选字模式 (Live Text)'}
          onClick={toggleLiveText}
          className={[
            'rounded-full p-1.5 transition-colors',
            liveTextEnabled
              ? 'bg-blue-500 text-white hover:bg-blue-600'
              : 'text-white/80 hover:bg-white/15 hover:text-white',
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
        <button
          type="button"
          title="转化为胶囊（双击可展开）"
          onClick={() => void toggleCollapse()}
          className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
        >
          <Minimize2 className="h-3.5 w-3.5" />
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

      {/* Right-click context menu */}
      {ctxMenu && (
        <div
          data-pin-menu="1"
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }}
          className="fixed z-40 w-43 rounded-xl border border-white/15 bg-zinc-900/95 p-1 text-[11.5px] text-white/90 shadow-2xl backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={toggleLiveText}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
          >
            <span className="flex items-center gap-2">
              <ScanText className="h-3.5 w-3.5 text-blue-400" />
              选字模式
            </span>
            <span
              className={[
                'rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold',
                liveTextEnabled ? 'bg-blue-500 text-white' : 'bg-white/10 text-white/55',
              ].join(' ')}
            >
              {liveTextEnabled ? '开' : '关'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void resetToNativeSize()}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5 text-white/70" />
              100% 原图大小
            </span>
            <span className="font-mono text-[9.5px] text-white/45">0</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setCtxMenu(null);
              await pasteItem(item, false, false);
              flashHint('已复制图片');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
          >
            <Copy className="h-3.5 w-3.5 text-white/70" />
            复制图片
          </button>
          <button
            type="button"
            onClick={() => {
              setCtxMenu(null);
              void openImageStudio(item.id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
          >
            <Pencil className="h-3.5 w-3.5 text-white/70" />
            编辑图片
          </button>
          <button
            type="button"
            onClick={() => void toggleCollapse()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
          >
            <Minimize2 className="h-3.5 w-3.5 text-white/70" />
            折叠为胶囊
          </button>
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={closeWindow}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-400 transition-colors hover:bg-red-500/20"
          >
            <X className="h-3.5 w-3.5" />
            关闭贴图
          </button>
        </div>
      )}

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
