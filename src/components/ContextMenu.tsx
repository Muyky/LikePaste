import React, { useEffect, useRef } from 'react';
import {
  Check,
  ClipboardCopy,
  Copy,
  Eye,
  FileText,
  Layers,
  Pin,
  Trash2,
} from 'lucide-react';
import type { ClipboardItem, Pinboard } from '../types';

interface ContextMenuProps {
  x: number;
  y: number;
  item: ClipboardItem;
  pinboards: Pinboard[];
  inStack: boolean;
  onClose: () => void;
  onPaste: (plainText: boolean) => void;
  onCopyOnly: () => void;
  onQuickLook: () => void;
  onToggleStack: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onDelete: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  item,
  pinboards,
  inStack,
  onClose,
  onPaste,
  onCopyOnly,
  onQuickLook,
  onToggleStack,
  onTogglePinboard,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Clamp coordinates so menu never overflows the 340px shelf or screen edges
  const menuWidth = 216;
  const estHeight = 258 + Math.min(pinboards.length, 4) * 26;
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - estHeight - 8));

  const isImage = item.contentType === 'image';

  return (
    <div
      ref={menuRef}
      style={{ left, top, width: menuWidth }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 overflow-hidden rounded-xl border border-slate-900/12 bg-white/95 p-1.5 text-xs text-slate-700 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/95 dark:text-slate-200"
    >
      <button
        type="button"
        onClick={() => {
          onPaste(false);
          onClose();
        }}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-medium transition-colors hover:bg-blue-500 hover:text-white"
      >
        <span className="flex items-center gap-2">
          <ClipboardCopy className="h-3.5 w-3.5" />
          立即粘贴
        </span>
        <span className="text-[10px] opacity-65">Enter</span>
      </button>

      {!isImage && (
        <button
          type="button"
          onClick={() => {
            onPaste(true);
            onClose();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-blue-500 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <FileText className="h-3.5 w-3.5" />
            纯文本粘贴
          </span>
          <span className="text-[10px] opacity-65">Shift+↵</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onCopyOnly();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
      >
        <Copy className="h-3.5 w-3.5 opacity-75" />
        仅复制到剪贴板
      </button>

      <button
        type="button"
        onClick={() => {
          onQuickLook();
          onClose();
        }}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
      >
        <span className="flex items-center gap-2">
          <Eye className="h-3.5 w-3.5 opacity-75" />
          独立大窗预览
        </span>
        <span className="text-[10px] opacity-55">Space</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onToggleStack();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
      >
        <Layers className="h-3.5 w-3.5 opacity-75" />
        {inStack ? '移出连续粘贴队列' : '加入连续粘贴队列'}
      </button>

      {pinboards.length > 0 && (
        <>
          <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-medium text-slate-400">
            <Pin className="h-3 w-3" />
            归类到固定看板
          </div>
          <div className="max-h-28 overflow-y-auto">
            {pinboards.map((pb) => {
              const pinned = item.pinboardIds.includes(pb.id);
              return (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => {
                    onTogglePinboard(pb.id);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      style={{ backgroundColor: pb.color }}
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                    />
                    <span className="truncate">{pb.name}</span>
                  </span>
                  {pinned && <Check className="h-3.5 w-3.5 text-blue-500" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
      <button
        type="button"
        onClick={() => {
          onDelete();
          onClose();
        }}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-red-500 transition-colors hover:bg-red-500/12"
      >
        <span className="flex items-center gap-2">
          <Trash2 className="h-3.5 w-3.5" />
          删除记录
        </span>
        <span className="text-[10px] opacity-65">Del</span>
      </button>
    </div>
  );
};
