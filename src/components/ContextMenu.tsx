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
  FolderKanban,
  FolderOpen,
  Layers,
  Lock,
  Minimize2,
  NotebookPen,
  Pencil,
  PictureInPicture2,
  QrCode,
  ScanText,
  Sigma,
  Sparkles,
  Star,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { hasLatexMath } from './MarkdownView';
import { translate } from '../lib/i18n';
import { TEXT_TRANSFORM_OPTIONS, type TextTransformKind } from '../lib/textTransforms';
import type { AppLanguage, ClipboardItem, Pinboard } from '../types';

export type { TextTransformKind };

interface ContextMenuProps {
  x: number;
  y: number;
  item: ClipboardItem;
  pinboards: Pinboard[];
  inStack: boolean;
  language?: AppLanguage;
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
  cardRenderingMarkdown?: boolean;
  onToggleCardMarkdown?: () => void;
  onIgnoreSourceApp: () => void;
  onDelete: () => void;
}

type ExpandedSection = 'pinboard' | 'more' | null;

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  item,
  pinboards,
  inStack,
  language = 'zh-CN',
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
  cardRenderingMarkdown = false,
  onToggleCardMarkdown,
  onIgnoreSourceApp,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<ExpandedSection>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const menuWidth = 248;
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8)),
    top: Math.max(6, Math.min(y, Math.max(6, window.innerHeight - 280))),
  });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const margin = 6;
    const rect = el.getBoundingClientRect();
    const w = rect.width || menuWidth;
    const h = rect.height || 260;
    const maxLeft = Math.max(margin, window.innerWidth - w - margin);
    const maxTop = Math.max(margin, window.innerHeight - h - margin);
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
  }, [x, y, expanded, confirmDelete, item.id]);

  useEffect(() => {
    setConfirmDelete(false);
  }, [item.id]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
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

  const toggleSection = (sec: ExpandedSection) =>
    setExpanded((prev) => (prev === sec ? null : sec));

  return (
    <div
      ref={menuRef}
      role="menu"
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
          <span className="text-[9.5px]">{inStack ? t('ctx.inStack') : t('ctx.stack')}</span>
        </button>

        <button
          type="button"
          title={t('ctx.edit')}
          onClick={() => {
            onEdit();
            onClose();
          }}
          className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span className="text-[9.5px]">{t('ctx.edit')}</span>
        </button>

        {isImage ? (
          <button
            type="button"
            title="OCR"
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
            title={t('ctx.qr')}
            onClick={() => {
              onShowQr();
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-slate-600 transition-colors hover:bg-white hover:text-blue-600 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="text-[9.5px]">{t('ctx.qr')}</span>
          </button>
        )}
      </div>

      {/* Primary Paste Actions */}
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
          {t('ctx.paste')}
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
            {t('ctx.pastePlain')}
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
          Markdown Table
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
          Word MathML
        </button>
      )}

      {/* Compact 2-Column Row: Preview | Inbox */}
      <div className="my-0.5 grid grid-cols-2 gap-1 px-0.5">
        <button
          type="button"
          onClick={() => {
            onQuickLook();
            onClose();
          }}
          className="flex items-center justify-center gap-1 rounded-lg bg-slate-900/[0.04] px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-900/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/14"
        >
          <Eye className="h-3 w-3 opacity-80" />
          {t('ctx.preview')}
        </button>
        <button
          type="button"
          onClick={() => {
            onSendToScratchpad();
            onClose();
          }}
          className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-600 transition-colors hover:bg-emerald-500 hover:text-white dark:text-emerald-400"
        >
          <NotebookPen className="h-3 w-3" />
          {t('ctx.scratchpad')}
        </button>
      </div>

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
              <PictureInPicture2 className="h-3 w-3" />
              {t('ctx.pinCard')}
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
              {t('ctx.pinCapsule')}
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
          {t('ctx.editImage')}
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
          {t('ctx.similarImages')}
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
          {t('ctx.openLink')}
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
          {t('ctx.revealFile')}
        </button>
      )}

      {/* Group 4: Organize & More */}
      <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

      {pinboards.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => toggleSection('pinboard')}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <FolderKanban className="h-3.5 w-3.5 opacity-75" />
              {t('ctx.pinboard')}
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

      <div>
        <button
          type="button"
          onClick={() => toggleSection('more')}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 opacity-75" />
            {language.startsWith('en') ? 'More Actions' : '更多'}
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 opacity-55 transition-transform ${
              expanded === 'more' ? 'rotate-90' : ''
            }`}
          />
        </button>
        {expanded === 'more' && (
          <div className="mt-0.5 mb-1 space-y-1.5 rounded-lg bg-slate-900/[0.03] p-1.5 dark:bg-white/[0.04]">
            {isTextLike && (
              <div>
                <div className="mb-1 px-1 text-[10px] font-medium text-slate-400 dark:text-zinc-500">
                  {t('ctx.textTransform')}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {TEXT_TRANSFORM_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.desc}
                      onClick={() => {
                        onTransformPaste(opt.id);
                        onClose();
                      }}
                      className="truncate rounded-md bg-white/85 px-2 py-1 text-[11px] transition-colors hover:bg-blue-500 hover:text-white dark:bg-white/[0.06]"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-0.5">
              {item.contentType === 'text' && onToggleCardMarkdown && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleCardMarkdown();
                    onClose();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-[11px] transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <FileText className="h-3 w-3 opacity-80" />
                  {language.startsWith('en')
                    ? cardRenderingMarkdown
                      ? 'Show Card as Source'
                      : 'Show Card as Markdown'
                    : cardRenderingMarkdown
                      ? '卡片切换为源码显示'
                      : '卡片切换为 Markdown 显示'}
                </button>
              )}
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
          </div>
        )}
      </div>

      {/* Group 5: Danger Action (two-click confirm to prevent accidental deletion) */}
      <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
      <button
        type="button"
        onClick={() => {
          if (!confirmDelete) {
            setConfirmDelete(true);
            return;
          }
          onDelete();
          onClose();
        }}
        className={[
          'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors',
          confirmDelete
            ? 'bg-red-500 font-semibold text-white hover:bg-red-600'
            : 'text-red-500 hover:bg-red-500/12',
        ].join(' ')}
      >
        <span className="flex items-center gap-2">
          <Trash2 className="h-3.5 w-3.5" />
          {confirmDelete
            ? language.startsWith('en')
              ? 'Click again to delete'
              : '再次点击确认删除'
            : t('ctx.delete')}
        </span>
        <span className="text-[10px] opacity-65">{confirmDelete ? '!' : 'Del'}</span>
      </button>
    </div>
  );
};
