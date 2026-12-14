import React, { useEffect, useRef } from 'react';
import {
  FilePlus2,
  FolderPlus,
  Keyboard,
  Layers,
  NotebookPen,
  PauseCircle,
  Pin,
  PinOff,
  PlayCircle,
  Settings,
} from 'lucide-react';
import { LAYOUT_MODE_OPTIONS } from '../lib/layouts';
import type { AppLanguage, LayoutMode } from '../types';

interface PanelContextMenuProps {
  x: number;
  y: number;
  layoutMode: LayoutMode;
  paused: boolean;
  keepOpen: boolean;
  stackCount: number;
  language?: AppLanguage;
  onClose: () => void;
  onNewCard?: () => void;
  onNewPinboard: () => void;
  onSelectLayout: (mode: LayoutMode) => void;
  onToggleKeepOpen: () => void;
  onTogglePause: () => void;
  onOpenStack?: () => void;
  onOpenScratchpad?: () => void;
  onOpenCheatsheet: () => void;
  onOpenSettings: () => void;
}

export const PanelContextMenu: React.FC<PanelContextMenuProps> = ({
  x,
  y,
  layoutMode,
  paused,
  keepOpen,
  stackCount,
  language = 'zh-CN',
  onClose,
  onNewCard,
  onNewPinboard,
  onSelectLayout,
  onToggleKeepOpen,
  onTogglePause,
  onOpenStack,
  onOpenScratchpad,
  onOpenCheatsheet,
  onOpenSettings,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isEn = language === 'en-US';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const menuW = 248;
  const menuH = 340;
  const maxMenuH = Math.max(120, window.innerHeight - 16);
  const clampedX = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - Math.min(menuH, maxMenuH) - 8));

  const itemCls =
    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white';

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        onClick={(e) => e.stopPropagation()}
        style={{ left: clampedX, top: clampedY, width: menuW }}
        className="fixed max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-slate-900/12 bg-white/95 p-1.5 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-zinc-900/95"
      >
        {onNewCard && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onNewCard();
            }}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <FilePlus2 className="h-3.5 w-3.5 text-blue-500" />
              <span>{isEn ? 'New Card' : '新建卡片'}</span>
            </span>
            <kbd className="font-mono text-[10px] text-slate-400">Ctrl+N</kbd>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onNewPinboard();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <FolderPlus className="h-3.5 w-3.5 text-emerald-500" />
            <span>{isEn ? 'New Pinboard' : '新建看板'}</span>
          </span>
        </button>

        <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

        {/* 6-Layout Switcher Grid */}
        <div className="px-2 py-1">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
            <span>{isEn ? 'Panel Layout' : '界面布局'}</span>
            <kbd className="font-mono text-[9.5px] text-slate-400">Ctrl+L</kbd>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {LAYOUT_MODE_OPTIONS.map((opt) => {
              const active = opt.id === layoutMode;
              const enShort: Record<LayoutMode, string> = {
                bottom: 'Bottom',
                top: 'Top',
                'side-right': 'Right',
                'side-left': 'Left',
                'center-spotlight': 'Spotlight',
                'cursor-popover': 'Popover',
              };
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectLayout(opt.id);
                  }}
                  className={[
                    'rounded-lg px-1.5 py-1 text-[10.5px] font-medium transition-colors',
                    active
                      ? 'bg-blue-500 text-white shadow-xs'
                      : 'bg-slate-900/[0.04] text-slate-600 hover:bg-slate-900/10 hover:text-slate-900 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white',
                  ].join(' ')}
                >
                  {isEn ? enShort[opt.id] : opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

        <button
          type="button"
          onClick={() => {
            onClose();
            onToggleKeepOpen();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            {keepOpen ? (
              <PinOff className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Pin className="h-3.5 w-3.5 text-sky-500" />
            )}
            <span>
              {keepOpen
                ? isEn
                  ? 'Unpin Window (Auto-Hide)'
                  : '取消常驻钉住'
                : isEn
                  ? 'Keep Window Pinned'
                  : '常驻钉住窗口'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onTogglePause();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            {paused ? (
              <PlayCircle className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
            )}
            <span>
              {paused
                ? isEn
                  ? 'Resume Clipboard Monitor'
                  : '恢复剪贴板监听'
                : isEn
                  ? 'Pause Clipboard Monitor'
                  : '暂停剪贴板监听'}
            </span>
          </span>
        </button>

        {(onOpenStack || onOpenScratchpad) && (
          <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
        )}

        {onOpenStack && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenStack();
            }}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-violet-500" />
              <span>{isEn ? 'Paste Stack' : '顺序粘贴栈'}</span>
            </span>
            {stackCount > 0 && (
              <span className="rounded-full bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                {stackCount}
              </span>
            )}
          </button>
        )}

        {onOpenScratchpad && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenScratchpad();
            }}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <NotebookPen className="h-3.5 w-3.5 text-amber-500" />
              <span>{isEn ? 'Scratchpad Inbox' : '临时收集箱'}</span>
            </span>
          </button>
        )}

        <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCheatsheet();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <Keyboard className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>{isEn ? 'Shortcut Cheatsheet' : '快捷键速查'}</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400">Ctrl+/</kbd>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>{isEn ? 'Open Settings' : '打开设置'}</span>
          </span>
        </button>
      </div>
    </div>
  );
};
