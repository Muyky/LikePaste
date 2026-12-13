import React, { useEffect, useState } from 'react';
import { Eye, FilePlus2, X } from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  createManualItem,
  getSettings,
  listPinboards,
  openPinCard,
  subscribeSettingsUpdated,
} from '../lib/api';
import { translate } from '../lib/i18n';
import type { AppLanguage, Pinboard, ThemeMode } from '../types';
import { MarkdownView } from './MarkdownView';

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
  const [previewMd, setPreviewMd] = useState(false);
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
    });
    void listPinboards().then(setPinboards).catch(() => {});

    let unsubSettings: (() => void) | null = null;
    void subscribeSettingsUpdated((s) => {
      applyTheme(s.theme);
      setLanguage(s.language || 'zh-CN');
    }).then((fn) => {
      unsubSettings = fn;
    });

    let unsubInit: (() => void) | null = null;
    void listen<{ pinboardId?: number | null }>('newcard-init', (e) => {
      setTitle('');
      setTextContent('');
      setErrMsg(null);
      setBusy(false);
      setPreviewMd(false);
      setPinMode('none');
      setPinboardId(e.payload?.pinboardId ?? null);
      void listPinboards().then(setPinboards).catch(() => {});
    }).then((fn) => {
      unsubInit = fn;
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void getCurrentWindow().hide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsubSettings?.();
      unsubInit?.();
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
      await getCurrentWindow().hide();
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
          {contentType === 'text' && (
            <button
              type="button"
              onClick={() => setPreviewMd((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                previewMd
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-900/6 dark:text-slate-400 dark:hover:bg-white/10'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {isEn ? (previewMd ? 'Edit' : 'Preview') : previewMd ? '编辑' : '预览'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void getCurrentWindow().hide()}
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
                if (opt.id !== 'text') setPreviewMd(false);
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

        {contentType === 'text' && !previewMd && (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
            {[
              { label: isEn ? '+ Checklist' : '+ 待办清单', snippet: '- [ ] Task 1\n- [ ] Task 2\n' },
              { label: isEn ? '+ Heading' : '+ 标题', snippet: '## Title\n' },
              { label: isEn ? '+ Code Block' : '+ 代码块', snippet: '```ts\n// code\n```\n' },
              { label: isEn ? '+ Math' : '+ 公式', snippet: '$$E = mc^2$$\n' },
            ].map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() =>
                  setTextContent(
                    (prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${tpl.snippet}`
                  )
                }
                className="rounded-lg bg-slate-900/[0.05] px-2 py-0.5 font-medium text-slate-600 hover:bg-blue-500/12 hover:text-blue-600 dark:bg-white/[0.07] dark:text-slate-300 dark:hover:text-blue-400"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        )}

        {previewMd && contentType === 'text' ? (
          <div className="shelf-scroll-y min-h-0 flex-1 overflow-auto rounded-xl border border-slate-900/10 bg-slate-900/[0.02] p-3 dark:border-white/10 dark:bg-black/30">
            <MarkdownView content={textContent} />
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
            onClick={() => void getCurrentWindow().hide()}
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
