import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Code2,
  Eye,
  EyeOff,
  FileText,
  Pin,
  QrCode,
  ScanText,
  Wand2,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import {
  closeQuickLook,
  getQuickLookItem,
  getSettings,
  navigateQuickLook,
  openImageStudio,
  openPinImageWindow,
  pasteItem,
  resolveImageSrc,
  runItemOcr,
  updateItemContent,
} from '../lib/api';
import { LiveTextImage } from './LiveTextImage';
import { looksLikeMarkdown, MarkdownView } from './MarkdownView';
import { QrCodeModal } from './QrCodeModal';
import type { AppSettings, ClipboardItem, ThemeMode } from '../types';

export const QuickLookWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [mdMode, setMdMode] = useState(false);
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimerRef = useRef<number | null>(null);
  const savedBadgeTimerRef = useRef<number | null>(null);
  const itemRef = useRef<ClipboardItem | null>(null);
  itemRef.current = item;

  const isEditableText =
    !!item &&
    (item.contentType === 'text' || item.contentType === 'code' || item.contentType === 'link');

  const flushSave = useCallback(async (targetItem: ClipboardItem, nextText: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (nextText === targetItem.textContent) {
      setSaveState('idle');
      return targetItem;
    }
    setSaveState('saving');
    try {
      const updated = await updateItemContent(targetItem.id, targetItem.alias ?? null, nextText);
      if (itemRef.current?.id === updated.id) {
        setItem(updated);
      }
      setSaveState('saved');
      if (savedBadgeTimerRef.current) window.clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 1600);
      return updated;
    } catch {
      setSaveState('idle');
      return targetItem;
    }
  }, []);

  const handleDraftChange = (nextText: string) => {
    setDraftText(nextText);
    if (!item) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const snapshot = item;
    saveTimerRef.current = window.setTimeout(() => {
      void flushSave(snapshot, nextText);
    }, 450);
  };

  useEffect(() => {
    if (!item) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setDraftText(item.textContent);
    setSaveState('idle');
    setRevealSensitive(false);
    setOcrError(null);
    setMdMode(
      (item.contentType === 'text' || item.contentType === 'code') &&
        looksLikeMarkdown(item.textContent)
    );
  }, [item?.id]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (savedBadgeTimerRef.current) window.clearTimeout(savedBadgeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const apply = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply(theme);
  }, [theme]);

  useEffect(() => {
    void getSettings().then((s) => setTheme(s.theme));
    void getQuickLookItem().then(setItem);

    let unItem: (() => void) | undefined;
    let unSettings: (() => void) | undefined;

    void listen<ClipboardItem>('quicklook-item', (e) => {
      setItem(e.payload);
    }).then((fn) => {
      unItem = fn;
    });

    void listen<AppSettings>('settings-updated', (e) => {
      setTheme(e.payload.theme);
    }).then((fn) => {
      unSettings = fn;
    });

    return () => {
      unItem?.();
      unSettings?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const inTextarea = activeEl?.tagName === 'TEXTAREA' || activeEl?.tagName === 'INPUT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && item && isEditableText) {
        e.preventDefault();
        void flushSave(item, draftText);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && item) {
        e.preventDefault();
        void (async () => {
          const latest = isEditableText ? await flushSave(item, draftText) : item;
          await pasteItem(latest, e.shiftKey, true);
        })();
        return;
      }

      if (inTextarea) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (item && isEditableText) void flushSave(item, draftText);
          activeEl?.blur();
        }
        return;
      }

      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        void closeQuickLook();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        void navigateQuickLook(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        void navigateQuickLook(1);
      } else if (e.key === 'Enter' && item) {
        e.preventDefault();
        void (async () => {
          const latest = isEditableText ? await flushSave(item, draftText) : item;
          await pasteItem(latest, e.shiftKey, true);
        })();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, draftText, isEditableText, flushSave]);

  if (!item) {
    return (
      <div className="flex h-screen w-screen items-center justify-center rounded-2xl bg-white/90 text-xs text-slate-500 backdrop-blur-2xl dark:bg-zinc-900/90 dark:text-slate-400">
        正在加载预览...
      </div>
    );
  }

  const isImage = item.contentType === 'image';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/92 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/92">
      {/* Draggable Titlebar */}
      <div
        data-tauri-drag-region
        className="flex h-12 shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-4 dark:border-white/10"
      >
        <div className="pointer-events-none flex items-center gap-2.5">
          {item.sourceIcon ? (
            <img
              src={resolveImageSrc(item.sourceIcon)}
              alt={item.sourceApp}
              className="h-5 w-5 rounded object-contain"
            />
          ) : (
            <span
              style={{ backgroundColor: item.sourceColor }}
              className="h-3 w-3 rounded-full"
            />
          )}
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {item.sourceApp}
          </span>
          <span className="rounded-md bg-slate-900/6 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
            {isImage ? item.previewTitle || 'PNG 图片' : `${isEditableText ? draftText.length : item.charCount} 字符`}
          </span>
          {isEditableText && !mdMode && (
            <span
              className={[
                'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors',
                saveState === 'saved'
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : saveState === 'saving'
                    ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400'
                    : 'bg-slate-900/5 text-slate-400 dark:bg-white/8 dark:text-slate-400',
              ].join(' ')}
            >
              {saveState === 'saved' && <Check className="h-3 w-3" />}
              {saveState === 'saving'
                ? '保存中...'
                : saveState === 'saved'
                  ? '已自动保存'
                  : '支持实时编辑'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {!isImage && item.contentType !== 'files' && (
            <button
              type="button"
              title="生成二维码"
              onClick={() => setQrOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-blue-500 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <QrCode className="h-4 w-4" />
            </button>
          )}
          {(item.contentType === 'text' || item.contentType === 'code') && (
            <button
              type="button"
              title={mdMode ? '切换为实时编辑源码' : 'Markdown / LaTeX 公式渲染'}
              onClick={() => setMdMode((v) => !v)}
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                mdMode
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-900/6 dark:text-slate-400 dark:hover:bg-white/10',
              ].join(' ')}
            >
              <Code2 className="h-3.5 w-3.5" />
              {mdMode ? 'MD / LaTeX' : '实时编辑'}
            </button>
          )}
          {isImage && (
            <>
              <button
                type="button"
                title="悬浮贴图置顶到屏幕 (Pin)"
                onClick={() => void openPinImageWindow(item.id)}
                className="flex items-center gap-1 rounded-lg bg-blue-500/12 px-2 py-1 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-500/20 dark:text-blue-400"
              >
                <Pin className="h-3.5 w-3.5" />
                贴图
              </button>
              <button
                type="button"
                title="打开图片美化与标注编辑器"
                onClick={() => void openImageStudio(item.id)}
                className="flex items-center gap-1 rounded-lg bg-fuchsia-500/12 px-2 py-1 text-[11px] font-medium text-fuchsia-600 transition-colors hover:bg-fuchsia-500/20 dark:text-fuchsia-400"
              >
                <Wand2 className="h-3.5 w-3.5" />
                美化/标注
              </button>
              <button
                type="button"
                disabled={ocrLoading}
                title="重新运行 Windows 本地离线 OCR 提取图片文字"
                onClick={async () => {
                  setOcrLoading(true);
                  setOcrError(null);
                  try {
                    const updated = await runItemOcr(item.id);
                    setItem(updated);
                    if (!updated.ocrText) setOcrError('未在图片中识别到文字');
                  } catch (e) {
                    setOcrError(String(e));
                  } finally {
                    setOcrLoading(false);
                  }
                }}
                className="flex items-center gap-1 rounded-lg bg-violet-500/12 px-2 py-1 text-[11px] font-medium text-violet-600 transition-colors hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-400"
              >
                <ScanText className="h-3.5 w-3.5" />
                {ocrLoading ? '识别中...' : 'OCR'}
              </button>
            </>
          )}
          {item.isSensitive && (
            <button
              type="button"
              title={revealSensitive ? '隐藏敏感原文' : '临时显示敏感原文'}
              onClick={() => setRevealSensitive((v) => !v)}
              className="rounded-lg p-1.5 text-amber-500 hover:bg-amber-500/12"
            >
              {revealSensitive ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => void closeQuickLook()}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Preview Area (unconstrained height) */}
      <div className="flex-1 overflow-auto p-5">
        {item.isSensitive && !revealSensitive ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] p-6 text-center">
            <EyeOff className="h-8 w-8 text-amber-500" />
            <div className="text-sm font-semibold text-amber-600 dark:text-amber-400">
              已自动脱敏隐藏敏感内容
            </div>
            <button
              type="button"
              onClick={() => setRevealSensitive(true)}
              className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
            >
              点击临时查看原文
            </button>
          </div>
        ) : item.contentType === 'color' ? (
          <div
            style={{ backgroundColor: item.textContent.trim() }}
            className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl font-mono text-3xl font-bold text-white shadow-inner"
          >
            <span>{item.textContent.trim().toUpperCase()}</span>
          </div>
        ) : isImage ? (
          <div className="flex h-full flex-col gap-3">
            <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl bg-slate-900/[0.04] p-3 dark:bg-black/40">
              <LiveTextImage
                item={item}
                imgClassName="rounded-lg shadow-lg"
                onItemUpdated={(updated) => setItem(updated)}
              />
            </div>
            {(item.ocrText || ocrError) && (
              <div className="shrink-0 rounded-xl border border-slate-900/8 bg-slate-900/[0.03] p-3 dark:border-white/10 dark:bg-white/[0.04]">
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1 font-semibold text-violet-600 dark:text-violet-400">
                    <ScanText className="h-3.5 w-3.5" />
                    OCR 识别文字
                  </span>
                  {item.ocrText && (
                    <button
                      type="button"
                      onClick={() =>
                        void pasteItem(
                          { ...item, contentType: 'text', textContent: item.ocrText! },
                          true,
                          true
                        )
                      }
                      className="rounded-lg bg-violet-500 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-violet-600"
                    >
                      粘贴识别文字
                    </button>
                  )}
                </div>
                {ocrError ? (
                  <p className="text-xs text-red-500">{ocrError}</p>
                ) : (
                  <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-700 select-text dark:text-slate-200">
                    {item.ocrText}
                  </pre>
                )}
              </div>
            )}
          </div>
        ) : mdMode ? (
          <div className="min-h-full rounded-xl bg-slate-900/[0.03] p-4 dark:bg-black/30">
            <MarkdownView content={draftText} />
          </div>
        ) : isEditableText ? (
          <textarea
            value={draftText}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => {
              if (item && draftText !== item.textContent) {
                void flushSave(item, draftText);
              }
            }}
            spellCheck={false}
            placeholder="可直接在此实时编辑文本，修改将自动保存..."
            className="shelf-scroll-y h-full min-h-[260px] w-full resize-none rounded-xl border border-transparent bg-slate-900/[0.04] p-4 font-mono text-[13.5px] leading-relaxed text-slate-800 outline-none transition-colors focus:border-blue-500/45 focus:bg-white/80 dark:bg-black/35 dark:text-slate-100 dark:focus:bg-black/50"
          />
        ) : (
          <pre className="min-h-full whitespace-pre-wrap break-words rounded-xl bg-slate-900/[0.04] p-4 font-mono text-[13.5px] leading-relaxed text-slate-800 select-text dark:bg-black/35 dark:text-slate-100">
            {item.textContent}
          </pre>
        )}
      </div>

      <QrCodeModal
        text={qrOpen ? item.textContent : null}
        title="手机扫码获取内容"
        onClose={() => setQrOpen(false)}
      />

      {/* Footer Actions */}
      <div className="flex h-12 shrink-0 items-center justify-between border-t border-slate-900/8 px-4 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-900/5 p-0.5 dark:bg-white/8">
            <button
              type="button"
              title="上一条 (←)"
              onClick={() => void navigateQuickLook(-1)}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="下一条 (→)"
              onClick={() => void navigateQuickLook(1)}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            ← → 切换 · Ctrl+S 保存 · Ctrl+Enter 粘贴 · Esc 退出
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!isImage && (
            <button
              type="button"
              onClick={() =>
                void (async () => {
                  const latest = isEditableText ? await flushSave(item, draftText) : item;
                  await pasteItem(latest, true, true);
                })()
              }
              className="flex items-center gap-1.5 rounded-lg border border-slate-900/10 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/5 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <FileText className="h-3.5 w-3.5" />
              纯文本粘贴 (Shift+Enter)
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              void (async () => {
                const latest = isEditableText ? await flushSave(item, draftText) : item;
                await pasteItem(latest, false, true);
              })()
            }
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
