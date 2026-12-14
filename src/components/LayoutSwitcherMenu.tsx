import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  MousePointerClick,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
} from 'lucide-react';
import { LAYOUT_MODE_OPTIONS } from '../lib/layouts';
import type { LayoutMode } from '../types';

function getLayoutIcon(mode: LayoutMode): React.ComponentType<{ className?: string }> {
  switch (mode) {
    case 'top':
      return PanelTop;
    case 'side-right':
      return PanelRight;
    case 'side-left':
      return PanelLeft;
    case 'center-spotlight':
      return Columns2;
    case 'cursor-popover':
      return MousePointerClick;
    default:
      return PanelBottom;
  }
}

export const LayoutMiniPreview: React.FC<{ mode: LayoutMode; active?: boolean }> = ({
  mode,
  active,
}) => {
  const accent = active ? 'bg-blue-500' : 'bg-slate-400/75 dark:bg-slate-500/80';
  return (
    <div className="relative h-8 w-12 shrink-0 overflow-hidden rounded-md border border-slate-900/12 bg-slate-100/80 dark:border-white/15 dark:bg-zinc-800/80">
      {mode === 'bottom' && (
        <div className={`absolute inset-x-0.5 bottom-0.5 h-2.5 rounded-xs ${accent}`} />
      )}
      {mode === 'top' && (
        <div className={`absolute inset-x-0.5 top-0.5 h-2.5 rounded-xs ${accent}`} />
      )}
      {mode === 'side-right' && (
        <div className={`absolute inset-y-0.5 right-0.5 w-3.5 rounded-xs ${accent}`} />
      )}
      {mode === 'side-left' && (
        <div className={`absolute inset-y-0.5 left-0.5 w-3.5 rounded-xs ${accent}`} />
      )}
      {mode === 'center-spotlight' && (
        <div
          className={`absolute inset-x-2 inset-y-1.5 flex gap-0.5 rounded-xs p-0.5 ${
            active ? 'bg-blue-500/90' : 'bg-slate-400/75 dark:bg-slate-500/80'
          }`}
        >
          <div className="h-full w-1/3 rounded-[1px] bg-white/75" />
          <div className="h-full flex-1 rounded-[1px] bg-white/45" />
        </div>
      )}
      {mode === 'cursor-popover' && (
        <div className="relative h-full w-full">
          <div className="absolute top-1.5 left-2 h-1.5 w-1.5 rounded-full bg-slate-500 dark:bg-slate-300" />
          <div className={`absolute top-2.5 left-3.5 h-4 w-4 rounded-xs ${accent}`} />
        </div>
      )}
    </div>
  );
};

interface LayoutSwitcherMenuProps {
  currentMode: LayoutMode;
  compact?: boolean;
  onSelect: (mode: LayoutMode) => void;
}

export const LayoutSwitcherMenu: React.FC<LayoutSwitcherMenuProps> = ({
  currentMode,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ top: 44, left: 8, width: 272, maxHeight: 320 });
  const CurrentIcon = getLayoutIcon(currentMode);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vw = window.innerWidth || 800;
      const vh = window.innerHeight || 600;
      const width = Math.min(272, Math.max(200, vw - 16));
      const left = Math.max(8, Math.min(rect.right - width, vw - width - 8));
      const top = Math.max(8, Math.min(rect.bottom + 6, vh - 160));
      const maxHeight = Math.max(120, vh - top - 8);
      setMenuPos({ top, left, width, maxHeight });
    };
    updatePos();
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        title={`切换显示与排列模式 · 当前：${LAYOUT_MODE_OPTIONS.find((o) => o.id === currentMode)?.label ?? '默认'} (Ctrl+L)`}
        onClick={() => setOpen((v) => !v)}
        className={[
          'flex h-8 w-8 items-center justify-center rounded-xl transition-colors',
          open
            ? 'bg-blue-500/15 text-blue-500'
            : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
        ].join(' ')}
      >
        <CurrentIcon className="h-3.5 w-3.5 shrink-0" />
      </button>

      {open && (
        <div
          style={{
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            maxHeight: menuPos.maxHeight,
          }}
          className="animate-menu-pop shelf-scroll-y fixed z-[70] overflow-y-auto rounded-2xl border border-slate-900/12 bg-white/96 p-1.5 text-xs shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96"
        >
          <div className="flex items-center justify-between px-2 py-1 text-[10px] font-medium text-slate-400">
            <span>显示与排列模式</span>
            <span className="rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[9.5px] dark:bg-white/10">
              Ctrl+L
            </span>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-1">
            {LAYOUT_MODE_OPTIONS.map((opt) => {
              const active = opt.id === currentMode;
              const OptIcon = getLayoutIcon(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelect(opt.id);
                    setOpen(false);
                  }}
                  className={[
                    'flex w-full items-center justify-between gap-1.5 rounded-xl px-2 py-1.5 text-left transition-colors',
                    active
                      ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400'
                      : 'text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <OptIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-medium">{opt.label}</div>
                      <div className="truncate text-[9.5px] opacity-65">{opt.group}</div>
                    </div>
                  </div>
                  {active && <Check className="h-3 w-3 shrink-0 text-blue-500" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
