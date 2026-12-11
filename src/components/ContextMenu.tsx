import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  ChevronRight,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Layers,
  Lock,
  Minimize2,
  NotebookPen,
  Pencil,
  Pin,
  QrCode,
  ScanText,
  Shield,
  Sigma,
  Sparkles,
  Star,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { hasLatexMath } from './MarkdownView';
import { TEXT_TRANSFORM_OPTIONS, type TextTransformKind } from '../lib/textTransforms';
import type { ClipboardItem, Pinboard } from '../types';

export type { TextTransformKind };

interface ContextMenuProps {
  x: number;
  y: number;
  item: ClipboardItem;
  pinboards: Pinboard[];
  inStack: boolean;
  onClose: () => void;
  onPaste: (plainText: boolean) => void;
  onPasteTableMarkdown?: () => void;
  onPasteWordEquation?: () => void;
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
  onFindSimilarImages?: () => void;
  onPinImage?: () => void;
  onPinCapsule?: () => void;
  onOpenImageStudio?: () => void;
  onToggleSensitive: () => void;
  onSendToScratchpad: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onIgnoreSourceApp: () => void;
  onDelete: () => void;
}

type ExpandedSection = 'pinboard' | 'transform' | 'privacy' | null;

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  item,
  pinboards,
  inStack,
  onClose,
  onPaste,
  onPasteTableMarkdown,
  onPasteWordEquation,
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
  onFindSimilarImages,
  onPinImage,
  onPinCapsule,
  onOpenImageStudio,
  onToggleSensitive,
  onSendToScratchpad,
  onTogglePinboard,
  onIgnoreSourceApp,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<ExpandedSection>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: Math.max(8, Math.min(x, window.innerWidth - 232)),
    top: Math.max(6, Math.min(y, Math.max(6, window.innerHeight - 280))),
  });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const margin = 6;
    const rect = el.getBoundingClientRect();
    const w = rect.width || 224;
    const h = rect.height || 260;
    const maxLeft = Math.max(margin, window.innerWidth - w - margin);
    const maxTop = Math.max(margin, window.innerHeight - h - margin);
    // Prefer opening downward from cursor; if it doesn't fit below, flip upward or clamp inside viewport
    let nextTop = y;
    if (nextTop + h > window.innerHeight - margin) {
      const flipped = y - h;
      nextTop = flipped >= margin ? flipped : maxTop;
    }
    const nextLeft = Math.max(margin, Math.min(x, maxLeft));
    nextTop = Math.max(margin, Math.min(nextTop, maxTop));
    setPos((prev) =>
      prev.left === nextLeft && prev.top === nextTop ? prev : { left: nextLeft, top: nextTop }
    );
  }, [x, y, expanded, item.id]);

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
  const looksLikeTsv =
    !isImage && !isFiles && item.textContent.split('\n').filter((l) => l.includes('\t')).length >= 2;
  const canTableToMd = Boolean(onPasteTableMarkdown && looksLikeTsv);
  const canWordEquation = Boolean(
    onPasteWordEquation && isTextLike && hasLatexMath(item.textContent)
  );

  const menuWidth = 224;

  const toggleSection = (sec: ExpandedSection) =>
    setExpanded((prev) => (prev === sec ? null : sec));

  return (
    <div
      ref={menuRef}
      style={{
        left: pos.left,
        top: pos.top,
        width: menuWidth,
        maxHeight: Math.max(180, window.innerHeight - 12),
      }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="animate-menu-pop shelf-scroll-y fixed z-50 overflow-y-auto rounded-xl border border-slate-900/12 bg-white/96 p-1.5 text-xs text-slate-700 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96 dark:text-slate-200"
    >
      {/* Top Compact Icon Action Strip */}
      <div className="mb-1 grid grid-cols-5 gap-1 rounded-lg bg-slate-900/[0.04] p-1 dark:bg-white/[0.05]">
        <button
          type="button"
          title="仅复制到剪贴板"
          onClick={() => {
            onCopyOnly();
            onClose();
          }}
          className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
        >
          <Copy className="h-3.5 w-3.5" />
          <span className="text-[9.5px]">复制</span>
        </button>

        <button
          type="button"
          title={item.isFavorite ? '取消星标置顶 (F)' : '星标置顶 (F)'}
          onClick={() => {
            onToggleFavorite();
            onClose();
          }}
          className={[
            'flex flex-col items-center justify-center gap-0.5 rounded-md py-1 transition-colors',
            item.isFavorite
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              : 'text-slate-600 hover:bg-white hover:text-amber-600 dark:text-slate-300 dark:hover:bg-white/12',
          ].join(' ')}
        >
          <Star className={`h-3.5 w-3.5 ${item.isFavorite ? 'fill-current' : ''}`} />
          <span className="text-[9.5px]">{item.isFavorite ? '已星标' : '星标'}</span>
        </button>

        <button
          type="button"
          title={inStack ? '移出连续粘贴队列 (Q)' : '加入连续粘贴队列 (Q)'}
          onClick={() => {
            onToggleStack();
            onClose();
          }}
          className={[
            'flex flex-col items-center justify-center gap-0.5 rounded-md py-1 transition-colors',
            inStack
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'text-slate-600 hover:bg-white hover:text-blue-600 dark:text-slate-300 dark:hover:bg-white/12',
          ].join(' ')}
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="text-[9.5px]">{inStack ? '已入队' : '队列'}</span>
        </button>

        <button
          type="button"
          title={isImage ? '编辑图片别名' : '编辑别名与内容'}
          onClick={() => {
            onEdit();
            onClose();
          }}
          className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span className="text-[9.5px]">编辑</span>
        </button>

        {isImage ? (
          <button
            type="button"
            title="离线 OCR 提取图中文字"
            onClick={() => {
              onRunOcr();
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-violet-600 transition-colors hover:bg-violet-500/15 dark:text-violet-400"
          >
            <ScanText className="h-3.5 w-3.5" />
            <span className="text-[9.5px]">OCR</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isFiles}
            title="生成二维码（手机扫码）"
            onClick={() => {
              onShowQr();
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-slate-600 transition-colors hover:bg-white hover:text-blue-600 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="text-[9.5px]">二维码</span>
          </button>
        )}
      </div>

      {/* Primary Actions */}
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
            <FileText className="h-3.5 w-3.5 opacity-80" />
            纯文本粘贴
          </span>
          <span className="text-[10px] opacity-65">Shift+↵</span>
        </button>
      )}

      {canTableToMd && onPasteTableMarkdown && (
        <button
          type="button"
          onClick={() => {
            onPasteTableMarkdown();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-teal-600 transition-colors hover:bg-teal-500/12 dark:text-teal-400"
        >
          <Table2 className="h-3.5 w-3.5" />
          表格转 Markdown 粘贴
        </button>
      )}

      {canWordEquation && onPasteWordEquation && (
        <button
          type="button"
          onClick={() => {
            onPasteWordEquation();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-violet-600 transition-colors hover:bg-violet-500/12 dark:text-violet-400"
        >
          <Sigma className="h-3.5 w-3.5" />
          公式转 Word 原生公式粘贴
        </button>
      )}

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
          onSendToScratchpad();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-emerald-500/12 hover:text-emerald-600 dark:hover:text-emerald-400"
      >
        <NotebookPen className="h-3.5 w-3.5 opacity-75" />
        摘录到收集箱笔记
      </button>

      {(onPinImage || onPinCapsule) && (
        <div className="my-0.5 grid grid-cols-2 gap-1 px-0.5">
          {onPinImage && (
            <button
              type="button"
              onClick={() => {
                onPinImage();
                onClose();
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-blue-500/10 px-2 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-500 hover:text-white dark:text-blue-400"
            >
              <Pin className="h-3 w-3" />
              {isImage ? '贴图置顶' : '钉到桌面'}
            </button>
          )}
          {onPinCapsule && (
            <button
              type="button"
              onClick={() => {
                onPinCapsule();
                onClose();
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-violet-500/10 px-2 py-1 text-[11px] font-medium text-violet-600 transition-colors hover:bg-violet-500 hover:text-white dark:text-violet-400"
            >
              <Minimize2 className="h-3 w-3" />
              转为胶囊
            </button>
          )}
        </div>
      )}

      {isImage && onOpenImageStudio && (
        <button
          type="button"
          onClick={() => {
            onOpenImageStudio();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-fuchsia-600 transition-colors hover:bg-fuchsia-500/12 dark:text-fuchsia-400"
        >
          <Wand2 className="h-3.5 w-3.5" />
          编辑图片（标注 / 打码 / 套壳）
        </button>
      )}

      {isImage && onFindSimilarImages && (
        <button
          type="button"
          onClick={() => {
            onFindSimilarImages();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-indigo-600 transition-colors hover:bg-indigo-500/12 dark:text-indigo-400"
        >
          <Sparkles className="h-3.5 w-3.5" />
          查找相似图片
        </button>
      )}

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

      {/* Collapsible Submenus (keeps default menu ultra-clean & zero-scroll) */}
      <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

      {pinboards.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => toggleSection('pinboard')}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <Pin className="h-3.5 w-3.5 opacity-75" />
              归类到看板
              {item.pinboardIds.length > 0 && (
                <span className="rounded bg-blue-500/15 px-1 text-[9.5px] font-semibold text-blue-500">
                  {item.pinboardIds.length}
                </span>
              )}
            </span>
            <ChevronRight
              className={`h-3.5 w-3.5 opacity-55 transition-transform ${
                expanded === 'pinboard' ? 'rotate-90' : ''
              }`}
            />
          </button>
          {expanded === 'pinboard' && (
            <div className="shelf-scroll-y mt-0.5 mb-1 max-h-28 space-y-0.5 overflow-y-auto rounded-lg bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]">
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
                    className="flex w-full items-center justify-between rounded-md px-2 py-1 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        style={{ backgroundColor: pb.color }}
                        className="h-2 w-2 shrink-0 rounded-full"
                      />
                      <span className="truncate">{pb.name}</span>
                    </span>
                    {pinned && <Check className="h-3.5 w-3.5 text-blue-500" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {isTextLike && (
        <div>
          <button
            type="button"
            onClick={() => toggleSection('transform')}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 opacity-75" />
              文本转换并粘贴
            </span>
            <ChevronRight
              className={`h-3.5 w-3.5 opacity-55 transition-transform ${
                expanded === 'transform' ? 'rotate-90' : ''
              }`}
            />
          </button>
          {expanded === 'transform' && (
            <div className="mt-0.5 mb-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]">
              {TEXT_TRANSFORM_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  title={t.desc}
                  onClick={() => {
                    onTransformPaste(t.id);
                    onClose();
                  }}
                  className="truncate rounded-md bg-white/80 px-2 py-1 text-[11px] transition-colors hover:bg-blue-500 hover:text-white dark:bg-white/[0.06]"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => toggleSection('privacy')}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
        >
          <span className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 opacity-75" />
            隐私与屏蔽
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 opacity-55 transition-transform ${
              expanded === 'privacy' ? 'rotate-90' : ''
            }`}
          />
        </button>
        {expanded === 'privacy' && (
          <div className="mt-0.5 mb-1 space-y-0.5 rounded-lg bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => {
                onToggleSensitive();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-[11px] transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              <Lock className="h-3 w-3 opacity-80" />
              {item.isSensitive ? '取消敏感脱敏保护' : '标记敏感脱敏 (自毁)'}
            </button>
            <button
              type="button"
              onClick={() => {
                onIgnoreSourceApp();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-[11px] text-amber-600 transition-colors hover:bg-amber-500/12 dark:text-amber-400"
            >
              <Ban className="h-3 w-3 shrink-0" />
              <span className="truncate">屏蔽来自「{item.sourceApp}」</span>
            </button>
          </div>
        )}
      </div>

      {/* Danger Action */}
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
