import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ClipboardCopy,
  GripVertical,
  Layers,
  ListChecks,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import { resolveImageSrc } from '../lib/api';
import { getItemDisplayTitle, parseFiles, TYPE_META } from '../lib/itemUtils';
import type { ClipboardItem } from '../types';

const STACK_DRAG_MIME = 'application/x-likepaste-stack-idx';

interface PasteStackPopoverProps {
  open: boolean;
  items: ClipboardItem[];
  autoCollect: boolean;
  pasteNextShortcut: string;
  onClose: () => void;
  onToggleAutoCollect: () => void;
  onPasteNext: () => void;
  onPasteItemAt: (index: number) => void;
  onPasteMergedAll: () => void;
  onRemoveAt: (index: number) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDropExternalCard?: (e: React.DragEvent) => void;
  onReverse: () => void;
  onClear: () => void;
}

export const PasteStackPopover: React.FC<PasteStackPopoverProps> = ({
  open,
  items,
  autoCollect,
  pasteNextShortcut,
  onClose,
  onToggleAutoCollect,
  onPasteNext,
  onPasteItemAt,
  onPasteMergedAll,
  onRemoveAt,
  onReorder,
  onDropExternalCard,
  onReverse,
  onClear,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const hasTextItems = items.some((it) => it.contentType !== 'image');

  const getSummary = (item: ClipboardItem): string => {
    if (item.alias) return item.alias;
    if (item.contentType === 'image') return item.previewTitle ? `图片 ${item.previewTitle}` : '剪贴板图片';
    if (item.contentType === 'files') {
      const files = parseFiles(item);
      const first = files[0]?.split(/[/\\]/).pop() || item.textContent;
      return files.length > 1 ? `${first} 等 ${files.length} 个文件` : first;
    }
    return item.textContent.replace(/\s+/g, ' ').trim() || getItemDisplayTitle(item);
  };

  return (
    <div
      ref={rootRef}
      onClick={(e) => e.stopPropagation()}
      onDragOver={(e) => {
        if (dragIdx === null && onDropExternalCard) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        if (dragIdx === null && onDropExternalCard) {
          onDropExternalCard(e);
        }
      }}
      className="animate-menu-pop absolute top-10 right-0 z-50 flex w-[300px] max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/96 text-xs shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-900/8 px-3 py-2.5 dark:border-white/10">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-blue-500" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">连续粘贴队列</span>
          {items.length > 0 && (
            <span className="rounded-full bg-blue-500/15 px-1.5 py-0.2 font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400">
              {items.length}
            </span>
          )}
        </div>

        {/* Auto-Collect Toggle */}
        <button
          type="button"
          title="开启后，每次 Ctrl+C 新复制的内容将自动追加到队尾"
          onClick={onToggleAutoCollect}
          className={[
            'flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-all',
            autoCollect
              ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/35 dark:text-emerald-400'
              : 'bg-slate-900/5 text-slate-500 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14',
          ].join(' ')}
        >
          <Radio className={`h-3 w-3 ${autoCollect ? 'animate-pulse' : ''}`} />
          {autoCollect ? '自动收集中' : '自动收集'}
        </button>
      </div>

      {/* Sub-toolbar */}
      {items.length > 0 && (
        <div className="flex items-center justify-between border-b border-slate-900/6 bg-slate-900/[0.02] px-3 py-1.5 text-[10.5px] text-slate-500 dark:border-white/6 dark:bg-white/[0.02] dark:text-slate-400">
          <span>
            按 <kbd className="rounded bg-slate-900/8 px-1 py-0.2 font-mono text-[9.5px] dark:bg-white/10">{pasteNextShortcut || 'Ctrl+Shift+V'}</kbd> 依次粘贴
          </span>
          <div className="flex items-center gap-1">
            {items.length > 1 && (
              <button
                type="button"
                title="反转队列顺序"
                onClick={onReverse}
                className="flex items-center gap-0.5 rounded px-1.5 py-0.5 hover:bg-slate-900/8 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <ArrowUpDown className="h-3 w-3" />
                倒序
              </button>
            )}
            <button
              type="button"
              title="清空整个队列"
              onClick={onClear}
              className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-red-500 hover:bg-red-500/12"
            >
              <Trash2 className="h-3 w-3" />
              清空
            </button>
          </div>
        </div>
      )}

      {/* Queue List */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-6 text-center text-slate-400 dark:text-slate-500">
          <Layers className="h-6 w-6 opacity-35" />
          <p className="text-[11.5px] font-medium text-slate-600 dark:text-slate-300">队列暂无条目</p>
          <p className="text-[10.5px] leading-relaxed">
            拖拽卡片至此、选中按 <kbd className="rounded bg-slate-900/8 px-1 font-mono dark:bg-white/10">Q</kbd>，或开启上方「自动收集」连续 <kbd className="rounded bg-slate-900/8 px-1 font-mono dark:bg-white/10">Ctrl+C</kbd> 入队
          </p>
        </div>
      ) : (
        <div className="shelf-scroll-y max-h-56 space-y-1 overflow-y-auto p-2">
          {items.map((item, idx) => {
            const { Icon } = TYPE_META[item.contentType];
            const isNext = idx === 0;
            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  setDragIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(STACK_DRAG_MIME, String(idx));
                }}
                onDragOver={(e) => {
                  if (dragIdx === null || dragIdx === idx) return;
                  e.preventDefault();
                  setOverIdx(idx);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setOverIdx((prev) => (prev === idx ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragIdx;
                  setDragIdx(null);
                  setOverIdx(null);
                  if (from !== null && from !== idx) {
                    onReorder(from, idx);
                  }
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={[
                  'group flex items-center gap-2 rounded-xl border px-2 py-1.5 transition-all',
                  dragIdx === idx ? 'opacity-45' : '',
                  overIdx === idx ? 'border-blue-500 bg-blue-500/12' : '',
                  isNext
                    ? 'border-blue-500/35 bg-blue-500/8 dark:bg-blue-500/12'
                    : 'border-transparent bg-slate-900/[0.03] hover:bg-slate-900/[0.06] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
                ].join(' ')}
              >
                <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-400 opacity-50 group-hover:opacity-100" />

                <span
                  className={[
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold',
                    isNext
                      ? 'bg-blue-500 text-white'
                      : 'bg-slate-900/8 text-slate-500 dark:bg-white/10 dark:text-slate-300',
                  ].join(' ')}
                >
                  {idx + 1}
                </span>

                {item.contentType === 'color' ? (
                  <span
                    style={{ backgroundColor: item.textContent.trim() }}
                    className="h-4 w-4 shrink-0 rounded border border-black/15"
                  />
                ) : item.contentType === 'image' ? (
                  <img
                    src={resolveImageSrc(item.textContent, 480)}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded object-cover"
                  />
                ) : (
                  <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                    {getSummary(item)}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title="立即粘贴此条并移出队列"
                    onClick={() => onPasteItemAt(idx)}
                    className="rounded-md p-1 text-slate-400 opacity-0 transition-opacity hover:bg-blue-500 hover:text-white group-hover:opacity-100"
                  >
                    <ClipboardCopy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="移出队列"
                    onClick={() => onRemoveAt(idx)}
                    className="rounded-md p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer CTAs */}
      {items.length > 0 && (
        <div className="flex items-center gap-1.5 border-t border-slate-900/8 p-2 dark:border-white/10">
          <button
            type="button"
            disabled={!hasTextItems}
            title="将队列中所有文本类条目按顺序换行拼接，一次性粘贴并清空队列"
            onClick={onPasteMergedAll}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-900/12 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-900/6 disabled:opacity-40 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <ListChecks className="h-3.5 w-3.5" />
            合并粘贴
          </button>
          <button
            type="button"
            onClick={onPasteNext}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-blue-500 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            粘贴下一条
          </button>
        </div>
      )}
    </div>
  );
};
