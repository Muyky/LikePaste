import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  PictureInPicture2,
  QrCode,
  ScanText,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import {
  closeQuickLook,
  confirmWindowDestroy,
  copyTextOnly,
  ensureItemOcrLayout,
  getQuickLookItem,
  getQuickLookMode,
  getSettings,
  navigateQuickLook,
  notifyWindowReady,
  openExternalUrl,
  openPinImageWindow,
  pasteItem,
  resizeQuickLookForMode,
  resolveImageSrc,
  revealInExplorer,
  runItemOcr,
  saveItemImageToDesktop,
  updateItemContent,
} from '../lib/api';
const LazyImageEditorPane = React.lazy(() =>
  import('./ImageStudioWindow').then((m) => ({ default: m.ImageEditorPane }))
);
import { ImageStage } from './ImageStage';
import {
  getCachedOcrLayout,
  parseOcrLayout,
  setCachedOcrLayout,
} from './LiveTextImage';
import { LazyMarkdownEditor } from './LazyMarkdownEditor';
const LazyMarkdownView = React.lazy(() =>
  import('./MarkdownView').then((m) => ({ default: m.MarkdownView }))
);
import { translate } from '../lib/i18n';
import { useTheme } from '../hooks/useTheme';
const LazyQrCodeModal = React.lazy(() =>
  import('./QrCodeModal').then((m) => ({ default: m.QrCodeModal }))
);
import { QuickLookContextMenu } from './QuickLookContextMenu';
import {
  CodePreview,
  ColorPreviewCard,
  FilesPreviewCard,
  LinkPreviewCard,
  ReadOnlyTextPreview,
} from './RichContentPreviews';
import type { AppSettings, ClipboardItem, OcrLayout, ThemeMode } from '../types';

function isCjkEnd(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

/** Mode 1: Preserve original visual layout (same-row columns + paragraph gaps) */
function formatOcrPreserved(layout: OcrLayout | null, fallback: string): string {
  if (!layout || layout.lines.length === 0) return fallback.trim();
  const sorted = [...layout.lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { y: number; h: number; items: typeof sorted }[] = [];

  for (const line of sorted) {
    const midY = line.y + line.h * 0.5;
    const match = rows.find((r) => midY >= r.y - r.h * 0.2 && midY <= r.y + r.h * 1.2);
    if (match) {
      match.items.push(line);
      match.y = Math.min(match.y, line.y);
      match.h = Math.max(match.h, line.h);
    } else {
      rows.push({ y: line.y, h: line.h, items: [line] });
    }
  }

  rows.sort((a, b) => a.y - b.y);
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    row.items.sort((a, b) => a.x - b.x);
    const rowText = row.items.map((it) => it.text.trim()).filter(Boolean).join('   ');
    if (!rowText) continue;
    if (i > 0) {
      const prev = rows[i - 1];
      const gap = row.y - (prev.y + prev.h);
      const avgH = (row.h + prev.h) * 0.5;
      if (gap > avgH * 0.72) {
        out.push('');
      }
    }
    out.push(rowText);
  }
  return out.join('\n').trim();
}

/** Mode 2: Smart-merged prose (removes OCR hard line wraps while keeping real paragraphs & lists) */
function formatOcrSmartMerged(layout: OcrLayout | null, fallback: string): string {
  const raw = formatOcrPreserved(layout, fallback);
  if (!raw) return '';
  const paragraphs = raw.split(/\n{2,}/);
  const listRe = /^([•·\-*▪▸]|\d+[.)、]|[（(]\d+[)）])/;
  const endPunctRe = /[。！？.!?:：]$/;

  return paragraphs
    .map((para) => {
      const lines = para
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length <= 1) return lines.join('');

      const avgLen = lines.reduce((s, l) => s + l.length, 0) / lines.length;
      let acc = lines[0];
      for (let i = 1; i < lines.length; i++) {
        const prev = lines[i - 1];
        const cur = lines[i];
        const keepBreak =
          listRe.test(cur) || (endPunctRe.test(prev) && prev.length < avgLen * 0.78);
        if (keepBreak) {
          acc += '\n' + cur;
        } else {
          const prevLast = acc.slice(-1);
          const curFirst = cur.slice(0, 1);
          const needSpace = !(isCjkEnd(prevLast) || isCjkEnd(curFirst));
          acc += (needSpace ? ' ' : '') + cur;
        }
      }
      return acc;
    })
    .join('\n\n')
    .trim();
}

export const QuickLookWindow: React.FC = () => {
  const [item, setItem] = useState<ClipboardItem | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [cardSurfaceStyle, setCardSurfaceStyle] = useState<'solid' | 'glass' | 'frost'>('solid');
  const [language, setLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [noviceMode, setNoviceMode] = useState<boolean>(true);
  const [markdownPreviewEnabled, setMarkdownPreviewEnabled] = useState<boolean>(true);
  const [wysiwygMarkdownEnabled, setWysiwygMarkdownEnabled] = useState<boolean>(false);
  const [imageEditorEnabled, setImageEditorEnabled] = useState<boolean>(false);
  const [qrCodeEnabled, setQrCodeEnabled] = useState<boolean>(false);
  const [ocrEnabled, setOcrEnabled] = useState<boolean>(true);
  const [pinCardsEnabled, setPinCardsEnabled] = useState<boolean>(true);
  const [headerHovered, setHeaderHovered] = useState<boolean>(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [mdMode, setMdMode] = useState(false);
  const [mdSourceMode, setMdSourceMode] = useState(false);
  const [qlSourceView, setQlSourceView] = useState(false);
  const [textEditMode, setTextEditMode] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchIdx, setFindMatchIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [imageEditMode, setImageEditMode] = useState(false);
  const [extractOpen, setExtractOpen] = useState(false);
  const [extractMode, setExtractMode] = useState<'layout' | 'merged'>('layout');
  const [extractWidth, setExtractWidth] = useState<number>(288);
  const [isResizingExtract, setIsResizingExtract] = useState(false);
  const [ocrLayout, setOcrLayout] = useState<OcrLayout | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [extractCopied, setExtractCopied] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    selectedText: string;
  } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [quickToast, setQuickToast] = useState<string | null>(null);
  const quickToastTimerRef = useRef<number | null>(null);
  const [draftText, setDraftText] = useState('');
  const draftTextRef = useRef('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saveTimerRef = useRef<number | null>(null);
  const savedBadgeTimerRef = useRef<number | null>(null);
  const itemRef = useRef<ClipboardItem | null>(null);
  itemRef.current = item;
  const pendingEditRef = useRef<{ item: ClipboardItem; text: string } | null>(null);

  const isEditableText =
    !!item &&
    (item.contentType === 'text' || item.contentType === 'code' || item.contentType === 'link');

  const flushSaveWithStatus = useCallback(
    async (
      targetItem: ClipboardItem,
      nextText: string
    ): Promise<{ item: ClipboardItem; ok: boolean }> => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (nextText === targetItem.textContent) {
        if (pendingEditRef.current?.item.id === targetItem.id) {
          pendingEditRef.current = null;
        }
        setSaveState('idle');
        return { item: targetItem, ok: true };
      }
      setSaveState('saving');
      try {
        const updated = await updateItemContent(targetItem.id, targetItem.alias ?? null, nextText);
        if (
          pendingEditRef.current?.item.id === targetItem.id &&
          pendingEditRef.current.text === nextText
        ) {
          pendingEditRef.current = null;
        }
        if (itemRef.current?.id === updated.id) {
          setItem(updated);
        }
        setSaveState('saved');
        if (savedBadgeTimerRef.current) window.clearTimeout(savedBadgeTimerRef.current);
        savedBadgeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 1600);
        return { item: updated, ok: true };
      } catch {
        setSaveState('error');
        return { item: targetItem, ok: false };
      }
    },
    []
  );

  const flushSave = useCallback(
    async (targetItem: ClipboardItem, nextText: string) => {
      const res = await flushSaveWithStatus(targetItem, nextText);
      return res.item;
    },
    [flushSaveWithStatus]
  );

  const handleDraftChange = (nextText: string) => {
    draftTextRef.current = nextText;
    setDraftText(nextText);
    if (!item) return;
    pendingEditRef.current = { item, text: nextText };
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const snapshot = item;
    saveTimerRef.current = window.setTimeout(() => {
      void flushSaveWithStatus(snapshot, nextText);
    }, 450);
  };

  useEffect(() => {
    if (pendingEditRef.current && pendingEditRef.current.item.id !== item?.id) {
      const pending = pendingEditRef.current;
      if (pending.text !== pending.item.textContent) {
        void flushSaveWithStatus(pending.item, pending.text).then((res) => {
          if (!res.ok) {
            pendingEditRef.current = pending;
            flashQuickToast(
              language === 'en-US' ? 'Previous edit failed to save' : '上一条编辑保存失败'
            );
          }
        });
      } else {
        pendingEditRef.current = null;
      }
    }
    if (!item) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    draftTextRef.current = item.textContent;
    setDraftText(item.textContent);
    setSaveState('idle');
    setRevealSensitive(false);
    setOcrError(null);
    setExtractOpen(false);
    setTextEditMode(false);
    setMdSourceMode(false);
    setQlSourceView(false);
    setHeaderHovered(false);
    setFindOpen(false);
    setFindQuery('');
    setFindMatchIdx(0);
    setEditingTitle(false);
    setContextMenu(null);
    setTitleDraft(item.alias ?? '');
    setOcrLayout(getCachedOcrLayout(item.id) ?? parseOcrLayout(item.metadataJson));
    setExtractedText('');
    setExtractCopied(false);
    if (item.contentType !== 'image') {
      setImageEditMode(false);
    }
    setMdMode(false);
  }, [item?.id, flushSave]);

  useEffect(() => {
    if (!markdownPreviewEnabled && mdMode) {
      setMdMode(false);
    }
  }, [markdownPreviewEnabled, mdMode]);

  // Drag-resize handler for the side text extraction drawer
  const handleExtractResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startW = extractWidth;
      setIsResizingExtract(true);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: MouseEvent) => {
        const dx = startX - ev.clientX;
        const maxW = Math.max(300, Math.min(580, Math.floor(window.innerWidth * 0.65)));
        const nextW = Math.max(200, Math.min(maxW, Math.round(startW + dx)));
        setExtractWidth(nextW);
      };
      const onUp = () => {
        setIsResizingExtract(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [extractWidth]
  );

  // Recompute extracted text when switching between "还原排版" and "智能合并"
  const computeExtracted = useCallback(
    (target: ClipboardItem, mode: 'layout' | 'merged', layoutOverride?: OcrLayout | null) => {
      const layout =
        layoutOverride ??
        ocrLayout ??
        getCachedOcrLayout(target.id) ??
        parseOcrLayout(target.metadataJson);
      const fallback = target.ocrText || '';
      return mode === 'layout'
        ? formatOcrPreserved(layout, fallback)
        : formatOcrSmartMerged(layout, fallback);
    },
    [ocrLayout]
  );

  const handleTriggerExtractText = useCallback(async () => {
    if (!item || item.contentType !== 'image') return;
    if (extractOpen) {
      setExtractOpen(false);
      void resizeQuickLookForMode('preview');
      return;
    }
    setImageEditMode(false);
    setExtractOpen(true);
    void resizeQuickLookForMode('extract');
    setOcrError(null);

    const existingLayout =
      ocrLayout ?? getCachedOcrLayout(item.id) ?? parseOcrLayout(item.metadataJson);
    if (existingLayout || item.ocrText) {
      const txt = computeExtracted(item, extractMode, existingLayout);
      setExtractedText(txt);
      if (txt) return;
    }

    setOcrLoading(true);
    try {
      let res = await ensureItemOcrLayout(item.id);
      let nextLayout = res.layout ?? parseOcrLayout(res.item.metadataJson);
      if (!res.item.ocrText && !nextLayout?.lines.length) {
        res = await runItemOcr(item.id);
        nextLayout = res.layout ?? parseOcrLayout(res.item.metadataJson);
      }
      if (nextLayout) {
        setCachedOcrLayout(res.item.id, nextLayout);
        setOcrLayout(nextLayout);
      }
      setItem(res.item);
      const txt = computeExtracted(res.item, extractMode, nextLayout);
      setExtractedText(txt);
      if (!txt) setOcrError('未在图片中识别到文字');
    } catch (e) {
      setOcrError(String(e));
    } finally {
      setOcrLoading(false);
    }
  }, [item, extractOpen, extractMode, ocrLayout, computeExtracted]);

  // Count Ctrl+F matches in current text/code draft and scroll active match into view
  const findMatchCount = React.useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q || !isEditableText) return 0;
    const hay = draftText.toLowerCase();
    let count = 0;
    let pos = 0;
    while (pos <= hay.length - q.length) {
      const idx = hay.indexOf(q, pos);
      if (idx === -1) break;
      count += 1;
      pos = idx + q.length;
    }
    return count;
  }, [findQuery, draftText, isEditableText]);

  useEffect(() => {
    if (!findOpen || findMatchCount === 0) return;
    const safeIdx = ((findMatchIdx % findMatchCount) + findMatchCount) % findMatchCount;
    const el = document.querySelector(`[data-ql-match="${safeIdx}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [findOpen, findMatchIdx, findMatchCount, findQuery]);

  const enterTextEditMode = useCallback(() => {
    if (!isEditableText) return;
    setMdMode(false);
    setTextEditMode(true);
  }, [isEditableText]);

  const exitTextEditMode = useCallback(() => {
    if (item && isEditableText && draftText !== item.textContent) {
      void flushSave(item, draftText);
    }
    setTextEditMode(false);
  }, [item, isEditableText, draftText, flushSave]);

  const flashQuickToast = useCallback((msg: string) => {
    setQuickToast(msg);
    if (quickToastTimerRef.current) window.clearTimeout(quickToastTimerRef.current);
    quickToastTimerRef.current = window.setTimeout(() => setQuickToast(null), 1600);
  }, []);

  const commitInlineTitle = useCallback(async () => {
    if (!item) {
      setEditingTitle(false);
      return;
    }
    const nextAlias = titleDraft.trim();
    setEditingTitle(false);
    if (nextAlias === (item.alias ?? '').trim()) return;
    try {
      const updated = await updateItemContent(
        item.id,
        nextAlias || null,
        isEditableText ? draftText : item.textContent
      );
      setItem(updated);
      flashQuickToast(nextAlias ? '已保存卡片标题' : '已清除自定义标题');
    } catch {
      // ignore
    }
  }, [item, titleDraft, isEditableText, draftText, flashQuickToast]);

  const handleCopyImage = useCallback(async () => {
    if (!item || item.contentType !== 'image') return;
    await pasteItem(item, false, false);
    flashQuickToast('已复制图片到剪贴板');
  }, [item, flashQuickToast]);

  const handleSaveImage = useCallback(async () => {
    if (!item || item.contentType !== 'image') return;
    try {
      const savedPath = await saveItemImageToDesktop(item.id);
      flashQuickToast(`已保存至桌面：${savedPath.split(/[/\\]/).pop() || '图片'}`);
    } catch (e) {
      flashQuickToast(String(e));
    }
  }, [item, flashQuickToast]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (savedBadgeTimerRef.current) window.clearTimeout(savedBadgeTimerRef.current);
      if (quickToastTimerRef.current) window.clearTimeout(quickToastTimerRef.current);
    };
  }, []);

  useTheme(theme);

  useEffect(() => {
    document.documentElement.dataset.cardSurface = cardSurfaceStyle;
  }, [cardSurfaceStyle]);

  useEffect(() => {
    let cancelled = false;
    const initialDataPromise = Promise.all([
      getSettings(),
      getQuickLookItem(),
      getQuickLookMode(),
    ]).then(async ([s, initialItem, mode]) => {
      if (cancelled) return;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = s.theme === 'dark' || (s.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.dataset.cardSurface = s.cardSurfaceStyle ?? 'solid';
      setTheme(s.theme);
      setCardSurfaceStyle(s.cardSurfaceStyle ?? 'solid');
      setLanguage(s.language === 'en-US' ? 'en-US' : 'zh-CN');
      setNoviceMode(s.noviceMode !== false);
      setMarkdownPreviewEnabled(s.markdownPreviewEnabled !== false);
      setWysiwygMarkdownEnabled(s.wysiwygMarkdownEnabled === true);
      setImageEditorEnabled(s.imageEditorEnabled === true);
      setQrCodeEnabled(s.qrCodeEnabled === true);
      setOcrEnabled(s.ocrEnabled !== false);
      setPinCardsEnabled(s.pinCardsEnabled !== false);
      setImageEditMode(mode === 'edit');
      if (mode === 'edit') setExtractOpen(false);
      // Preload MarkdownView (and KaTeX CSS) before first reveal to prevent dark-mode black flash
      if (initialItem?.contentType === 'text' && s.markdownPreviewEnabled !== false) {
        await import('./MarkdownView').catch(() => undefined);
      }
      if (!cancelled) {
        setItem(initialItem);
      }
    });

    let unItem: (() => void) | undefined;
    let unMode: (() => void) | undefined;
    let unSettings: (() => void) | undefined;
    let unClip: (() => void) | undefined;
    let unDel: (() => void) | undefined;
    let unHideFlush: (() => void) | undefined;
    let unDestroyFlush: (() => void) | undefined;

    void (async () => {
      const [fItem, fHide, fDestroy, fClip, fDel, fMode, fSettings] = await Promise.all([
        listen<ClipboardItem>('quicklook-item', (e) => {
          setItem(e.payload);
        }),
        listen('quicklook-hide-flush', async () => {
          const pending = pendingEditRef.current;
          if (pending && pending.text !== pending.item.textContent) {
            const res = await flushSaveWithStatus(pending.item, pending.text);
            if (!res.ok) {
              flashQuickToast('保存失败，请重试');
              return;
            }
          } else {
            pendingEditRef.current = null;
          }
          setItem(null);
        }),
        listen('flush-and-destroy', async () => {
          const pending = pendingEditRef.current;
          if (pending && pending.text !== pending.item.textContent) {
            const res = await flushSaveWithStatus(pending.item, pending.text);
            if (!res.ok) {
              flashQuickToast('保存失败，已保留当前编辑内容');
              return;
            }
          } else {
            pendingEditRef.current = null;
          }
          await confirmWindowDestroy('quicklook');
        }),
        listen<{ item: ClipboardItem; changed: string[] }>('item-updated', (e) => {
          const updated = e.payload?.item;
          if (updated && itemRef.current && updated.id === itemRef.current.id) {
            setItem(updated);
            if (!pendingEditRef.current) {
              setDraftText(updated.textContent);
            }
          }
        }),
        listen<{ ids: number[] }>('item-deleted', (e) => {
          if (
            itemRef.current &&
            Array.isArray(e.payload?.ids) &&
            e.payload.ids.includes(itemRef.current.id)
          ) {
            void closeQuickLook();
          }
        }),
        listen<string>('quicklook-mode', (e) => {
          setImageEditMode(e.payload === 'edit');
          if (e.payload === 'edit') {
            setExtractOpen(false);
          }
        }),
        listen<AppSettings>('settings-updated', (e) => {
          setTheme(e.payload.theme);
          setCardSurfaceStyle(e.payload.cardSurfaceStyle ?? 'solid');
          setLanguage(e.payload.language === 'en-US' ? 'en-US' : 'zh-CN');
          setNoviceMode(e.payload.noviceMode !== false);
          setMarkdownPreviewEnabled(e.payload.markdownPreviewEnabled !== false);
          setWysiwygMarkdownEnabled(e.payload.wysiwygMarkdownEnabled === true);
          setImageEditorEnabled(e.payload.imageEditorEnabled === true);
          setQrCodeEnabled(e.payload.qrCodeEnabled === true);
          setOcrEnabled(e.payload.ocrEnabled !== false);
          setPinCardsEnabled(e.payload.pinCardsEnabled !== false);
        }),
      ]);

      if (cancelled) {
        fItem();
        fHide();
        fDestroy();
        fClip();
        fDel();
        fMode();
        fSettings();
        return;
      }

      unItem = fItem;
      unHideFlush = fHide;
      unDestroyFlush = fDestroy;
      unClip = fClip;
      unDel = fDel;
      unMode = fMode;
      unSettings = fSettings;
      await initialDataPromise;
      if (cancelled) return;
      // Wait 2 animation frames so React + WebView2 paint the themed surface before DWM reveal
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
      );
      if (cancelled) return;
      await notifyWindowReady('quicklook');
    })();

    const resetHover = () => setHeaderHovered(false);
    const onVisibility = () => {
      if (document.hidden) setHeaderHovered(false);
    };
    window.addEventListener('blur', resetHover);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      unItem?.();
      unMode?.();
      unSettings?.();
      unClip?.();
      unDel?.();
      unHideFlush?.();
      unDestroyFlush?.();
      window.removeEventListener('blur', resetHover);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable =
        activeEl?.tagName === 'TEXTAREA' ||
        activeEl?.tagName === 'INPUT' ||
        Boolean(activeEl?.isContentEditable || activeEl?.closest('[contenteditable="true"]'));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && item && isEditableText) {
        e.preventDefault();
        void flushSave(item, draftText);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && isEditableText) {
        e.preventDefault();
        setMdMode(false);
        setTextEditMode(false);
        setFindOpen(true);
        window.setTimeout(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        }, 20);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && item) {
        if (item.contentType === 'image') {
          e.preventDefault();
          void handleSaveImage();
          return;
        }
        if (isEditableText) {
          e.preventDefault();
          void flushSave(item, draftText);
          return;
        }
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'c' &&
        item?.contentType === 'image' &&
        !inEditable
      ) {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          e.preventDefault();
          void handleCopyImage();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && item) {
        e.preventDefault();
        void (async () => {
          const latest = isEditableText ? await flushSave(item, draftTextRef.current) : item;
          await pasteItem(latest, e.shiftKey, true);
        })();
        return;
      }

      if (inEditable) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (mdMode) {
            setMdMode(false);
            setMdSourceMode(false);
            if (item && draftText !== item.textContent) {
              void flushSave(item, draftText);
            }
          } else {
            exitTextEditMode();
          }
          activeEl?.blur();
        }
        return;
      }

      if (findOpen && e.key === 'Escape') {
        e.preventDefault();
        setFindOpen(false);
        setFindQuery('');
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
          const latest = isEditableText ? await flushSave(item, draftTextRef.current) : item;
          await pasteItem(latest, e.shiftKey, true);
        })();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, draftText, isEditableText, flushSave, handleCopyImage, handleSaveImage, findOpen, exitTextEditMode]);

  if (!item) {
    return (
      <div
        className="card-surface-glass flex h-screen w-screen flex-col overflow-hidden rounded-[8px] border"
        style={{ backgroundColor: 'var(--ql-bg)', borderColor: 'var(--ql-border)' }}
      >
        <div
          data-tauri-drag-region
          className="flex h-11 shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-4 dark:border-white/10"
        >
          <span className="pointer-events-none text-xs font-medium text-slate-500 dark:text-slate-400">
            预览
          </span>
          <button
            type="button"
            title="关闭预览 (Esc)"
            onClick={() => void closeQuickLook()}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
          正在加载预览...
        </div>
      </div>
    );
  }

  const isImage = item.contentType === 'image';
  const isWysiwygEditing = mdMode && markdownPreviewEnabled && wysiwygMarkdownEnabled;
  const isAnyEditing = textEditMode || isWysiwygEditing;

  return (
    <div
      className="card-surface-glass flex h-screen w-screen flex-col overflow-hidden rounded-[8px] border"
      style={{ backgroundColor: 'var(--ql-bg)', borderColor: 'var(--ql-border)' }}
    >
      {/* Compact Unified Top Bar (actions hidden by default, revealed on header hover) */}
      <div
        data-tauri-drag-region
        onMouseEnter={() => setHeaderHovered(true)}
        onMouseLeave={() => {
          setHeaderHovered(false);
          if (!moreMenuOpen) setMoreMenuOpen(false);
        }}
        className="relative z-20 flex h-11 shrink-0 cursor-move items-center justify-between gap-2 border-b border-slate-900/8 px-3 dark:border-white/10"
      >
        <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          {item.sourceIcon ? (
            <img
              src={resolveImageSrc(item.sourceIcon)}
              alt={item.sourceApp}
              className="h-4.5 w-4.5 shrink-0 rounded object-contain"
            />
          ) : (
            <span
              style={{ backgroundColor: item.sourceColor }}
              className="h-2.5 w-2.5 shrink-0 rounded-full"
            />
          )}
          {editingTitle ? (
            <input
              type="text"
              autoFocus
              value={titleDraft}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitInlineTitle()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitInlineTitle();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingTitle(false);
                }
              }}
              placeholder="输入自定义卡片标题（可供搜索）..."
              className="w-44 rounded-lg border border-blue-500/60 bg-white/90 px-2 py-0.5 text-xs font-medium text-slate-800 outline-none dark:bg-zinc-800 dark:text-white"
            />
          ) : (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => {
                setTitleDraft(item.alias ?? '');
                setEditingTitle(true);
              }}
              title={
                item.alias?.trim()
                  ? `自定义标题：${item.alias}（点击修改）`
                  : '点击设置自定义卡片标题（可供搜索）'
              }
              className="group/title flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              {item.alias?.trim() && (
                <Tag className="h-3 w-3 shrink-0 text-amber-500" />
              )}
              <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {item.alias?.trim() || item.sourceApp}
              </span>
              <Pencil className="h-2.5 w-2.5 shrink-0 text-slate-400 opacity-0 transition-opacity group-hover/title:opacity-100" />
            </button>
          )}
          <span className="shrink-0 rounded-md bg-slate-900/5 px-1.5 py-0.5 text-[10.5px] text-slate-500 dark:bg-white/8 dark:text-slate-300">
            {isImage
              ? item.previewTitle || 'PNG'
              : language === 'en-US'
                ? `${isEditableText ? draftText.length : item.charCount} chars`
                : `${isEditableText ? draftText.length : item.charCount} 字`}
          </span>
          {quickToast && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="h-2.5 w-2.5" />
              {quickToast}
            </span>
          )}
          {isEditableText && saveState !== 'idle' && (
            <span
              className={[
                'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                saveState === 'saved'
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : saveState === 'error'
                  ? 'bg-red-500/12 text-red-600 dark:text-red-400'
                  : 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
              ].join(' ')}
            >
              {saveState === 'saved' && <Check className="h-2.5 w-2.5" />}
              {language === 'en-US'
                ? saveState === 'saving'
                  ? 'Saving'
                  : saveState === 'error'
                    ? 'Failed'
                    : 'Saved'
                : saveState === 'saving'
                  ? '保存中'
                  : saveState === 'error'
                    ? '保存失败'
                    : '已保存'}
            </span>
          )}
        </div>

        <div
          className={[
            'relative flex shrink-0 items-center gap-1 transition-opacity duration-150',
            headerHovered || imageEditMode || findOpen || editingTitle || moreMenuOpen
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0',
          ].join(' ')}
        >
          {/* Prev / Next Navigation Pill */}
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

          <div className="mx-0.5 h-3.5 w-px bg-slate-900/10 dark:bg-white/12" />

          {isEditableText && (
            <button
              type="button"
              title={
                language === 'en-US'
                  ? isAnyEditing
                    ? 'Done (Esc)'
                    : 'Edit (or double-click text)'
                  : isAnyEditing
                    ? '完成编辑并保存 (Esc)'
                    : '进入实时编辑模式（也可双击正文）'
              }
              onClick={() => {
                if (isAnyEditing) {
                  if (isWysiwygEditing) {
                    setMdMode(false);
                    setMdSourceMode(false);
                    if (item && draftText !== item.textContent) {
                      void flushSave(item, draftText);
                    }
                  } else {
                    exitTextEditMode();
                  }
                } else if (
                  item.contentType === 'text' &&
                  markdownPreviewEnabled &&
                  wysiwygMarkdownEnabled &&
                  !qlSourceView
                ) {
                  setTextEditMode(false);
                  setMdMode(true);
                  setMdSourceMode(false);
                } else {
                  enterTextEditMode();
                }
              }}
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                isAnyEditing
                  ? 'bg-slate-900/10 text-slate-900 dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
              ].join(' ')}
            >
              <Pencil className="h-3.5 w-3.5" />
              {noviceMode && translate(language, isAnyEditing ? 'ql.done' : 'ql.edit')}
            </button>
          )}
          {markdownPreviewEnabled &&
            (item.contentType === 'text' || (item.contentType === 'code' && wysiwygMarkdownEnabled)) && (
            <button
              type="button"
              title={
                item.contentType === 'text'
                  ? isWysiwygEditing
                    ? mdSourceMode
                      ? language === 'en-US'
                        ? 'Back to WYSIWYG'
                        : '切换回所见即所得'
                      : language === 'en-US'
                        ? 'Edit Markdown Source'
                        : '切换为 Markdown 源码'
                    : textEditMode
                      ? language === 'en-US'
                        ? 'Switch to Markdown Preview'
                        : '切换回 Markdown 渲染预览'
                      : qlSourceView
                        ? language === 'en-US'
                          ? 'Switch to Markdown Preview'
                          : '切换回 Markdown 渲染预览'
                        : language === 'en-US'
                          ? 'View Raw Source'
                          : '查看纯文本源码'
                  : mdMode
                    ? mdSourceMode
                      ? language === 'en-US'
                        ? 'Exit Markdown'
                        : '退出 Markdown 回到只读预览'
                      : language === 'en-US'
                        ? 'Edit Markdown Source'
                        : '切换为 Markdown 源码'
                    : language === 'en-US'
                      ? 'Open Markdown WYSIWYG'
                      : '使用 Markdown 所见即所得视图'
              }
              onClick={() => {
                if (item.contentType === 'text') {
                  if (isWysiwygEditing) {
                    setMdSourceMode((v) => !v);
                  } else if (textEditMode) {
                    exitTextEditMode();
                    setQlSourceView(false);
                  } else {
                    setQlSourceView((v) => !v);
                  }
                } else {
                  setTextEditMode(false);
                  if (!mdMode) {
                    setMdMode(true);
                    setMdSourceMode(false);
                  } else if (!mdSourceMode) {
                    setMdSourceMode(true);
                  } else {
                    setMdMode(false);
                    setMdSourceMode(false);
                  }
                }
              }}
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                (item.contentType === 'text' && (qlSourceView || (isWysiwygEditing && mdSourceMode))) ||
                (item.contentType === 'code' && mdMode && mdSourceMode)
                  ? 'bg-slate-900/10 text-slate-900 dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
              ].join(' ')}
            >
              <Code2 className="h-3.5 w-3.5" />
              {noviceMode &&
                (item.contentType === 'text'
                  ? isWysiwygEditing
                    ? mdSourceMode
                      ? language === 'en-US'
                        ? 'WYSIWYG'
                        : '所见即所得'
                      : language === 'en-US'
                        ? 'Source'
                        : '源码'
                    : qlSourceView
                      ? language === 'en-US'
                        ? 'MD'
                        : 'Markdown'
                      : language === 'en-US'
                        ? 'Source'
                        : '源码'
                  : mdMode
                    ? mdSourceMode
                      ? language === 'en-US'
                        ? 'WYSIWYG'
                        : '所见即所得'
                      : language === 'en-US'
                        ? 'Source'
                        : '源码'
                    : 'MD')}
            </button>
          )}
          {isImage && imageEditorEnabled && (
            <button
              type="button"
              title={imageEditMode ? '返回图片预览' : '在预览窗内标注、打码或套壳编辑'}
              onClick={() => {
                setImageEditMode((v) => {
                  const next = !v;
                  if (next) setExtractOpen(false);
                  void resizeQuickLookForMode(next ? 'edit' : 'preview');
                  return next;
                });
              }}
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                imageEditMode
                  ? 'bg-slate-900/10 text-slate-900 dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
              ].join(' ')}
            >
              <Pencil className="h-3.5 w-3.5" />
              {noviceMode &&
                (language === 'en-US'
                  ? imageEditMode
                    ? 'Done'
                    : 'Edit'
                  : imageEditMode
                    ? '完成'
                    : '编辑')}
            </button>
          )}
          {isImage && ocrEnabled && (
            <button
              type="button"
              disabled={ocrLoading}
              title={
                language === 'en-US'
                  ? 'Extract text on side panel'
                  : '在右侧提取文字（还原图片排版 / 智能合并断行）'
              }
              onClick={() => void handleTriggerExtractText()}
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50',
                extractOpen
                  ? 'bg-slate-900/10 text-slate-900 dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
              ].join(' ')}
            >
              <ScanText className="h-3.5 w-3.5" />
              {noviceMode &&
                (language === 'en-US'
                  ? ocrLoading
                    ? 'Extracting...'
                    : 'Extract'
                  : ocrLoading
                    ? '提取中'
                    : '提字')}
            </button>
          )}
          {pinCardsEnabled && (
            <button
              type="button"
              title={
                isImage
                  ? language === 'en-US'
                    ? 'Pin floating image'
                    : '悬浮贴图置顶到屏幕'
                  : language === 'en-US'
                    ? 'Pin to desktop as sticky card'
                    : '钉到桌面为持久便签卡片'
              }
              onClick={() => void openPinImageWindow(item.id, false)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
              {noviceMode && translate(language, isImage ? 'ql.pinImage' : 'ql.pin')}
            </button>
          )}
          {item.isSensitive && (
            <button
              type="button"
              title={revealSensitive ? '隐藏敏感原文' : '临时显示敏感原文'}
              onClick={() => setRevealSensitive((v) => !v)}
              className="rounded-lg p-1.5 text-amber-500 hover:bg-amber-500/12"
            >
              {revealSensitive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          )}

          {/* Overflow Menu Trigger */}
          <button
            type="button"
            title="更多操作"
            onClick={(e) => {
              e.stopPropagation();
              setMoreMenuOpen((v) => !v);
            }}
            className={[
              'rounded-lg p-1.5 transition-colors',
              moreMenuOpen
                ? 'bg-slate-900/10 text-slate-900 dark:bg-white/15 dark:text-white'
                : 'text-slate-500 hover:bg-slate-900/6 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white',
            ].join(' ')}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>

          {moreMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMoreMenuOpen(false)}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute top-9 right-[86px] z-40 min-w-[204px] rounded-xl border border-slate-900/10 bg-white/95 p-1.5 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/95"
              >
                {!isImage ? (
                  <>
                    {isEditableText && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setMdMode(false);
                          setTextEditMode(false);
                          setFindOpen(true);
                          window.setTimeout(() => findInputRef.current?.focus(), 20);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                      >
                        <span className="flex items-center gap-2">
                          <Search className="h-3.5 w-3.5 text-slate-400" />
                          页内查找
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">Ctrl+F</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void (async () => {
                          const latest = isEditableText ? await flushSave(item, draftTextRef.current) : item;
                          await pasteItem(latest, true, true);
                        })();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="h-3.5 w-3.5 text-slate-400" />
                        纯文本粘贴
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">Shift+Enter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        const textToCopy = isEditableText ? draftText : item.textContent;
                        void copyTextOnly(textToCopy).then(() => {
                          flashQuickToast(language === 'en-US' ? 'Copied to clipboard' : '已复制到剪贴板');
                        });
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                        仅复制纯文本
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">Ctrl+C</span>
                    </button>
                    {qrCodeEnabled && item.contentType !== 'files' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setQrOpen(true);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                      >
                        <span className="flex items-center gap-2">
                          <QrCode className="h-3.5 w-3.5 text-slate-400" />
                          生成二维码
                        </span>
                      </button>
                    )}
                    {item.contentType === 'files' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          const firstPath =
                            item.textContent.split(/\r?\n/).find((l) => l.trim())?.trim() || item.textContent;
                          void revealInExplorer(firstPath);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                      >
                        <span className="flex items-center gap-2">
                          <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                          在资源管理器中显示
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleCopyImage();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                        复制图片
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">Ctrl+C</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleSaveImage();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="h-3.5 w-3.5 text-slate-400" />
                        保存到桌面
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">Ctrl+S</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void revealInExplorer(item.textContent);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                        在资源管理器中显示
                      </span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}

          <div className="mx-0.5 h-3.5 w-px bg-slate-900/10 dark:bg-white/12" />

          <button
            type="button"
            title="立即粘贴 (Enter)"
            onClick={() =>
              void (async () => {
                const latest = isEditableText ? await flushSave(item, draftTextRef.current) : item;
                await pasteItem(latest, false, true);
              })()
            }
            className="flex items-center gap-1 rounded-lg bg-blue-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            {noviceMode && translate(language, 'ql.paste')}
          </button>

          <button
            type="button"
            title="关闭预览 (Esc / Space)"
            onClick={() => void closeQuickLook()}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Preview / Integrated Image Editor Area */}
      {isImage && imageEditMode && imageEditorEnabled ? (
        <React.Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              {language === 'en-US' ? 'Loading editor...' : '正在加载编辑器...'}
            </div>
          }
        >
          <LazyImageEditorPane
            item={item}
            onItemUpdated={(updated) => setItem(updated)}
            onExitEdit={() => {
              setImageEditMode(false);
              void resizeQuickLookForMode('preview');
            }}
            onOverwriteDone={() => {
              setImageEditMode(false);
              void closeQuickLook();
            }}
            onCopiedDone={() => {
              setImageEditMode(false);
              void resizeQuickLookForMode('preview');
            }}
          />
        </React.Suspense>
      ) : (
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          const selectedText = window.getSelection()?.toString() ?? '';
          setContextMenu({ x: e.clientX, y: e.clientY, selectedText });
        }}
        className="relative flex min-h-0 flex-1 overflow-hidden"
      >
        {/* In-Page Find Bar (Ctrl+F) */}
        {findOpen && isEditableText && (
          <div className="absolute top-2.5 right-3 z-30 flex max-w-[calc(100%-24px)] items-center gap-1.5 rounded-xl border border-slate-900/12 bg-white/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-zinc-900/95">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setFindMatchIdx(0);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter' && findMatchCount > 0) {
                  e.preventDefault();
                  setFindMatchIdx((prev) =>
                    e.shiftKey
                      ? (prev - 1 + findMatchCount) % findMatchCount
                      : (prev + 1) % findMatchCount
                  );
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setFindOpen(false);
                  setFindQuery('');
                }
              }}
              placeholder="页内查找..."
              className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none sm:w-40 dark:text-slate-100"
            />
            {findQuery.trim() && (
              <span className="font-mono text-[10.5px] text-slate-400">
                {findMatchCount > 0
                  ? `${((findMatchIdx % findMatchCount) + findMatchCount) % findMatchCount + 1}/${findMatchCount}`
                  : '0/0'}
              </span>
            )}
            <button
              type="button"
              disabled={findMatchCount === 0}
              onClick={() =>
                setFindMatchIdx((prev) => (prev - 1 + findMatchCount) % Math.max(1, findMatchCount))
              }
              className="rounded p-0.5 text-slate-500 hover:bg-slate-900/8 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={findMatchCount === 0}
              onClick={() => setFindMatchIdx((prev) => (prev + 1) % Math.max(1, findMatchCount))}
              className="rounded p-0.5 text-slate-500 hover:bg-slate-900/8 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFindOpen(false);
                setFindQuery('');
              }}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div
          className={
            isImage
              ? 'flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4'
              : 'flex-1 overflow-auto px-6 py-5'
          }
        >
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
          <ColorPreviewCard
            color={item.textContent}
            onCopied={(msg) => flashQuickToast(msg)}
          />
        ) : item.contentType === 'files' ? (
          <FilesPreviewCard
            rawText={item.textContent}
            onCopied={(msg) => flashQuickToast(msg)}
          />
        ) : isImage ? (
          <ImageStage
            item={item}
            maxDim={2048}
            thumbDim={480}
            deferFullMs={0}
            zoomable={true}
            checkerboard={true}
            imgClassName="rounded-md shadow-md"
            onItemUpdated={(updated) => setItem(updated)}
            onLayoutLoaded={(layout) => setOcrLayout(layout)}
            onCopiedText={(txt) =>
              flashQuickToast(
                language === 'en-US' ? `Copied ${txt.length} chars` : `已复制 ${txt.length} 字`
              )
            }
          />
        ) : mdMode && markdownPreviewEnabled && wysiwygMarkdownEnabled ? (
          <LazyMarkdownEditor
            key={item.id}
            value={draftText}
            sourceMode={mdSourceMode}
            placeholder={
              language === 'en-US'
                ? 'Type Markdown here — live WYSIWYG formatting...'
                : '输入内容，支持 Markdown 实时所见即所得排版...'
            }
            onChange={handleDraftChange}
            onBlurFlush={() => {
              if (item && draftText !== item.textContent) {
                void flushSave(item, draftText);
              }
            }}
          />
        ) : isEditableText && textEditMode ? (
          <textarea
            autoFocus
            value={draftText}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => {
              if (item && draftText !== item.textContent) {
                void flushSave(item, draftText);
              }
            }}
            spellCheck={false}
            placeholder="可直接在此实时编辑文本，修改将自动保存（按 Esc 退出编辑）..."
            className={`shelf-scroll-y h-full min-h-[260px] w-full resize-none rounded-xl border border-blue-500/45 bg-white/85 p-4 text-slate-800 outline-none dark:bg-black/50 dark:text-slate-100 ${
              item.contentType === 'text'
                ? 'font-md-editor text-[13.5px]'
                : 'font-code-modern text-[12.5px]'
            }`}
          />
        ) : item.contentType === 'code' ? (
          <CodePreview
            code={draftText}
            findQuery={findQuery}
            activeMatchIndex={
              findMatchCount > 0
                ? ((findMatchIdx % findMatchCount) + findMatchCount) % findMatchCount
                : 0
            }
            onDoubleClickEdit={enterTextEditMode}
            onCopied={(msg) => flashQuickToast(msg)}
          />
        ) : item.contentType === 'link' ? (
          <LinkPreviewCard
            urlText={draftText}
            onOpenQr={() => setQrOpen(true)}
            onDoubleClickEdit={enterTextEditMode}
            onCopied={(msg) => flashQuickToast(msg)}
          />
        ) : item.contentType === 'text' &&
          markdownPreviewEnabled &&
          !qlSourceView &&
          !(findOpen && findQuery.trim()) ? (
          <div
            data-user-content="1"
            onDoubleClick={() => {
              if (wysiwygMarkdownEnabled) {
                setTextEditMode(false);
                setMdMode(true);
                setMdSourceMode(false);
              } else {
                enterTextEditMode();
              }
            }}
            className="min-h-full cursor-text text-slate-800 dark:text-slate-100"
          >
            <React.Suspense
              fallback={
                <ReadOnlyTextPreview
                  text={draftText}
                  findQuery={findQuery}
                  activeMatchIndex={0}
                  onDoubleClickEdit={enterTextEditMode}
                />
              }
            >
              <LazyMarkdownView content={draftText} />
            </React.Suspense>
          </div>
        ) : (
          <ReadOnlyTextPreview
            text={draftText}
            findQuery={findQuery}
            activeMatchIndex={
              findMatchCount > 0
                ? ((findMatchIdx % findMatchCount) + findMatchCount) % findMatchCount
                : 0
            }
            onDoubleClickEdit={enterTextEditMode}
          />
        )}
        </div>

        {/* On-Demand Side Text Extraction Drawer (Resizable, Layout-Preserved vs Smart-Merged) */}
        {isImage && extractOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              title="左右拖动调整文字提取面板宽度（双击恢复默认）"
              onMouseDown={handleExtractResizeStart}
              onDoubleClick={() => setExtractWidth(288)}
              className={[
                'group relative w-2 shrink-0 cursor-col-resize select-none transition-colors',
                isResizingExtract
                  ? 'bg-violet-500/25'
                  : 'bg-transparent hover:bg-violet-500/15',
              ].join(' ')}
            >
              <span
                className={[
                  'pointer-events-none absolute top-1/2 left-1/2 h-10 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors',
                  isResizingExtract
                    ? 'bg-violet-500'
                    : 'bg-slate-400/35 group-hover:bg-violet-500/80 dark:bg-white/20',
                ].join(' ')}
              />
            </div>
            <aside
              style={{ width: `${extractWidth}px` }}
              className="flex shrink-0 flex-col border-l border-slate-900/8 bg-slate-900/[0.025] p-3 dark:border-white/10 dark:bg-white/[0.025]"
            >
            <div className="mb-2 flex items-center justify-between gap-1">
              <span className="flex items-center gap-1 text-xs font-semibold text-violet-600 dark:text-violet-400">
                <ScanText className="h-3.5 w-3.5" />
                文字提取
              </span>
              <button
                type="button"
                onClick={() => {
                  setExtractOpen(false);
                  void resizeQuickLookForMode('preview');
                }}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Layout Mode Switcher: 1. 还原图片排版  2. 智能合并断行 */}
            <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-900/[0.06] p-0.5 text-[11px] dark:bg-white/[0.07]">
              <button
                type="button"
                onClick={() => {
                  setExtractMode('layout');
                  setExtractedText(computeExtracted(item, 'layout'));
                }}
                className={[
                  'rounded-lg py-1 font-medium transition-colors',
                  extractMode === 'layout'
                    ? 'bg-white text-slate-800 shadow-xs dark:bg-zinc-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400',
                ].join(' ')}
              >
                还原图片排版
              </button>
              <button
                type="button"
                onClick={() => {
                  setExtractMode('merged');
                  setExtractedText(computeExtracted(item, 'merged'));
                }}
                className={[
                  'rounded-lg py-1 font-medium transition-colors',
                  extractMode === 'merged'
                    ? 'bg-white text-slate-800 shadow-xs dark:bg-zinc-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400',
                ].join(' ')}
              >
                智能合并断行
              </button>
            </div>

            {ocrLoading ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                正在本地离线提取文字...
              </div>
            ) : ocrError ? (
              <div className="flex flex-1 items-center justify-center text-center text-xs text-red-500">
                {ocrError}
              </div>
            ) : (
              <textarea
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                spellCheck={false}
                placeholder="未提取到文字"
                className="shelf-scroll-y min-h-0 flex-1 resize-none rounded-xl border border-slate-900/8 bg-white/80 p-2.5 font-mono text-xs leading-relaxed text-slate-700 outline-none focus:border-violet-500/50 dark:border-white/10 dark:bg-black/35 dark:text-slate-200"
              />
            )}

            <div className="mt-2.5 flex items-center justify-between gap-1.5">
              <span className="text-[10.5px] text-slate-400">
                {language === 'en-US' ? `${extractedText.length} chars` : `${extractedText.length} 字`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!extractedText.trim()}
                  onClick={async () => {
                    await copyTextOnly(extractedText);
                    setExtractCopied(true);
                    window.setTimeout(() => setExtractCopied(false), 1400);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-900/10 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-900/8 disabled:opacity-40 dark:border-white/12 dark:bg-white/8 dark:text-slate-200"
                >
                  {extractCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  {extractCopied ? '已复制' : '复制'}
                </button>
                <button
                  type="button"
                  disabled={!extractedText.trim()}
                  onClick={() =>
                    void pasteItem(
                      { ...item, contentType: 'text', textContent: extractedText },
                      true,
                      true
                    )
                  }
                  className="flex items-center gap-1 rounded-lg bg-violet-500 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-violet-600 disabled:opacity-40"
                >
                  粘贴
                </button>
              </div>
            </div>
          </aside>
          </>
        )}
      </div>
      )}

      {qrOpen && (
        <React.Suspense fallback={null}>
          <LazyQrCodeModal
            text={isEditableText ? draftText : item.textContent}
            title={language === 'en-US' ? 'Scan QR Code' : '手机扫码获取内容'}
            onClose={() => setQrOpen(false)}
          />
        </React.Suspense>
      )}

      {contextMenu && (
        <QuickLookContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          item={item}
          selectedText={contextMenu.selectedText}
          language={language}
          isEditableText={isEditableText}
          textEditMode={textEditMode}
          mdMode={mdMode}
          mdSourceMode={mdSourceMode}
          qlSourceView={qlSourceView}
          markdownPreviewEnabled={markdownPreviewEnabled && (item.contentType === 'text' || wysiwygMarkdownEnabled)}
          revealSensitive={revealSensitive}
          extractOpen={extractOpen}
          onClose={() => setContextMenu(null)}
          onCopySelection={() => {
            if (contextMenu.selectedText.trim()) {
              void copyTextOnly(contextMenu.selectedText).then(() => {
                flashQuickToast(language === 'en-US' ? 'Copied selection' : '已复制选中内容');
              });
            }
          }}
          onPaste={(plain) => {
            void (async () => {
              const latest = isEditableText ? await flushSave(item, draftTextRef.current) : item;
              await pasteItem(latest, plain, true);
            })();
          }}
          onCopyContent={() => {
            if (isImage) {
              void handleCopyImage();
            } else {
              const textToCopy = isEditableText ? draftText : item.textContent;
              void copyTextOnly(textToCopy).then(() => {
                flashQuickToast(language === 'en-US' ? 'Copied to clipboard' : '已复制到剪贴板');
              });
            }
          }}
          onToggleEdit={() => {
            if (textEditMode) exitTextEditMode();
            else enterTextEditMode();
          }}
          onToggleMarkdown={() => {
            if (item.contentType === 'text') {
              if (mdMode && wysiwygMarkdownEnabled) {
                setMdSourceMode((v) => !v);
              } else {
                if (textEditMode) exitTextEditMode();
                setQlSourceView((v) => !v);
              }
            } else {
              setTextEditMode(false);
              if (!mdMode) {
                setMdMode(true);
                setMdSourceMode(false);
              } else {
                setMdSourceMode((v) => !v);
              }
            }
          }}
          onOpenFind={() => {
            setMdMode(false);
            setTextEditMode(false);
            setFindOpen(true);
            window.setTimeout(() => {
              findInputRef.current?.focus();
              findInputRef.current?.select();
            }, 20);
          }}
          onOpenUrl={() => {
            const url = (isEditableText ? draftText : item.textContent).trim();
            if (url) void openExternalUrl(url);
          }}
          onPinToDesktop={pinCardsEnabled ? () => void openPinImageWindow(item.id, false) : undefined}
          onOpenQr={qrCodeEnabled ? () => setQrOpen(true) : undefined}
          onExtractText={ocrEnabled ? () => void handleTriggerExtractText() : undefined}
          onOpenImageEdit={
            imageEditorEnabled
              ? () => {
                  setExtractOpen(false);
                  setImageEditMode(true);
                  void resizeQuickLookForMode('edit');
                }
              : undefined
          }
          onSaveImage={() => void handleSaveImage()}
          onRevealInExplorer={() => {
            const firstPath =
              item.contentType === 'files'
                ? item.textContent.split(/\r?\n/).find((l) => l.trim())?.trim() || item.textContent
                : item.textContent;
            void revealInExplorer(firstPath);
          }}
          onRenameTitle={() => {
            setTitleDraft(item.alias ?? '');
            setEditingTitle(true);
          }}
          onToggleSensitive={() => setRevealSensitive((v) => !v)}
          onNavigate={(delta) => void navigateQuickLook(delta)}
          onClosePreview={() => void closeQuickLook()}
        />
      )}
    </div>
  );
};
