import React, { useEffect, useState } from 'react';
import { Code2, FilePlus2, X } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import {
  confirmWindowDestroy,
  createManualItem,
  getSettings,
  listPinboards,
  notifyWindowReady,
  openPinCard,
  subscribeSettingsUpdated,
} from '../lib/api';
import { translate } from '../lib/i18n';
import type { AppLanguage, Pinboard, ThemeMode } from '../types';
const LazyWysiwygMarkdownEditor = React.lazy(() =>
  import('./WysiwygMarkdownEditor').then((m) => ({ default: m.WysiwygMarkdownEditor }))
);

export const NewCardWindow: React.FC = () => {
  const [language, setLanguage] = useState<AppLanguage>('zh-CN');
  const [contentType, setContentType] = useState<'text' | 'code' | 'link' | 'color'>('text');
  const [title, setTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [pinboards, setPinboards] = useState<Pinboard[]>([]);
  const [pinboardId, setPinboardId] = useState<number | null>(() => {
    const p = new URLSearchParams(window.location.search).get('pinboardId');
    return p ? Number(p) || null : null;
  });
  const [pinMode, setPinMode] = useState<'none' | 'card' | 'capsule'>('none');
  const [markdownEnabled, setMarkdownEnabled] = useState(true);
  const [sourceMode, setSourceMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const isEn = language.startsWith('en');
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  useEffect(() => {
    const applyTheme = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle(
        'dark',
        mode === 'dark' || (mode === 'system' && prefersDark)
      );
    };
    void getSettings().then((s) => {
      applyTheme(s.theme);
      setLanguage(s.language || 'zh-CN');
      setMarkdownEnabled(s.markdownPreviewEnabled !== false);
    });
    void listPinboards().then(setPinboards).catch(() => {});

    let unsubSettings: (() => void) | null = null;
    void subscribeSettingsUpdated((s) => {
      applyTheme(s.theme);
      setLanguage(s.language || 'zh-CN');
      setMarkdownEnabled(s.markdownPreviewEnabled !== false);
    }).then((fn) => {
      unsubSettings = fn;
    });

    let unsubInit: (() => void) | null = null;
    void listen<{ pinboardId?: number | null }>('newcard-init', (e) => {
      setTitle('');
      setTextContent('');
      setErrMsg(null);
      setBusy(false);
      setSourceMode(false);
      setPinMode('none');
      setPinboardId(e.payload?.pinboardId ?? null);
      void listPinboards().then(setPinboards).catch(() => {});
    }).then((fn) => {
      unsubInit = fn;
    });

    let unsubFlush: (() => void) | null = null;
    void listen('flush-and-destroy', () => {
      void confirmWindowDestroy('newcard');
    }).then((fn) => {
      unsubFlush = fn;
    });

    void notifyWindowReady('newcard');

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void confirmWindowDestroy('newcard');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsubSettings?.();
      unsubInit?.();
      unsubFlush?.();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textContent.trim() || busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const created = await createManualItem(
        contentType,
        title.trim() || null,
        textContent,
        pinboardId
      );
      if (pinMode === 'card') {
        await openPinCard(created.id, false);
      } else if (pinMode === 'capsule') {
        await openPinCard(created.id, true);
      }
      setBusy(false);
      await confirmWindowDestroy('newcard');
    } catch (err) {
      setErrMsg(String(err));
      setBusy(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-transparent p-2">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white text-slate-800 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.22),0_2px_8px_-2px_rgba(15,23,42,0.08)] dark:border-white/14 dark:bg-zinc-900 dark:text-slate-100 dark:shadow-[0_16px_36px_-8px_rgba(0,0,0,0.6)]">
      {/* Draggable Header */}
      <header
        data-tauri-drag-region
        className="flex h-11 shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-4 dark:border-white/10"
      >
        <div className="pointer-events-none flex items-center gap-2 text-xs font-bold">
          <FilePlus2 className="h-4 w-4 text-blue-500" />
          <span>{t('newCard.title')}</span>
        </div>
        <div className="flex items-center gap-1">
          {contentType === 'text' && markdownEnabled && (
            <button
              type="button"
              onClick={() => setSourceMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                sourceMode
                  ? 'bg-blue-500 text-white'
                  : 'text-slate-500 hover:bg-slate-900/6 dark:text-slate-400 dark:hover:bg-white/10'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              {isEn ? (sourceMode ? 'WYSIWYG' : 'Source') : sourceMode ? '所见即所得' : '源码'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void confirmWindowDestroy('newcard')}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        {/* Content Type Selector */}
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-900/[0.05] p-1 text-[11px] dark:bg-white/[0.06]">
          {(
            [
              { id: 'text', label: isEn ? 'Markdown / Note' : 'Markdown / 笔记' },
              { id: 'code', label: isEn ? 'Code' : '代码' },
              { id: 'link', label: isEn ? 'Link' : '链接' },
              { id: 'color', label: isEn ? 'Color' : '颜色' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setContentType(opt.id);
                if (opt.id !== 'text') setSourceMode(false);
              }}
              className={[
                'rounded-lg py-1 font-medium transition-colors',
                contentType === opt.id
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-zinc-800 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400',
              ].join(' ')}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('newCard.cardTitlePlaceholder')}
          className="w-full rounded-xl border border-slate-900/12 bg-slate-900/[0.03] px-3 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-white/[0.05]"
        />

        {contentType === 'text' && markdownEnabled ? (
          <div className="shelf-scroll-y min-h-0 flex-1 overflow-auto rounded-xl border border-slate-900/12 bg-slate-900/[0.03] p-3 dark:border-white/12 dark:bg-white/[0.04]">
            <React.Suspense
              fallback={
                <div className="whitespace-pre-wrap break-words font-md-editor text-[13.5px] text-slate-700 dark:text-slate-200">
                  {textContent}
                </div>
              }
            >
              <LazyWysiwygMarkdownEditor
                value={textContent}
                sourceMode={sourceMode}
                compact
                placeholder={t('newCard.contentPlaceholder')}
                onChange={setTextContent}
              />
            </React.Suspense>
          </div>
        ) : (
          <textarea
            required
            value={textContent}
            onChange={(e) => setTextContent(e.target.value)}
            placeholder={
              contentType === 'color'
                ? '#3B82F6'
                : contentType === 'link'
                  ? 'https://example.com'
                  : t('newCard.contentPlaceholder')
            }
            className={`shelf-scroll-y min-h-0 flex-1 resize-none rounded-xl border border-slate-900/12 bg-slate-900/[0.03] p-3 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-white/[0.05] ${
              contentType === 'text'
                ? 'font-md-editor text-[13.5px]'
                : 'font-code-modern text-[12.5px]'
            }`}
          />
        )}

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span>{t('newCard.pinboard')}:</span>
            <select
              value={pinboardId ?? ''}
              onChange={(e) => setPinboardId(e.target.value ? Number(e.target.value) : null)}
              className="rounded-lg border border-slate-900/12 bg-white px-2 py-1 text-[11px] outline-none dark:border-white/12 dark:bg-zinc-800"
            >
              <option value="">{t('newCard.pinboardNone')}</option>
              {pinboards.map((pb) => (
                <option key={pb.id} value={pb.id}>
                  {pb.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-1 rounded-lg bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.06]">
            {(
              [
                { id: 'none', label: isEn ? 'Save Only' : '仅保存' },
                { id: 'card', label: isEn ? '+ Pin Card' : '+ 钉桌面' },
                { id: 'capsule', label: isEn ? '+ Capsule' : '+ 转胶囊' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPinMode(m.id)}
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  pinMode === m.id
                    ? 'bg-white text-blue-600 shadow-2xs dark:bg-zinc-800 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {errMsg && <div className="text-[11px] text-red-500">{errMsg}</div>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => void confirmWindowDestroy('newcard')}
            className="rounded-xl px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            {t('newCard.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !textContent.trim()}
            className="rounded-xl bg-blue-500 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-600 disabled:opacity-45"
          >
            {t('newCard.create')}
          </button>
        </div>
      </form>
      </div>
    </div>
  );
};
