import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  NotebookPen,
  Pin,
  PinOff,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import {
  closeScratchpadWindow,
  confirmWindowDestroy,
  getScratchpadState,
  getSettings,
  notifyWindowReady,
  saveScratchpadContent,
  setScratchpadAutoCollect,
  setWindowAlwaysOnTop,
  subscribeScratchpadUpdated,
  subscribeSettingsUpdated,
} from '../lib/api';
const LazyMarkdownView = React.lazy(() =>
  import('./MarkdownView').then((m) => ({ default: m.MarkdownView }))
);
import type { ThemeMode } from '../types';

export const ScratchpadWindow: React.FC = () => {
  const [content, setContent] = useState('');
  const [autoCollect, setAutoCollect] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;
  const dirtyRef = useRef(false);
  const inFlightSaveRef = useRef(false);

  const flushPendingSave = async (): Promise<boolean> => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!dirtyRef.current) return true;
    const snapshot = contentRef.current;
    inFlightSaveRef.current = true;
    try {
      await saveScratchpadContent(snapshot);
      if (contentRef.current === snapshot) {
        dirtyRef.current = false;
      }
      setSaveError(null);
      return true;
    } catch {
      dirtyRef.current = true;
      setSaveError('保存失败，请重试后再关闭');
      return false;
    } finally {
      inFlightSaveRef.current = false;
    }
  };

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
    void getScratchpadState().then((st) => {
      setContent(st.content);
      setAutoCollect(st.autoCollect);
    });

    let unPad: (() => void) | undefined;
    let unSettings: (() => void) | undefined;
    let unFlush: (() => void) | undefined;

    void subscribeScratchpadUpdated((st) => {
      setAutoCollect(st.autoCollect);
      if (!dirtyRef.current && !inFlightSaveRef.current) {
        setContent(st.content);
      }
    }).then((fn) => {
      unPad = fn;
    });

    void subscribeSettingsUpdated((s) => setTheme(s.theme)).then((fn) => {
      unSettings = fn;
    });

    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen('flush-and-destroy', () => {
          void flushPendingSave().then((ok) => {
            if (ok) void confirmWindowDestroy('scratchpad');
          });
        })
      )
      .then((fn) => {
        unFlush = fn;
      })
      .catch(() => {});

    void notifyWindowReady('scratchpad');

    const onFocus = () => {
      void getScratchpadState().then((st) => {
        setAutoCollect(st.autoCollect);
        if (!dirtyRef.current && !inFlightSaveRef.current) {
          setContent(st.content);
        }
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void flushPendingSave().then((ok) => {
          if (ok) void closeScratchpadWindow();
        });
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      unPad?.();
      unSettings?.();
      unFlush?.();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleChangeContent = (next: string) => {
    setContent(next);
    dirtyRef.current = true;
    setSaveError(null);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      inFlightSaveRef.current = true;
      void saveScratchpadContent(next)
        .then(() => {
          if (contentRef.current === next) {
            dirtyRef.current = false;
          }
          setSaveError(null);
        })
        .catch(() => {
          dirtyRef.current = true;
          setSaveError('保存失败，请重试后再关闭');
        })
        .finally(() => {
          inFlightSaveRef.current = false;
        });
    }, 300);
  };

  const handleCopyAll = async () => {
    if (!content.trim()) return;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
    }
    setCopiedMsg(true);
    window.setTimeout(() => setCopiedMsg(false), 1600);
  };

  const handleExportMd = () => {
    if (!content.trim()) return;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LikePaste-笔记-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-screen w-screen bg-transparent p-2">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white text-slate-800 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.22),0_2px_8px_-2px_rgba(15,23,42,0.08)] dark:border-white/14 dark:bg-zinc-900 dark:text-slate-100 dark:shadow-[0_16px_36px_-8px_rgba(0,0,0,0.6)]">
      {/* Draggable Titlebar */}
      <header
        data-tauri-drag-region
        className="flex h-12 shrink-0 cursor-move items-center justify-between gap-2 border-b border-slate-900/8 px-3.5 dark:border-white/10"
      >
        <div className="pointer-events-none flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
            <NotebookPen className="h-4 w-4" />
          </div>
          <span className="truncate text-sm font-semibold">临时收集箱笔记本</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title="开启后，每次 Ctrl+C 复制的内容将自动带来源标注追加进本收集箱"
            onClick={() =>
              void setScratchpadAutoCollect(!autoCollect).then((st) => setAutoCollect(st.autoCollect))
            }
            className={[
              'flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-all',
              autoCollect
                ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/40 dark:text-emerald-400'
                : 'bg-slate-900/6 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14',
            ].join(' ')}
          >
            <Radio className={`h-3.5 w-3.5 ${autoCollect ? 'animate-pulse' : ''}`} />
            {autoCollect ? '自动摘录中' : '自动摘录'}
          </button>

          <button
            type="button"
            title={alwaysOnTop ? '取消窗口置顶' : '窗口置顶'}
            onClick={() => {
              const next = !alwaysOnTop;
              setAlwaysOnTop(next);
              void setWindowAlwaysOnTop('scratchpad', next);
            }}
            className={[
              'rounded-lg p-1.5 transition-colors',
              alwaysOnTop
                ? 'bg-blue-500/12 text-blue-600 hover:bg-blue-500/20 dark:text-blue-400'
                : 'text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white',
            ].join(' ')}
          >
            {alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title="隐藏收集箱 (Esc)"
            onClick={() =>
              void flushPendingSave().then((ok) => {
                if (ok) void closeScratchpadWindow();
              })
            }
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-900/6 bg-slate-900/[0.02] px-3.5 py-1.5 text-[11px] dark:border-white/8 dark:bg-white/[0.02]">
        <div className="flex items-center gap-1 rounded-lg bg-slate-900/6 p-0.5 dark:bg-white/8">
          <button
            type="button"
            onClick={() => setPreviewMode(false)}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
              !previewMode
                ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                : 'text-slate-500 dark:text-slate-400',
            ].join(' ')}
          >
            <Code2 className="h-3 w-3" />
            编辑 Markdown
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
              previewMode
                ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                : 'text-slate-500 dark:text-slate-400',
            ].join(' ')}
          >
            <Eye className="h-3 w-3" />
            渲染预览
          </button>
        </div>

        <div className="flex items-center gap-1 text-slate-400">
          <span className="font-mono text-[10.5px]">{`${content.length} 字符`}</span>
          {content.trim() && (
            <button
              type="button"
              title="清空收集箱"
              onClick={() => {
                setContent('');
                void saveScratchpadContent('');
              }}
              className="ml-1 flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-red-500 hover:bg-red-500/12"
            >
              <Trash2 className="h-3 w-3" />
              清空
            </button>
          )}
        </div>
      </div>

      {/* Editor / Preview Area */}
      <main className="flex-1 overflow-hidden p-3">
        {previewMode ? (
          <div className="h-full overflow-y-auto rounded-xl bg-slate-900/[0.03] p-3.5 dark:bg-black/25">
            {content.trim() ? (
              <React.Suspense
                fallback={
                  <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {content}
                  </pre>
                }
              >
                <LazyMarkdownView content={content} />
              </React.Suspense>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                收集箱为空，开启「自动摘录」或输入 Markdown 笔记
              </div>
            )}
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => handleChangeContent(e.target.value)}
            placeholder={
              '在这里随手记录，或开启右上角「自动摘录」——\n查资料/读论文时每次 Ctrl+C 都会自动带来源时间戳追加到这里，最后一键导出为 Markdown 笔记！'
            }
            className="font-md-editor h-full w-full resize-none rounded-xl border border-slate-900/8 bg-white/75 p-3 text-[13px] text-slate-800 outline-none focus:border-blue-500/60 dark:border-white/10 dark:bg-black/25 dark:text-slate-100"
          />
        )}
      </main>

      {/* Footer Actions */}
      <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-slate-900/8 px-3.5 dark:border-white/10">
        <span className={`text-[10.5px] ${saveError ? 'font-medium text-red-500' : 'text-slate-400'}`}>
          {saveError || '自动保存 · 重启不丢失'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!content.trim()}
            onClick={() => void handleCopyAll()}
            className="flex items-center gap-1 rounded-xl border border-slate-900/12 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/6 disabled:opacity-40 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {copiedMsg ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                已复制
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                复制全部
              </>
            )}
          </button>
          <button
            type="button"
            disabled={!content.trim()}
            onClick={handleExportMd}
            className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-600 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            导出 .md
          </button>
        </div>
      </footer>
      </div>
    </div>
  );
};
