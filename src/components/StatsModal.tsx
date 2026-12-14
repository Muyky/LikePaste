import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Lock, Pin, RefreshCw, Star, X } from 'lucide-react';
import { getClipboardStats, getSettings, subscribeSettingsUpdated } from '../lib/api';
import { TYPE_META } from '../lib/itemUtils';
import type { ClipboardStats, ContentType } from '../types';

const EN_TYPE_LABELS: Record<ContentType, string> = {
  text: 'Text',
  code: 'Code',
  image: 'Image',
  link: 'Link',
  color: 'Color',
  files: 'Files',
};

export const StatsContent: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const [stats, setStats] = useState<ClipboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [isEn, setIsEn] = useState(false);

  useEffect(() => {
    void getSettings()
      .then((s) => setIsEn(s.language === 'en-US'))
      .catch(() => {});
    let unsub: (() => void) | undefined;
    void subscribeSettingsUpdated((s) => {
      setIsEn(s.language === 'en-US');
    }).then((fn) => {
      unsub = fn;
    });
    return () => unsub?.();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getClipboardStats();
      setStats(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
  }, [active, load]);

  const maxDaily = stats
    ? Math.max(1, ...stats.dailyLast7Days.map((d) => d.count))
    : 1;
  const maxApp = stats && stats.topApps.length > 0 ? Math.max(1, stats.topApps[0].count) : 1;

  if (!stats) {
    return (
      <div className="py-10 text-center text-xs text-slate-400">
        {isEn ? 'Loading statistics...' : '正在统计...'}
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Top Metric Cards */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: isEn ? 'Today' : '今日复制', value: stats.todayItems, color: 'text-blue-500' },
          { label: isEn ? 'Last 7 Days' : '近 7 天', value: stats.weekItems, color: 'text-indigo-500' },
          { label: isEn ? 'Total Items' : '历史总计', value: stats.totalItems, color: 'text-emerald-500' },
          {
            label: isEn ? 'Total Chars' : '累计字符',
            value:
              stats.totalChars >= 10000
                ? isEn
                  ? stats.totalChars >= 1_000_000
                    ? `${(stats.totalChars / 1_000_000).toFixed(1)}M`
                    : `${(stats.totalChars / 1000).toFixed(1)}k`
                  : `${(stats.totalChars / 10000).toFixed(1)}万`
                : stats.totalChars,
            color: 'text-violet-500',
          },
        ].map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-2.5 text-center dark:border-white/8 dark:bg-white/[0.03]"
          >
            <div className={`font-mono text-lg font-bold ${m.color}`}>{m.value}</div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">{m.label}</div>
          </div>
        ))}
      </div>

      {/* Quick Badges + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/12 px-2.5 py-1 font-medium text-amber-600 dark:text-amber-400">
            <Star className="h-3 w-3 fill-current" />
            {isEn ? `${stats.favoriteItems} Starred` : `星标置顶 ${stats.favoriteItems} 条`}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-blue-500/12 px-2.5 py-1 font-medium text-blue-600 dark:text-blue-400">
            <Pin className="h-3 w-3" />
            {isEn ? `${stats.pinnedItems} Pinned` : `看板收藏 ${stats.pinnedItems} 条`}
          </span>
          {stats.sensitiveItems > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1 font-medium text-rose-600 dark:text-rose-400">
              <Lock className="h-3 w-3" />
              {isEn ? `${stats.sensitiveItems} Sensitive` : `敏感保护 ${stats.sensitiveItems} 条`}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-900/10 px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-slate-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-slate-200"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          {isEn ? 'Refresh' : '刷新统计'}
        </button>
      </div>

      {/* 7-Day Activity Bar Chart */}
      <div className="rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.03]">
        <div className="mb-2.5 font-semibold text-slate-700 dark:text-slate-200">
          {isEn ? '7-Day Copy Activity' : '近 7 天复制趋势'}
        </div>
        <div className="flex h-24 items-end justify-between gap-2 pt-2">
          {stats.dailyLast7Days.map((d) => {
            const pct = Math.max(8, Math.round((d.count / maxDaily) * 100));
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="font-mono text-[9.5px] text-slate-400">{d.count}</span>
                <div className="flex h-16 w-full items-end justify-center">
                  <div
                    style={{ height: `${pct}%` }}
                    className="w-6 rounded-t-md bg-gradient-to-t from-blue-500 to-sky-400 transition-all duration-300"
                  />
                </div>
                <span className="font-mono text-[9.5px] text-slate-400">{d.date}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two-column breakdown: By Type & Top Source Apps */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.03]">
          <div className="mb-2 font-semibold text-slate-700 dark:text-slate-200">
            {isEn ? 'By Content Type' : '内容类型分布'}
          </div>
          <div className="space-y-1.5">
            {stats.byType.map((t) => {
              const ctype = (t.contentType in TYPE_META ? t.contentType : 'text') as ContentType;
              const meta = TYPE_META[ctype];
              const pct =
                stats.totalItems > 0 ? Math.round((t.count / stats.totalItems) * 100) : 0;
              return (
                <div key={t.contentType} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium">
                      {isEn ? EN_TYPE_LABELS[ctype] : meta.label}
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      {t.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/10">
                    <div
                      style={{ width: `${pct}%`, backgroundColor: meta.color }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.03]">
          <div className="mb-2 font-semibold text-slate-700 dark:text-slate-200">
            {isEn ? 'Top 6 Source Apps' : '高频来源软件 Top 6'}
          </div>
          <div className="space-y-1.5">
            {stats.topApps.map((app) => {
              const pct = Math.round((app.count / maxApp) * 100);
              return (
                <div key={app.sourceApp} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate font-medium">{app.sourceApp}</span>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      {app.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/10">
                    <div
                      style={{ width: `${pct}%`, backgroundColor: app.sourceColor }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface StatsModalProps {
  open: boolean;
  onClose: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2.5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-menu-pop flex max-h-[calc(100vh-20px)] w-full max-w-[min(512px,calc(100vw-20px))] flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/96 text-slate-800 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96 dark:text-slate-100"
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-900/8 px-4 dark:border-white/10">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="h-4 w-4 text-blue-500" />
            <span>剪贴板数据统计</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shelf-scroll-y flex-1 overflow-y-auto p-4">
          <StatsContent active={open} />
        </div>
      </div>
    </div>
  );
};
