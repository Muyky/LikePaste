import React, { useEffect, useMemo, useState } from 'react';
import { hljs } from '../lib/highlight';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  GripVertical,
  QrCode,
  Sparkles,
} from 'lucide-react';
import {
  copyTextOnly,
  inspectFilePaths,
  openExternalUrl,
  revealInExplorer,
  startNativeFilesDrag,
} from '../lib/api';
import type { FileEntryInfo } from '../types';

const LANG_SUBSET = [
  'typescript',
  'javascript',
  'python',
  'rust',
  'json',
  'sql',
  'html',
  'css',
  'bash',
  'go',
  'java',
  'cpp',
  'c',
  'csharp',
  'yaml',
  'markdown',
  'diff',
  'ini',
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// ---------- 1. Read-Only Prose Text Preview (with Ctrl+F highlighting) ----------

interface ReadOnlyTextPreviewProps {
  text: string;
  findQuery: string;
  activeMatchIndex: number;
  onDoubleClickEdit: () => void;
}

export const ReadOnlyTextPreview: React.FC<ReadOnlyTextPreviewProps> = ({
  text,
  findQuery,
  activeMatchIndex,
  onDoubleClickEdit,
}) => {
  const parts = useMemo(() => {
    const q = findQuery.trim();
    if (!q) return null;
    const regex = new RegExp(`(${escapeRegExp(q)})`, 'gi');
    return text.split(regex);
  }, [text, findQuery]);

  let matchCounter = -1;

  return (
    <div
      data-user-content="1"
      onDoubleClick={onDoubleClickEdit}
      title="双击进入实时编辑模式"
      className="min-h-full cursor-text rounded-xl bg-slate-900/[0.03] p-5 font-sans text-[14px] leading-[1.78] whitespace-pre-wrap break-words text-slate-800 select-text dark:bg-black/30 dark:text-slate-100"
    >
      {parts
        ? parts.map((part, idx) => {
            if (idx % 2 === 1) {
              matchCounter += 1;
              const isCurrent = matchCounter === activeMatchIndex;
              return (
                <mark
                  key={idx}
                  data-ql-match={matchCounter}
                  className={
                    isCurrent
                      ? 'rounded bg-amber-400 px-0.5 text-slate-950 ring-2 ring-amber-500/80'
                      : 'rounded bg-amber-300/45 px-0.5 text-inherit dark:bg-amber-400/30'
                  }
                >
                  {part}
                </mark>
              );
            }
            return <React.Fragment key={idx}>{part}</React.Fragment>;
          })
        : text}
    </div>
  );
};

// ---------- 2. Syntax-Highlighted Code Preview with Line Numbers ----------

interface CodePreviewProps {
  code: string;
  findQuery: string;
  activeMatchIndex?: number;
  onDoubleClickEdit: () => void;
  onCopied?: (msg: string) => void;
}

export const CodePreview: React.FC<CodePreviewProps> = ({
  code,
  findQuery,
  activeMatchIndex = 0,
  onDoubleClickEdit,
  onCopied,
}) => {
  const [copied, setCopied] = useState(false);

  const highlighted = useMemo(() => {
    // Cap auto-highlight at 120KB to guarantee instant rendering
    if (code.length > 120_000) {
      return { language: 'plaintext', lines: code.split(/\r?\n/), htmlLines: null as string[] | null };
    }
    try {
      const res = hljs.highlightAuto(code, LANG_SUBSET);
      return {
        language: res.language || 'code',
        lines: code.split(/\r?\n/),
        htmlLines: res.value.split(/\r?\n/),
      };
    } catch {
      return { language: 'code', lines: code.split(/\r?\n/), htmlLines: null as string[] | null };
    }
  }, [code]);

  const trimmedQuery = findQuery.trim();
  const lowerQuery = trimmedQuery.toLowerCase();
  const findRegex = useMemo(
    () => (trimmedQuery ? new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi') : null),
    [trimmedQuery]
  );
  let matchCounter = -1;

  return (
    <div
      onDoubleClick={onDoubleClickEdit}
      className="flex min-h-full flex-col overflow-hidden rounded-xl border border-slate-900/8 bg-slate-900/[0.035] dark:border-white/10 dark:bg-black/40"
    >
      <div className="flex items-center justify-between border-b border-slate-900/6 bg-slate-900/[0.03] px-3 py-1.5 text-[11px] dark:border-white/8 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          <FileCode2 className="h-3.5 w-3.5 text-blue-500" />
          <span className="font-mono font-semibold uppercase">{highlighted.language}</span>
          <span>{`· ${highlighted.lines.length} 行`}</span>
        </div>
        <button
          type="button"
          onClick={async (e) => {
            e.stopPropagation();
            await copyTextOnly(code);
            setCopied(true);
            onCopied?.('已复制代码');
            window.setTimeout(() => setCopied(false), 1400);
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/10"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          {copied ? '已复制' : '复制源码'}
        </button>
      </div>

      <div className="shelf-scroll flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-[1.65] select-text">
        <table className="w-full border-collapse">
          <tbody>
            {highlighted.lines.map((rawLine, idx) => {
              const isHit = lowerQuery.length > 0 && rawLine.toLowerCase().includes(lowerQuery);
              const htmlLine = highlighted.htmlLines?.[idx];
              const parts = isHit && findRegex ? rawLine.split(findRegex) : null;
              return (
                <tr
                  key={idx}
                  className={isHit ? 'bg-amber-400/20 dark:bg-amber-400/18' : undefined}
                >
                  <td className="w-10 shrink-0 pr-3 text-right align-top text-[11px] text-slate-400/75 select-none">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre text-slate-800 dark:text-slate-100">
                    {parts ? (
                      parts.map((part, partIdx) => {
                        if (partIdx % 2 === 1) {
                          matchCounter += 1;
                          const isCurrent = matchCounter === activeMatchIndex;
                          return (
                            <mark
                              key={partIdx}
                              data-ql-match={matchCounter}
                              className={
                                isCurrent
                                  ? 'rounded bg-amber-400 px-0.5 text-slate-950 ring-2 ring-amber-500/80'
                                  : 'rounded bg-amber-300/45 px-0.5 text-inherit dark:bg-amber-400/30'
                              }
                            >
                              {part}
                            </mark>
                          );
                        }
                        return <React.Fragment key={partIdx}>{part}</React.Fragment>;
                      })
                    ) : htmlLine !== undefined && !lowerQuery ? (
                      <span
                        className="hljs-code-line"
                        dangerouslySetInnerHTML={{ __html: htmlLine || ' ' }}
                      />
                    ) : (
                      rawLine || ' '
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------- 3. Rich Color Conversion & Contrast Card ----------

function parseRgbColor(raw: string): [number, number, number] | null {
  const s = raw.trim();
  const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (hex3) {
    const h = hex3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  const hex6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (hex6) {
    const h = hex6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export const ColorPreviewCard: React.FC<{ color: string; onCopied?: (msg: string) => void }> = ({
  color,
  onCopied,
}) => {
  const rgb = useMemo(() => parseRgbColor(color), [color]);
  const hex = rgb ? rgbToHex(rgb[0], rgb[1], rgb[2]) : color.trim().toUpperCase();
  const hsl = rgb ? rgbToHsl(rgb[0], rgb[1], rgb[2]) : null;
  const lum = rgb ? relativeLuminance(rgb[0], rgb[1], rgb[2]) : 0.5;
  const contrastWhite = (1.05 / (lum + 0.05)).toFixed(2);
  const contrastBlack = ((lum + 0.05) / 0.05).toFixed(2);

  const formats = [
    { label: 'HEX', value: hex },
    ...(rgb ? [{ label: 'RGB', value: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})` }] : []),
    ...(hsl ? [{ label: 'HSL', value: `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)` }] : []),
    { label: 'CSS 变量', value: `--accent-color: ${hex};` },
  ];

  const shades = useMemo(() => {
    if (!hsl) return [];
    return [92, 82, 70, 58, 48, 38, 28, 18, 10].map((l) => ({
      l,
      hex: hslToHex(hsl[0], hsl[1], l),
    }));
  }, [hsl]);

  const copyVal = async (val: string) => {
    await copyTextOnly(val);
    onCopied?.(`已复制 ${val}`);
  };

  return (
    <div className="space-y-4">
      {/* Main Color Swatch with live white/black contrast preview */}
      <div
        style={{ backgroundColor: color.trim() }}
        className="flex h-40 flex-col justify-between rounded-2xl p-5 shadow-inner ring-1 ring-black/10"
      >
        <div className="flex items-center justify-between">
          <span
            className="rounded-full bg-black/25 px-2.5 py-0.5 font-mono text-xs font-semibold text-white backdrop-blur-sm"
          >
            {hex}
          </span>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-md bg-white/90 px-2 py-0.5 text-slate-900">
              黑字 {contrastBlack}:1 {Number(contrastBlack) >= 4.5 ? 'AA' : ''}
            </span>
            <span className="rounded-md bg-zinc-950/85 px-2 py-0.5 text-white">
              白字 {contrastWhite}:1 {Number(contrastWhite) >= 4.5 ? 'AA' : ''}
            </span>
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-lg font-bold text-white drop-shadow-xs">白字可读性示例 Aa</span>
          <span className="text-lg font-bold text-slate-950">黑字可读性示例 Aa</span>
        </div>
      </div>

      {/* Format Copy Chips */}
      <div className="grid grid-cols-2 gap-2">
        {formats.map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => void copyVal(f.value)}
            className="group flex items-center justify-between gap-2 rounded-xl border border-slate-900/8 bg-slate-900/[0.025] px-3 py-2 text-left transition-colors hover:border-blue-500/40 hover:bg-blue-500/[0.06] dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-slate-400">{f.label}</div>
              <div className="truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                {f.value}
              </div>
            </div>
            <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-blue-500" />
          </button>
        ))}
      </div>

      {/* Lightness Shade Strip */}
      {shades.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            同色系明暗色阶（点击复制 HEX）
          </div>
          <div className="grid grid-cols-9 overflow-hidden rounded-xl ring-1 ring-slate-900/10 dark:ring-white/10">
            {shades.map((s) => (
              <button
                key={s.l}
                type="button"
                title={`点击复制 ${s.hex}`}
                onClick={() => void copyVal(s.hex)}
                style={{ backgroundColor: s.hex }}
                className="group relative h-11 transition-transform hover:z-10 hover:scale-y-110"
              >
                <span className="sr-only">{s.hex}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ---------- 4. Structured Link Preview Card ----------

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'spm',
  'vd_source',
  'share_source',
  'from',
]);

export const LinkPreviewCard: React.FC<{
  urlText: string;
  onOpenQr: () => void;
  onDoubleClickEdit: () => void;
  onCopied?: (msg: string) => void;
}> = ({ urlText, onOpenQr, onDoubleClickEdit, onCopied }) => {
  const parsed = useMemo(() => {
    try {
      const u = new URL(urlText.trim());
      const params: Array<[string, string, boolean]> = [];
      u.searchParams.forEach((v, k) => {
        params.push([k, v, TRACKING_PARAMS.has(k.toLowerCase())]);
      });
      const cleanUrl = new URL(u.toString());
      for (const [k, , isTrack] of params) {
        if (isTrack) cleanUrl.searchParams.delete(k);
      }
      return {
        ok: true as const,
        protocol: u.protocol.replace(':', ''),
        host: u.host,
        pathname: u.pathname || '/',
        hash: u.hash,
        params,
        cleanHref: cleanUrl.toString(),
        hasTracking: params.some((p) => p[2]),
      };
    } catch {
      return { ok: false as const };
    }
  }, [urlText]);

  if (!parsed.ok) {
    return (
      <div
        onDoubleClick={onDoubleClickEdit}
        className="rounded-xl bg-slate-900/[0.03] p-4 font-mono text-xs break-all text-slate-700 select-text dark:bg-black/30 dark:text-slate-200"
      >
        {urlText}
      </div>
    );
  }

  return (
    <div className="space-y-3.5" onDoubleClick={onDoubleClickEdit}>
      <div className="rounded-2xl border border-blue-500/20 bg-blue-500/[0.04] p-4 dark:border-blue-400/20 dark:bg-blue-500/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-500">
            <Globe className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-blue-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-blue-600 dark:text-blue-300">
                {parsed.protocol}
              </span>
              <span className="truncate text-sm font-bold text-slate-800 dark:text-white">
                {parsed.host}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
              {parsed.pathname}
              {parsed.hash}
            </div>
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-white/80 p-2.5 font-mono text-[11.5px] break-all text-slate-700 select-text dark:bg-black/35 dark:text-slate-200">
          {urlText.trim()}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void openExternalUrl(urlText.trim())}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-600"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            在浏览器打开
          </button>
          <button
            type="button"
            onClick={async () => {
              await copyTextOnly(urlText.trim());
              onCopied?.('已复制链接');
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/6 dark:border-white/12 dark:bg-white/8 dark:text-slate-200"
          >
            <Copy className="h-3.5 w-3.5" />
            复制原链接
          </button>
          {parsed.hasTracking && (
            <button
              type="button"
              onClick={async () => {
                await copyTextOnly(parsed.cleanHref);
                onCopied?.('已复制净化后链接');
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/12 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              去追踪参数复制
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQr}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/6 dark:border-white/12 dark:bg-white/8 dark:text-slate-200"
          >
            <QrCode className="h-3.5 w-3.5" />
            二维码
          </button>
        </div>
      </div>

      {parsed.params.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {`查询参数（${parsed.params.length} 项）`}
          </div>
          <div className="divide-y divide-slate-900/6 font-mono text-[11px] dark:divide-white/8">
            {parsed.params.map(([k, v, isTrack], idx) => (
              <div key={`${k}-${idx}`} className="flex items-start justify-between gap-3 py-1.5">
                <span className="shrink-0 font-semibold text-blue-600 dark:text-blue-400">
                  {k}
                  {isTrack && (
                    <span className="ml-1 rounded bg-amber-500/15 px-1 text-[9.5px] font-normal text-amber-600 dark:text-amber-400">
                      追踪
                    </span>
                  )}
                </span>
                <span className="break-all text-right text-slate-600 select-text dark:text-slate-300">
                  {v}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ---------- 5. Structured Files Preview Card ----------

export const FilesPreviewCard: React.FC<{
  rawText: string;
  onCopied?: (msg: string) => void;
}> = ({ rawText, onCopied }) => {
  const paths = useMemo(() => {
    const trimmed = rawText.trim();
    if (trimmed.startsWith('[')) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          return arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        }
      } catch {
        // fallback to line split
      }
    }
    return rawText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [rawText]);
  const [entries, setEntries] = useState<FileEntryInfo[] | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    setExpandedIdx(null);
    inspectFilePaths(paths)
      .then((res) => {
        if (!cancelled) setEntries(res);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [paths]);

  const totalSize = useMemo(
    () => (entries ?? []).reduce((acc, e) => acc + (e.sizeBytes || 0), 0),
    [entries]
  );

  const existingPaths = useMemo(
    () => (entries ? entries.filter((e) => e.exists).map((e) => e.path) : paths),
    [entries, paths]
  );

  const missingCount = useMemo(
    () => (entries ? entries.filter((e) => !e.exists).length : 0),
    [entries]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-900/8 bg-slate-900/[0.025] px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <FolderOpen className="h-4 w-4 text-amber-500" />
          <span>{`共 ${paths.length} 个文件 / 文件夹`}</span>
          {totalSize > 0 && (
            <span className="rounded-md bg-slate-900/6 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
              {formatBytes(totalSize)}
            </span>
          )}
          {missingCount > 0 && (
            <span className="rounded-md bg-red-500/12 px-1.5 py-0.5 text-[10.5px] font-medium text-red-500">
              {`${missingCount} 项缺失`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {existingPaths.length > 0 && (
            <div
              role="button"
              tabIndex={-1}
              title="按住拖出直接粘贴到外部软件"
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
                    void startNativeFilesDrag(existingPaths);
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
              className="inline-flex cursor-grab items-center gap-1 rounded-lg border border-slate-900/10 bg-white/75 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-white active:cursor-grabbing dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
            >
              <GripVertical className="h-3 w-3" />
              拖出文件
            </div>
          )}
          <button
            type="button"
            onClick={async () => {
              await copyTextOnly(paths.join('\n'));
              onCopied?.(`已复制 ${paths.length} 条路径`);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900/6 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-900/12 dark:bg-white/10 dark:text-slate-200"
          >
            <Copy className="h-3 w-3" />
            复制全部路径
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {(entries ??
          paths.map((p) => ({
            path: p,
            name: p.split(/[/\\]/).pop() || p,
            ext: '',
            exists: true,
            isDir: false,
            sizeBytes: 0,
            modifiedMs: null,
            textPreview: null,
          }))).map((entry, idx) => {
          const canExpand = Boolean(entry.textPreview);
          const isExpanded = expandedIdx === idx;
          return (
            <div
              key={`${entry.path}-${idx}`}
              className="overflow-hidden rounded-xl border border-slate-900/8 bg-white/75 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900/6 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {entry.isDir ? (
                      <Folder className="h-4 w-4 text-amber-500" />
                    ) : (
                      <FileText className="h-4 w-4 text-blue-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {entry.name}
                      </span>
                      {entry.ext && !entry.isDir && (
                        <span className="rounded bg-blue-500/12 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-blue-600 dark:text-blue-400">
                          {entry.ext}
                        </span>
                      )}
                      {!entry.exists && (
                        <span className="rounded bg-red-500/12 px-1.5 py-0.5 text-[9.5px] font-medium text-red-500">
                          已移动或删除
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10.5px] text-slate-400">
                      {entry.path}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {!entry.isDir && entry.sizeBytes > 0 && (
                    <span className="font-mono text-[10.5px] text-slate-400">
                      {formatBytes(entry.sizeBytes)}
                    </span>
                  )}
                  {canExpand && (
                    <button
                      type="button"
                      onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                      className="inline-flex items-center gap-0.5 rounded-lg bg-blue-500/10 px-2 py-1 text-[10.5px] font-medium text-blue-600 hover:bg-blue-500/20 dark:text-blue-400"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      预览
                    </button>
                  )}
                  {entry.exists && (
                    <button
                      type="button"
                      title="在资源管理器中定位"
                      onClick={() => void revealInExplorer(entry.path)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/8 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="复制路径"
                    onClick={async () => {
                      await copyTextOnly(entry.path);
                      onCopied?.('已复制文件路径');
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/8 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {isExpanded && entry.textPreview && (
                <pre className="max-h-60 overflow-auto border-t border-slate-900/6 bg-slate-900/[0.03] p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-slate-700 select-text dark:border-white/8 dark:bg-black/35 dark:text-slate-200">
                  {entry.textPreview}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
