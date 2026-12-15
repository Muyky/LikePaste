import React, { useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Pencil,
  PictureInPicture2,
  QrCode,
  ScanText,
  Search,
  Tag,
  X,
} from 'lucide-react';
import type { AppLanguage, ClipboardItem } from '../types';

interface QuickLookContextMenuProps {
  x: number;
  y: number;
  item: ClipboardItem;
  selectedText: string;
  language: AppLanguage;
  isEditableText: boolean;
  textEditMode: boolean;
  mdMode: boolean;
  mdSourceMode: boolean;
  qlSourceView?: boolean;
  markdownPreviewEnabled: boolean;
  revealSensitive: boolean;
  extractOpen: boolean;
  onClose: () => void;
  onCopySelection: () => void;
  onPaste: (plainText: boolean) => void;
  onCopyContent: () => void;
  onToggleEdit: () => void;
  onToggleMarkdown: () => void;
  onOpenFind: () => void;
  onOpenUrl: () => void;
  onPinToDesktop?: () => void;
  onOpenQr?: () => void;
  onExtractText?: () => void;
  onOpenImageEdit?: () => void;
  onSaveImage: () => void;
  onRevealInExplorer: () => void;
  onRenameTitle: () => void;
  onToggleSensitive: () => void;
  onNavigate: (delta: -1 | 1) => void;
  onClosePreview: () => void;
}

export const QuickLookContextMenu: React.FC<QuickLookContextMenuProps> = ({
  x,
  y,
  item,
  selectedText,
  language,
  isEditableText,
  textEditMode,
  mdMode,
  mdSourceMode,
  qlSourceView = false,
  markdownPreviewEnabled,
  revealSensitive,
  extractOpen,
  onClose,
  onCopySelection,
  onPaste,
  onCopyContent,
  onToggleEdit,
  onToggleMarkdown,
  onOpenFind,
  onOpenUrl,
  onPinToDesktop,
  onOpenQr,
  onExtractText,
  onOpenImageEdit,
  onSaveImage,
  onRevealInExplorer,
  onRenameTitle,
  onToggleSensitive,
  onNavigate,
  onClosePreview,
}) => {
  const isEn = language === 'en-US';
  const isImage = item.contentType === 'image';
  const isFiles = item.contentType === 'files';
  const isLink = item.contentType === 'link';
  const isColor = item.contentType === 'color';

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

  const menuW = 240;
  const approxH = 380;
  const maxMenuH = Math.max(160, window.innerHeight - 16);
  const clampedX = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - Math.min(approxH, maxMenuH) - 8));

  const itemCls =
    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white';

  const copyLabel = isImage
    ? isEn
      ? 'Copy Image'
      : '复制图片'
    : isColor
      ? isEn
        ? 'Copy Color'
        : '复制色值'
      : isFiles
        ? isEn
          ? 'Copy File Paths'
          : '复制文件路径'
        : isEn
          ? 'Copy All Text'
          : '复制全文';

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
        onClick={(e) => e.stopPropagation()}
        style={{ left: clampedX, top: clampedY, width: menuW }}
        className="animate-menu-pop fixed max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-slate-900/12 bg-white/95 p-1.5 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-zinc-900/95"
      >
        {selectedText.trim() && (
          <>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCopySelection();
              }}
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <Copy className="h-3.5 w-3.5 text-blue-500" />
                <span>{isEn ? 'Copy Selection' : '复制选中内容'}</span>
              </span>
              <kbd className="font-mono text-[10px] text-slate-400">Ctrl+C</kbd>
            </button>
            <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
          </>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onPaste(false);
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <ClipboardCopy className="h-3.5 w-3.5 text-blue-500" />
            <span>{isEn ? 'Paste Now' : '立即粘贴'}</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400">Enter</kbd>
        </button>

        {!isImage && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onPaste(true);
            }}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isEn ? 'Paste as Plain Text' : '纯文本粘贴'}</span>
            </span>
            <kbd className="font-mono text-[10px] text-slate-400">Shift+Enter</kbd>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onCopyContent();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>{copyLabel}</span>
          </span>
          {isImage && <kbd className="font-mono text-[10px] text-slate-400">Ctrl+C</kbd>}
        </button>

        <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

        {isImage ? (
          <>
            {onPinToDesktop && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPinToDesktop();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <PictureInPicture2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>{isEn ? 'Pin Floating Image' : '悬浮贴图置顶'}</span>
                </span>
              </button>
            )}
            {onExtractText && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExtractText();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <ScanText className="h-3.5 w-3.5 text-violet-500" />
                  <span>
                    {extractOpen
                      ? isEn
                        ? 'Hide OCR Panel'
                        : '收起提取文字面板'
                      : isEn
                        ? 'Extract Text (OCR)'
                        : '提取图片文字 (OCR)'}
                  </span>
                </span>
              </button>
            )}
            {onOpenImageEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenImageEdit();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Pencil className="h-3.5 w-3.5 text-fuchsia-500" />
                  <span>{isEn ? 'Annotate & Edit Image' : '标注 / 打码编辑'}</span>
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSaveImage();
              }}
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <Download className="h-3.5 w-3.5 text-emerald-500" />
                <span>{isEn ? 'Save Image to Desktop' : '保存图片到桌面'}</span>
              </span>
              <kbd className="font-mono text-[10px] text-slate-400">Ctrl+S</kbd>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRevealInExplorer();
              }}
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="h-3.5 w-3.5 text-amber-500" />
                <span>{isEn ? 'Reveal in Explorer' : '在资源管理器中显示原图'}</span>
              </span>
            </button>
          </>
        ) : isFiles ? (
          <>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRevealInExplorer();
              }}
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="h-3.5 w-3.5 text-amber-500" />
                <span>{isEn ? 'Reveal in Explorer' : '在资源管理器中定位'}</span>
              </span>
            </button>
            {onPinToDesktop && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPinToDesktop();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <PictureInPicture2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>{isEn ? 'Pin to Desktop' : '钉到桌面为便签'}</span>
                </span>
              </button>
            )}
          </>
        ) : (
          <>
            {isEditableText && !(mdMode && markdownPreviewEnabled) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleEdit();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Pencil className="h-3.5 w-3.5 text-blue-500" />
                  <span>
                    {textEditMode
                      ? isEn
                        ? 'Done Editing'
                        : '完成编辑并保存'
                      : isEn
                        ? 'Edit Content'
                        : '编辑正文内容'}
                  </span>
                </span>
              </button>
            )}
            {markdownPreviewEnabled && (item.contentType === 'text' || item.contentType === 'code') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleMarkdown();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Code2 className="h-3.5 w-3.5 text-indigo-500" />
                  <span>
                    {item.contentType === 'text' && !mdMode
                      ? qlSourceView
                        ? isEn
                          ? 'Switch to Markdown Preview'
                          : '切换回 Markdown 渲染预览'
                        : isEn
                          ? 'View Raw Source'
                          : '查看纯文本源码'
                      : mdMode
                        ? mdSourceMode
                          ? isEn
                            ? 'Back to WYSIWYG'
                            : '切换回所见即所得'
                          : isEn
                            ? 'Edit Markdown Source'
                            : '切换为 Markdown 源码'
                        : isEn
                          ? 'Open Markdown WYSIWYG'
                          : '切换 Markdown 所见即所得'}
                  </span>
                </span>
              </button>
            )}
            {isEditableText && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFind();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>{isEn ? 'Find in Page' : '页内查找'}</span>
                </span>
                <kbd className="font-mono text-[10px] text-slate-400">Ctrl+F</kbd>
              </button>
            )}
            {isLink && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUrl();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <ExternalLink className="h-3.5 w-3.5 text-sky-500" />
                  <span>{isEn ? 'Open in Browser' : '在浏览器中打开'}</span>
                </span>
              </button>
            )}
            {onPinToDesktop && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPinToDesktop();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <PictureInPicture2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>{isEn ? 'Pin to Desktop' : '钉到桌面为便签'}</span>
                </span>
              </button>
            )}
            {onOpenQr && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQr();
                }}
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <QrCode className="h-3.5 w-3.5 text-blue-500" />
                  <span>{isEn ? 'Generate QR Code' : '生成二维码'}</span>
                </span>
              </button>
            )}
          </>
        )}

        <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />

        <button
          type="button"
          onClick={() => {
            onClose();
            onRenameTitle();
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2">
            <Tag className="h-3.5 w-3.5 text-amber-500" />
            <span>{isEn ? 'Rename Title' : '修改自定义标题'}</span>
          </span>
        </button>

        {item.isSensitive && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onToggleSensitive();
            }}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              {revealSensitive ? (
                <EyeOff className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-amber-500" />
              )}
              <span>
                {revealSensitive
                  ? isEn
                    ? 'Hide Sensitive Content'
                    : '隐藏敏感原文'
                  : isEn
                    ? 'Reveal Sensitive Content'
                    : '临时显示敏感原文'}
              </span>
            </span>
          </button>
        )}

        <div className="flex items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate(-1);
            }}
            className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900/[0.04] px-2 py-1 text-[11px] text-slate-600 transition-colors hover:bg-slate-900/10 hover:text-slate-950 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>{isEn ? 'Prev' : '上一条'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate(1);
            }}
            className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900/[0.04] px-2 py-1 text-[11px] text-slate-600 transition-colors hover:bg-slate-900/10 hover:text-slate-950 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
          >
            <span>{isEn ? 'Next' : '下一条'}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onClosePreview();
            }}
            title={isEn ? 'Close Preview (Esc)' : '关闭预览 (Esc)'}
            className="flex items-center justify-center rounded-lg bg-slate-900/[0.04] px-2 py-1 text-[11px] text-slate-500 transition-colors hover:bg-red-500/12 hover:text-red-500 dark:bg-white/[0.06] dark:text-slate-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
