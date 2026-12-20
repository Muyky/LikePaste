import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  FolderOpen,
  Globe,
  GripVertical,
  Layers,
  Pencil,
  PictureInPicture2,
  QrCode,
  ScanText,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import { openImageStudio, openPinImageWindow, resolveImageSrc, startNativeFileDrag } from '../lib/api';
import { ImageStage } from './ImageStage';
import { LazyMarkdownEditor } from './LazyMarkdownEditor';
import {
  formatRelativeTime,
  getContrastText,
  getItemDisplayTitle,
  parseFiles,
  TYPE_META,
} from '../lib/itemUtils';
const LazyMarkdownView = React.lazy(() =>
  import('./MarkdownView').then((m) => ({ default: m.MarkdownView }))
);
import { isEnglishLanguage } from '../lib/i18nDomBridge';
import type { AppLanguage, CardColorMode, ClipboardItem, Pinboard } from '../types';

interface SpotlightPreviewPaneProps {
  item: ClipboardItem | null;
  searchQuery?: string;
  colorMode: CardColorMode;
  language?: AppLanguage;
  markdownPreviewEnabled?: boolean;
  wysiwygMarkdownEnabled?: boolean;
  pinCardsEnabled?: boolean;
  imageEditorEnabled?: boolean;
  pinboards: Pinboard[];
  inStackIndex: number;
  onPaste: (plainText: boolean) => void;
  onCopyOnly: () => void;
  onQuickLook: () => void;
  onEdit: () => void;
  onInlineSave?: (itemId: number, newText: string) => Promise<void> | void;
  onOpenUrl: () => void;
  onRevealFile: () => void;
  onToggleStack?: () => void;
  onToggleFavorite: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onShowQr?: () => void;
  onRunOcr?: () => void;
  onFindSimilarImages?: () => void;
  onPasteOcrText: (text: string) => void;
  onDelete: () => void;
}

export const SpotlightPreviewPane: React.FC<SpotlightPreviewPaneProps> = ({
  item,
  searchQuery,
  colorMode,
  language,
  markdownPreviewEnabled = true,
  wysiwygMarkdownEnabled = false,
  pinCardsEnabled = true,
  imageEditorEnabled = false,
  pinboards,
  inStackIndex,
  onPaste,
  onCopyOnly,
  onQuickLook,
  onEdit,
  onInlineSave,
  onOpenUrl,
  onRevealFile,
  onToggleStack,
  onToggleFavorite,
  onTogglePinboard,
  onShowQr,
  onRunOcr,
  onFindSimilarImages,
  onDelete,
}) => {
  const [pinMenuOpen, setPinMenuOpen] = useState(false);
  const [mdMode, setMdMode] = useState(false);
  const [mdSourceMode, setMdSourceMode] = useState(false);
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saveTimerRef = useRef<number | null>(null);
  const badgeTimerRef = useRef<number | null>(null);
  const pendingInlineRef = useRef<{ id: number; orig: string; next: string } | null>(null);
  const onInlineSaveRef = useRef(onInlineSave);
  onInlineSaveRef.current = onInlineSave;

  const flushInlineSave = useCallback(
    async (targetId: number, originalText: string, nextText: string) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (!onInlineSaveRef.current || nextText === originalText) {
        if (pendingInlineRef.current?.id === targetId && pendingInlineRef.current.next === nextText) {
          pendingInlineRef.current = null;
        }
        setSaveState('idle');
        return;
      }
      setSaveState('saving');
      try {
        await onInlineSaveRef.current(targetId, nextText);
        if (pendingInlineRef.current?.id === targetId && pendingInlineRef.current.next === nextText) {
          pendingInlineRef.current = null;
        }
        setSaveState('saved');
        if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 1500);
      } catch {
        setSaveState('error');
      }
    },
    []
  );

  useEffect(() => {
    if (pendingInlineRef.current && pendingInlineRef.current.id !== item?.id) {
      const p = pendingInlineRef.current;
      if (p.next !== p.orig) {
        void flushInlineSave(p.id, p.orig, p.next);
      } else {
        pendingInlineRef.current = null;
      }
    }
    if (!item) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setDraftText(item.textContent);
    setSaveState('idle');
    setRevealSensitive(false);
    setMdSourceMode(false);
    setMdMode(false);
  }, [item?.id]);

  useEffect(() => {
    if (!markdownPreviewEnabled && mdMode) {
      setMdMode(false);
      setMdSourceMode(false);
    }
  }, [markdownPreviewEnabled, mdMode]);

  useEffect(() => {
    if (!item) return;
    if (!pendingInlineRef.current || pendingInlineRef.current.id !== item.id) {
      setDraftText(item.textContent);
    }
  }, [item?.id, item?.textContent]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (badgeTimerRef.current) {
        window.clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = null;
      }
      const p = pendingInlineRef.current;
      if (p && p.next !== p.orig && onInlineSaveRef.current) {
        pendingInlineRef.current = null;
        void Promise.resolve(onInlineSaveRef.current(p.id, p.next)).catch(() => {});
      }
    };
  }, []);

  if (!item) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-6 text-center text-slate-400 dark:text-slate-500">
        <p className="text-sm font-medium">选择左侧条目查看实时预览</p>
        <p className="text-xs">支持 ↑ ↓ 快速切换 · Enter 立即粘贴</p>
      </div>
    );
  }

  const { label, labelEn, color: typeColor, Icon } = TYPE_META[item.contentType];
  const accentColor = colorMode === 'type' ? typeColor : item.sourceColor;
  const en = language ? language.toLowerCase().startsWith('en') : isEnglishLanguage();
  const isImage = item.contentType === 'image';
  const isColor = item.contentType === 'color';
  const isLink = item.contentType === 'link';
  const isFiles = item.contentType === 'files';

  const isEditableText =
    item.contentType === 'text' || item.contentType === 'code' || item.contentType === 'link';
  const title = getItemDisplayTitle(item, language);

  const handleDraftChange = (nextText: string) => {
    setDraftText(nextText);
    if (!onInlineSave) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const id = item.id;
    const orig = item.textContent;
    pendingInlineRef.current = { id, orig, next: nextText };
    saveTimerRef.current = window.setTimeout(() => {
      void flushInlineSave(id, orig, nextText);
    }, 450);
  };

  return (
    <div
      key={item.id}
      className="animate-preview-fade flex min-w-0 flex-1 flex-col overflow-hidden"
      onMouseLeave={() => setPinMenuOpen(false)}
    >
      {/* Preview Header */}
      <div className="group/spot-hdr flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-900/8 px-4 dark:border-white/10">
        <div className="flex min-w-0 items-center gap-2">
          <div
            style={{ backgroundColor: accentColor }}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
          >
            {item.sourceIcon ? (
              <img
                src={resolveImageSrc(item.sourceIcon)}
                alt={item.sourceApp}
                className="h-4 w-4 object-contain"
              />
            ) : (
              <Icon className="h-3.5 w-3.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {title}
              </span>
              <span className="rounded bg-slate-900/6 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
                {en ? labelEn : label}
              </span>
            </div>
            <div className="truncate text-[10px] text-slate-400">
              {item.sourceApp} · {formatRelativeTime(item.updatedAt, language)} ·{' '}
              {isImage
                ? item.previewTitle || (en ? 'Image' : '图片')
                : en
                  ? `${isEditableText ? draftText.length : item.charCount} chars`
                  : `${isEditableText ? draftText.length : item.charCount} 字符`}
              {isEditableText && saveState === 'saving' && (
                <span className="ml-1.5 text-blue-500">· 保存中...</span>
              )}
              {isEditableText && saveState === 'saved' && (
                <span className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-500">
                  · <Check className="inline h-2.5 w-2.5" /> 已保存
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Icon Strip (Auto-hide until header hovered) */}
        <div
          className={[
            'relative flex shrink-0 items-center gap-0.5 transition-opacity duration-150',
            pinMenuOpen
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0 group-hover/spot-hdr:pointer-events-auto group-hover/spot-hdr:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100',
          ].join(' ')}
        >
          <button
            type="button"
            title={item.isFavorite ? '取消星标置顶 (F)' : '星标置顶 (F)'}
            onClick={onToggleFavorite}
            className={[
              'rounded-lg p-1.5 transition-colors',
              item.isFavorite
                ? 'bg-amber-500/15 text-amber-500'
                : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Star className={`h-3.5 w-3.5 ${item.isFavorite ? 'fill-current' : ''}`} />
          </button>
          {markdownPreviewEnabled && wysiwygMarkdownEnabled && (item.contentType === 'text' || item.contentType === 'code') && (
            <button
              type="button"
              title={
                mdMode
                  ? mdSourceMode
                    ? '切换回所见即所得'
                    : '切换为 Markdown 源码'
                  : '使用 Markdown 所见即所得视图'
              }
              onClick={() => {
                if (!mdMode) {
                  setMdMode(true);
                  setMdSourceMode(false);
                } else if (!mdSourceMode) {
                  setMdSourceMode(true);
                } else {
                  setMdMode(false);
                  setMdSourceMode(false);
                }
              }}
              className={[
                'rounded-lg p-1.5 transition-colors',
                mdMode && mdSourceMode
                  ? 'bg-blue-500 text-white'
                  : mdMode
                    ? 'bg-blue-500/15 text-blue-500'
                    : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
              ].join(' ')}
            >
              <Code2 className="h-3.5 w-3.5" />
            </button>
          )}
          {!isImage && !isFiles && onShowQr && (
            <button
              type="button"
              title="生成二维码"
              onClick={onShowQr}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <QrCode className="h-3.5 w-3.5" />
            </button>
          )}
          {isImage && (
            <>
              {pinCardsEnabled && (
                <button
                  type="button"
                  title="悬浮贴图置顶到屏幕"
                  onClick={() => void openPinImageWindow(item.id)}
                  className="rounded-lg p-1.5 text-blue-500 transition-colors hover:bg-blue-500/12"
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                </button>
              )}
              {imageEditorEnabled && (
                <button
                  type="button"
                  title="编辑图片（标注、打码、背景）"
                  onClick={() => void openImageStudio(item.id)}
                  className="rounded-lg p-1.5 text-fuchsia-500 transition-colors hover:bg-fuchsia-500/12"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                </button>
              )}
              {onRunOcr && (
                <button
                  type="button"
                  title="本地离线 OCR 提取图片文字"
                  onClick={onRunOcr}
                  className="rounded-lg p-1.5 text-violet-500 transition-colors hover:bg-violet-500/12"
                >
                  <ScanText className="h-3.5 w-3.5" />
                </button>
              )}
              {onFindSimilarImages && (
                <button
                  type="button"
                  title="查找相似图片 (64-bit dHash)"
                  onClick={onFindSimilarImages}
                  className="rounded-lg p-1.5 text-indigo-500 transition-colors hover:bg-indigo-500/12"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
          <button
            type="button"
            title="仅复制到剪贴板"
            onClick={onCopyOnly}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          {onToggleStack && (
            <button
              type="button"
              title="加入/移出连续粘贴队列"
              onClick={onToggleStack}
              className={[
                'rounded-lg p-1.5 transition-colors',
                inStackIndex >= 0
                  ? 'bg-blue-500/15 text-blue-500'
                  : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
              ].join(' ')}
            >
              <Layers className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title="收藏到看板"
            onClick={() => setPinMenuOpen((v) => !v)}
            className={[
              'rounded-lg p-1.5 transition-colors',
              item.pinboardIds.length > 0
                ? 'bg-amber-500/12 text-amber-500'
                : 'text-slate-500 hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <FolderKanban className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="编辑别名与内容"
            onClick={onEdit}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="独立大窗预览 (Space)"
            onClick={onQuickLook}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="删除 (Del)"
            onClick={onDelete}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-red-500/15 hover:text-red-500 dark:text-slate-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          {pinMenuOpen && (
            <div className="animate-menu-pop absolute top-9 right-0 z-40 w-40 rounded-xl border border-slate-900/10 bg-white/95 p-1 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-zinc-900/95">
              {pinboards.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-slate-400">暂无看板</div>
              ) : (
                pinboards.map((pb) => {
                  const pinned = item.pinboardIds.includes(pb.id);
                  return (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => onTogglePinboard(pb.id)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          style={{ backgroundColor: pb.color }}
                          className="h-2 w-2 shrink-0 rounded-full"
                        />
                        <span className="truncate">{pb.name}</span>
                      </span>
                      {pinned && <span className="font-bold text-blue-500">✓</span>}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Preview Body */}
      <div className="shelf-scroll-y flex-1 overflow-y-auto p-3.5">
        {item.isSensitive && !revealSensitive ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] p-5 text-center">
            <EyeOff className="h-7 w-7 text-amber-500" />
            <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              敏感信息已自动脱敏隐藏
            </div>
            <button
              type="button"
              onClick={() => setRevealSensitive(true)}
              className="rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-600"
            >
              临时查看原文
            </button>
          </div>
        ) : isColor ? (
          <div
            style={{
              backgroundColor: item.textContent.trim(),
              color: getContrastText(item.textContent),
            }}
            className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl font-mono shadow-inner"
          >
            <span className="text-2xl font-bold tracking-wider">
              {item.textContent.trim().toUpperCase()}
            </span>
            <span className="rounded-full bg-black/15 px-3 py-1 text-[11px] font-medium backdrop-blur-sm">
              双击左侧条目或按 Enter 粘贴色值
            </span>
          </div>
        ) : isImage ? (
          <div className="relative h-full w-full">
            <div
              role="button"
              tabIndex={-1}
              title={en ? 'Drag image file out to another app' : '按住拖动直接拖出图片文件到微信、桌面或 Word'}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                const start = { x: e.clientX, y: e.clientY };
                let started = false;
                const onMove = (ev: PointerEvent) => {
                  if (started) return;
                  if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 5) {
                    started = true;
                    cleanup();
                    void startNativeFileDrag(item.textContent);
                  }
                };
                const cleanup = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', cleanup);
                  window.removeEventListener('pointercancel', cleanup);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', cleanup);
                window.addEventListener('pointercancel', cleanup);
              }}
              className="absolute top-2.5 left-2.5 z-20 flex cursor-grab items-center gap-1 rounded-full border border-white/24 bg-zinc-950/50 px-2 py-1 text-[10.5px] font-medium text-white/90 shadow-md backdrop-blur-xl transition-all hover:bg-zinc-950/70 hover:text-white active:cursor-grabbing"
            >
              <GripVertical className="h-3 w-3" />
              <span>{en ? 'Drag File' : '拖出文件'}</span>
            </div>
            <ImageStage
              key={item.id}
              item={item}
              highlightQuery={searchQuery}
              maxDim={1024}
              thumbDim={480}
              deferFullMs={120}
              zoomable={true}
              className="p-2.5 dark:bg-black/35"
              imgClassName="rounded-lg shadow-md"
            />
          </div>
        ) : isLink ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-500/20 bg-blue-500/8 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Globe className="h-4 w-4 shrink-0 text-blue-500" />
                <span className="truncate text-xs font-semibold text-blue-600 dark:text-blue-300">
                  {item.previewTitle || '网页链接'}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenUrl}
                className="flex shrink-0 items-center gap-1 rounded-lg bg-blue-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-600"
              >
                <ExternalLink className="h-3 w-3" />
                打开链接
              </button>
            </div>
            <textarea
              value={draftText}
              onChange={(e) => handleDraftChange(e.target.value)}
              onBlur={() => void flushInlineSave(item.id, item.textContent, draftText)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  void flushInlineSave(item.id, item.textContent, draftText);
                }
              }}
              rows={4}
              spellCheck={false}
              className="shelf-scroll-y font-code-modern w-full resize-none rounded-xl border border-transparent bg-slate-900/[0.04] p-3 text-xs text-slate-700 outline-none transition-colors focus:border-blue-500/45 focus:bg-white/80 dark:bg-black/30 dark:text-slate-200 dark:focus:bg-black/45"
            />
          </div>
        ) : isFiles ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500">
                共 {parseFiles(item).length} 个文件/文件夹
              </span>
              <button
                type="button"
                onClick={onRevealFile}
                className="flex items-center gap-1 rounded-lg bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-600 hover:bg-amber-500/20 dark:text-amber-400"
              >
                <FolderOpen className="h-3 w-3" />
                在资源管理器中定位
              </button>
            </div>
            <div className="space-y-1.5">
              {parseFiles(item).map((fp, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-lg bg-slate-900/[0.04] px-2.5 py-1.5 font-mono text-[11.5px] text-slate-700 select-text dark:bg-white/[0.06] dark:text-slate-200"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span className="break-all">{fp}</span>
                </div>
              ))}
            </div>
          </div>
        ) : mdMode && markdownPreviewEnabled && wysiwygMarkdownEnabled ? (
          <div className="min-h-full rounded-xl bg-slate-900/[0.03] p-3 dark:bg-black/25">
            <LazyMarkdownEditor
              key={item.id}
              value={draftText}
              sourceMode={mdSourceMode}
              compact
              onChange={handleDraftChange}
              onBlurFlush={() => void flushInlineSave(item.id, item.textContent, draftText)}
            />
          </div>
        ) : item.contentType === 'text' && markdownPreviewEnabled && !mdMode ? (
          <div
            data-user-content="1"
            onDoubleClick={() => setMdMode(true)}
            title="双击进入 Markdown 编辑"
            className="min-h-full cursor-text rounded-xl bg-slate-900/[0.03] p-3 text-slate-700 dark:bg-black/25 dark:text-slate-200"
          >
            <React.Suspense
              fallback={
                <div className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
                  {draftText}
                </div>
              }
            >
              <LazyMarkdownView content={draftText} />
            </React.Suspense>
          </div>
        ) : item.contentType === 'code' ? (
          <textarea
            value={draftText}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => void flushInlineSave(item.id, item.textContent, draftText)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void flushInlineSave(item.id, item.textContent, draftText);
              }
            }}
            spellCheck={false}
            placeholder="点击此处可直接实时编辑代码，自动保存..."
            className="shelf-scroll-y font-code-modern h-full min-h-[220px] w-full resize-none rounded-xl border border-transparent bg-slate-900/[0.04] p-3 text-[12px] text-slate-800 outline-none transition-colors focus:border-blue-500/45 focus:bg-white/80 dark:bg-black/35 dark:text-slate-100 dark:focus:bg-black/50"
          />
        ) : (
          <textarea
            value={draftText}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => void flushInlineSave(item.id, item.textContent, draftText)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void flushInlineSave(item.id, item.textContent, draftText);
              }
            }}
            spellCheck={false}
            placeholder="点击此处可直接实时编辑文本，自动保存..."
            className="shelf-scroll-y font-md-editor h-full min-h-[220px] w-full resize-none rounded-xl border border-transparent bg-slate-900/[0.03] p-3 text-[13px] text-slate-800 outline-none transition-colors focus:border-blue-500/45 focus:bg-white/80 dark:bg-black/25 dark:text-slate-100 dark:focus:bg-black/45"
          />
        )}
      </div>

      {/* Preview Footer CTA */}
      <div className="flex h-11 shrink-0 items-center justify-end gap-2 border-t border-slate-900/8 px-4 dark:border-white/10">
        {!isImage && (
          <button
            type="button"
            onClick={() => onPaste(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-900/12 px-3 py-1.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/6 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <FileText className="h-3.5 w-3.5" />
            纯文本粘贴
          </button>
        )}
        <button
          type="button"
          onClick={() => onPaste(false)}
          className="flex items-center gap-1.5 rounded-xl bg-blue-500 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
        >
          <ClipboardCopy className="h-3.5 w-3.5" />
          立即粘贴 (Enter)
        </button>
      </div>
    </div>
  );
};
