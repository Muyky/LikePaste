import React from 'react';
import { ClipboardCopy, FileText, X } from 'lucide-react';
import { resolveImageSrc } from '../lib/api';
import type { ClipboardItem } from '../types';

interface QuickLookModalProps {
  item: ClipboardItem | null;
  onClose: () => void;
  onPaste: (item: ClipboardItem, plainText: boolean) => void;
}

export const QuickLookModal: React.FC<QuickLookModalProps> = ({
  item,
  onClose,
  onPaste,
}) => {
  if (!item) return null;

  const isImage = item.contentType === 'image';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90%] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-900/10 bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/95"
      >
        <div className="flex items-center justify-between border-b border-slate-900/8 px-4 py-3 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span
              style={{ backgroundColor: item.sourceColor }}
              className="h-3 w-3 rounded-full"
            />
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {item.sourceApp}
            </span>
            <span className="rounded-md bg-slate-900/6 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
              {isImage ? item.previewTitle || 'PNG 图片' : `${item.charCount} 字符`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {item.contentType === 'color' ? (
            <div
              style={{ backgroundColor: item.textContent.trim() }}
              className="flex h-36 items-center justify-center rounded-xl font-mono text-2xl font-bold text-white shadow-inner"
            >
              {item.textContent.trim().toUpperCase()}
            </div>
          ) : isImage ? (
            <div className="flex items-center justify-center rounded-xl bg-slate-900/[0.04] p-2 dark:bg-black/40">
              <img
                src={resolveImageSrc(item.textContent, 480)}
                alt={item.previewTitle || '剪贴板图片'}
                className="max-h-[55vh] max-w-full rounded-lg object-contain shadow-md"
              />
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words rounded-xl bg-slate-900/[0.04] p-3.5 font-mono text-[13px] leading-relaxed text-slate-800 select-text dark:bg-black/35 dark:text-slate-100">
              {item.textContent}
            </pre>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          {!isImage && (
            <button
              type="button"
              onClick={() => {
                onPaste(item, true);
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-900/10 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/5 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <FileText className="h-3.5 w-3.5" />
              纯文本粘贴 (Shift+Enter)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onPaste(item, false);
              onClose();
            }}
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
