import React, { useEffect, useRef } from 'react';
import {
  Ban,
  Check,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Layers,
  Lock,
  Pencil,
  Pin,
  QrCode,
  ScanText,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import type { ClipboardItem, Pinboard } from '../types';

export type TextTransformKind = 'single-line' | 'json-pretty' | 'uppercase' | 'lowercase';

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
  onEdit: () => void;
  onOpenUrl: () => void;
  onRevealFile: () => void;
  onTransformPaste: (kind: TextTransformKind) => void;
  onToggleStack: () => void;
  onToggleFavorite: () => void;
  onShowQr: () => void;
  onRunOcr: () => void;
  onToggleSensitive: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onIgnoreSourceApp: () => void;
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
  onEdit,
  onOpenUrl,
  onRevealFile,
  onTransformPaste,
  onToggleStack,
  onToggleFavorite,
  onShowQr,
  onRunOcr,
  onToggleSensitive,
  onTogglePinboard,
  onIgnoreSourceApp,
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

  const isImage = item.contentType === 'image';
  const isLink = item.contentType === 'link';
  const isFiles = item.contentType === 'files';
  const isTextLike = item.contentType === 'text' || item.contentType === 'code';

  const menuWidth = 228;
  const extraHeight = (isTextLike ? 52 : 0) + (isLink || isFiles ? 30 : 0);
  const estHeight = 278 + extraHeight + Math.min(pinboards.length, 3) * 26;
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - estHeight - 8));

  return (
    <div
      ref={menuRef}
      style={{ left, top, width: menuWidth }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-slate-900/12 bg-white/96 p-1.5 text-xs text-slate-700 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96 dark:text-slate-200"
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
          onEdit();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
      >
        <Pencil className="h-3.5 w-3.5 opacity-75" />
        {isImage ? '编辑卡片别名' : '编辑别名与内容'}
      </button>

      {isLink && (
        <button
          type="button"
          onClick={() => {
            onOpenUrl();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-blue-600 transition-colors hover:bg-blue-500/12 dark:text-blue-400"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          在浏览器中打开
        </button>
      )}

      {isFiles && (
        <button
          type="button"
          onClick={() => {
            onRevealFile();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-amber-600 transition-colors hover:bg-amber-500/12 dark:text-amber-400"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          在资源管理器中定位
        </button>
      )}

      {isTextLike && (
        <>
          <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
          <div className="flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-medium text-slate-400">
            <Sparkles className="h-3 w-3" />
            快捷转换并粘贴
          </div>
          <div className="grid grid-cols-2 gap-1 px-1 py-0.5">
            {(
              [
                { id: 'single-line', label: '去换行合并' },
                { id: 'json-pretty', label: 'JSON格式化' },
                { id: 'uppercase', label: '全转大写' },
                { id: 'lowercase', label: '全转小写' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onTransformPaste(t.id);
                  onClose();
                }}
                className="rounded-md bg-slate-900/[0.04] px-2 py-1 text-[11px] transition-colors hover:bg-blue-500 hover:text-white dark:bg-white/[0.06]"
              >
                {t.label}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
      <button
        type="button"
        onClick={() => {
          onToggleFavorite();
          onClose();
        }}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-amber-500/12 hover:text-amber-600 dark:hover:text-amber-400"
      >
        <span className="flex items-center gap-2">
          <Star className={`h-3.5 w-3.5 ${item.isFavorite ? 'fill-amber-400 text-amber-400' : 'opacity-75'}`} />
          {item.isFavorite ? '取消星标置顶' : '星标置顶'}
        </span>
        <span className="text-[10px] opacity-55">F</span>
      </button>

      {isImage && (
        <button
          type="button"
          onClick={() => {
            onRunOcr();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-violet-600 transition-colors hover:bg-violet-500/12 dark:text-violet-400"
        >
          <ScanText className="h-3.5 w-3.5" />
          提取图中文字 (离线 OCR)
        </button>
      )}

      {!isImage && !isFiles && (
        <button
          type="button"
          onClick={() => {
            onShowQr();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
        >
          <QrCode className="h-3.5 w-3.5 opacity-75" />
          生成二维码（传手机）
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onToggleSensitive();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
      >
        <Lock className="h-3.5 w-3.5 opacity-75" />
        {item.isSensitive ? '取消敏感脱敏保护' : '标记敏感脱敏 (60s自毁)'}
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
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-medium text-slate-400">
            <Pin className="h-3 w-3" />
            归类到固定看板
          </div>
          <div className="max-h-24 overflow-y-auto">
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
          onIgnoreSourceApp();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-slate-600 transition-colors hover:bg-amber-500/12 hover:text-amber-600 dark:text-slate-300 dark:hover:text-amber-400"
      >
        <Ban className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="truncate">屏蔽来自「{item.sourceApp}」</span>
      </button>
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
