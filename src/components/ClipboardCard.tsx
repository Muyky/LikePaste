import React, { useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FolderKanban,
  FolderOpen,
  Globe,
  GripHorizontal,
  Layers,
  Lock,
  Pencil,
  ScanText,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { resolveImageSrc, startNativeFileDrag } from '../lib/api';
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
import type { AppLanguage, CardColorMode, ClipboardItem, Pinboard } from '../types';

interface ClipboardCardProps {
  item: ClipboardItem;
  index: number;
  cardWidth: number;
  colorMode: CardColorMode;
  language?: AppLanguage;
  renderMarkdown?: boolean;
  searchQuery?: string;
  selected: boolean;
  multiSelected?: boolean;
  inStackIndex: number;
  pinboards: Pinboard[];
  isDragging: boolean;
  dropIndicator: 'before' | 'after' | null;
  canReorder: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onPaste: (plainText: boolean) => void;
  onQuickLook: () => void;
  onDelete: () => void;
  onEditTitle?: () => void;
  onToggleFavorite: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onToggleStack: () => void;
  onDragStartCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEndCard: () => void;
  onDragOverCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveCard: () => void;
  onDropOnCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onCtrlPinDragStart?: (item: ClipboardItem) => void;
  onContextMenuCard: (e: React.MouseEvent<HTMLDivElement>) => void;
}

const ClipboardCardInner: React.FC<ClipboardCardProps> = ({
  item,
  index,
  cardWidth,
  colorMode,
  language,
  renderMarkdown = false,
  searchQuery = '',
  selected,
  multiSelected = false,
  inStackIndex,
  pinboards,
  isDragging,
  dropIndicator,
  canReorder,
  onSelect,
  onPaste,
  onQuickLook,
  onDelete,
  onEditTitle,
  onToggleFavorite,
  onTogglePinboard,
  onToggleStack,
  onDragStartCard,
  onDragEndCard,
  onDragOverCard,
  onDragLeaveCard,
  onDropOnCard,
  onCtrlPinDragStart,
  onContextMenuCard,
}) => {
  const [pinMenuOpen, setPinMenuOpen] = useState(false);
  const [iconError, setIconError] = useState(false);
  const [peekSensitive, setPeekSensitive] = useState(false);
  const imgDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const imgDraggedRef = useRef(false);
  const { color: typeColor, Icon } = TYPE_META[item.contentType];
  const headerColor = colorMode === 'type' ? typeColor : item.sourceColor;
  const isColor = item.contentType === 'color';
  const isImage = item.contentType === 'image';
  const colorContrast = isColor ? getContrastText(item.textContent) : undefined;
  const showAppIcon = Boolean(item.sourceIcon && !iconError);
  const remainSec =
    item.expiresAt != null ? Math.max(0, Math.ceil((item.expiresAt - Date.now()) / 1000)) : null;

  return (
    <div
      role="option"
      aria-selected={selected || multiSelected}
      draggable
      onDragStart={(e) => {
        if (e.ctrlKey && onCtrlPinDragStart) {
          e.preventDefault();
          onCtrlPinDragStart(item);
          return;
        }
        onDragStartCard(e);
      }}
      onDragEnd={onDragEndCard}
      onDragOver={onDragOverCard}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          onDragLeaveCard();
        }
      }}
      onDrop={onDropOnCard}
      onClick={onSelect}
      onDoubleClick={() => onPaste(false)}
      onContextMenu={onContextMenuCard}
      onMouseLeave={() => setPinMenuOpen(false)}
      style={{
        width: `${cardWidth}px`,
        backgroundColor: 'var(--card-bg)',
        boxShadow: multiSelected
          ? '0 0 0 2px #2563EB, 0 12px 28px -6px rgba(37, 99, 235, 0.4)'
          : selected
            ? '0 0 0 2px #3B82F6, 0 14px 32px -8px rgba(59, 130, 246, 0.35)'
            : 'var(--card-shadow)',
      }}
      className={[
        'group relative flex h-full shrink-0 select-none cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-2xl border transition-all duration-150',
        isDragging ? 'scale-95 opacity-45 ring-2 ring-blue-400/60' : '',
        selected
          ? 'border-blue-500 -translate-y-0.5'
          : 'border-slate-900/8 dark:border-white/10 hover:-translate-y-0.5 hover:border-slate-900/15 dark:hover:border-white/20',
      ].join(' ')}
    >
      {/* Reorder Drop Insertion Bar */}
      {canReorder && dropIndicator === 'before' && (
        <div className="pointer-events-none absolute inset-y-2 left-0 z-40 w-1 rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]" />
      )}
      {canReorder && dropIndicator === 'after' && (
        <div className="pointer-events-none absolute inset-y-2 right-0 z-40 w-1 rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]" />
      )}

      {/* macOS Paste signature colored header bar */}
      <div
        style={{ backgroundColor: headerColor }}
        className="relative flex h-[44px] shrink-0 items-center justify-between px-3 text-white"
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/20 backdrop-blur-sm">
            {showAppIcon ? (
              <img
                src={resolveImageSrc(item.sourceIcon!)}
                alt={item.sourceApp}
                loading="lazy"
                draggable={false}
                onError={() => setIconError(true)}
                className="h-[18px] w-[18px] object-contain drop-shadow-xs"
              />
            ) : (
              <Icon className="h-3.5 w-3.5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              {item.alias?.trim() && (
                <Tag className="h-2.5 w-2.5 shrink-0 text-amber-200/95" />
              )}
              <span
                data-user-content={item.alias?.trim() ? '1' : undefined}
                className="truncate text-[12px] font-semibold leading-tight"
              >
                {getItemDisplayTitle(item, language)}
              </span>
              {inStackIndex >= 0 && (
                <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-bold">
                  #{inStackIndex + 1}
                </span>
              )}
            </div>
            <div className="truncate text-[10px] text-white/80 leading-tight">
              {item.sourceApp} · {formatRelativeTime(item.updatedAt, language)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {multiSelected && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-blue-600 shadow-xs">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}
          {onEditTitle && (
            <button
              type="button"
              title={item.alias?.trim() ? `修改卡片标题：${item.alias} (F2)` : '设置卡片标题 (F2)'}
              onClick={(e) => {
                e.stopPropagation();
                onEditTitle();
              }}
              className="rounded-md p-0.5 text-white/65 opacity-0 transition-all hover:text-white group-hover:opacity-100"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            title={item.isFavorite ? '取消星标置顶 (F)' : '星标置顶 (F)'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            className={[
              'rounded-md p-0.5 transition-all',
              item.isFavorite
                ? 'text-amber-300 opacity-100'
                : 'text-white/65 opacity-0 hover:text-white group-hover:opacity-100',
            ].join(' ')}
          >
            <Star className={`h-3.5 w-3.5 ${item.isFavorite ? 'fill-current' : ''}`} />
          </button>
          <GripHorizontal className="h-3.5 w-3.5 text-white/50 opacity-0 transition-opacity group-hover:opacity-100" />
          {index < 9 && (
            <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-white/90">
              Alt+{index + 1}
            </span>
          )}
        </div>
      </div>

      {/* Content Body */}
      {item.isSensitive && !peekSensitive ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-amber-500/[0.04] px-4 text-center">
          <div className="flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
            <Lock className="h-3 w-3" />
            <span>敏感内容已脱敏{remainSec !== null ? ` · ${remainSec}s` : ''}</span>
          </div>
          <div className="font-mono text-sm tracking-widest text-slate-400">••••••••••••</div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPeekSensitive(true);
            }}
            className="flex items-center gap-1 rounded-lg bg-slate-900/6 px-2 py-0.5 text-[10.5px] text-slate-500 hover:bg-slate-900/12 dark:bg-white/8 dark:text-slate-300"
          >
            <Eye className="h-3 w-3" />
            临时查看
          </button>
        </div>
      ) : isColor ? (
        <div
          style={{ backgroundColor: item.textContent.trim(), color: colorContrast }}
          className="flex flex-1 flex-col items-center justify-center gap-1.5 px-4 text-center"
        >
          <span className="font-mono text-xl font-bold tracking-wider">
            {item.textContent.trim().toUpperCase()}
          </span>
          <span className="rounded-full bg-black/15 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm">
            双击粘贴 · 拖拽可归类
          </span>
        </div>
      ) : isImage ? (
        <div
          title="拖动卡片可交换位置/归类看板 · Ctrl+拖出生成桌面贴图 · Alt+拖或拖右下角抓手导出文件"
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.altKey) return;
            e.stopPropagation();
            imgDragStartRef.current = { x: e.clientX, y: e.clientY };
            imgDraggedRef.current = false;
          }}
          onPointerMove={(e) => {
            if (!imgDragStartRef.current || imgDraggedRef.current) return;
            if (
              Math.hypot(
                e.clientX - imgDragStartRef.current.x,
                e.clientY - imgDragStartRef.current.y
              ) > 6
            ) {
              imgDraggedRef.current = true;
              imgDragStartRef.current = null;
              void startNativeFileDrag(item.textContent);
            }
          }}
          onPointerUp={() => {
            imgDragStartRef.current = null;
          }}
          onPointerCancel={() => {
            imgDragStartRef.current = null;
          }}
          className="relative flex flex-1 items-center justify-center overflow-hidden bg-slate-900/[0.04] dark:bg-black/35"
        >
          <img
            src={resolveImageSrc(item.textContent, 480)}
            alt={item.previewTitle || '剪贴板图片'}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-full w-full object-cover"
          />
          {/* Dedicated handle for native file drag out to WeChat/Desktop/Word without colliding with card reorder */}
          <div
            draggable={false}
            title="按住拖出图片文件到微信、桌面或 Word（普通拖动卡片用于交换位置）"
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              imgDragStartRef.current = { x: e.clientX, y: e.clientY };
              imgDraggedRef.current = false;
            }}
            className="absolute right-1.5 bottom-1.5 z-20 flex h-6 w-6 cursor-grab items-center justify-center rounded-lg border border-white/25 bg-black/62 text-white/90 opacity-0 shadow-md backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-blue-500 active:cursor-grabbing"
          >
            <ExternalLink className="h-3 w-3" />
          </div>
          {(() => {
            const q = searchQuery.trim();
            if (q && item.ocrText) {
              const lowerOcr = item.ocrText.toLowerCase();
              let idx = lowerOcr.indexOf(q.toLowerCase());
              let matchLen = q.length;
              if (idx === -1) {
                // Space-insensitive fallback match (handles CJK OCR with spaces)
                const qCompact = q.toLowerCase().replace(/\s+/g, '');
                if (qCompact.length > 0) {
                  let compact = '';
                  const mapOrig: number[] = [];
                  for (let ci = 0; ci < lowerOcr.length; ci++) {
                    if (!/\s/.test(lowerOcr[ci])) {
                      compact += lowerOcr[ci];
                      mapOrig.push(ci);
                    }
                  }
                  const cIdx = compact.indexOf(qCompact);
                  if (cIdx !== -1) {
                    idx = mapOrig[cIdx];
                    const endOrig = mapOrig[cIdx + qCompact.length - 1] ?? idx;
                    matchLen = endOrig - idx + 1;
                  }
                }
              }
              if (idx !== -1) {
                const start = Math.max(0, idx - 14);
                const end = Math.min(item.ocrText.length, idx + matchLen + 22);
                const prefix = (start > 0 ? '…' : '') + item.ocrText.slice(start, idx).replace(/\s+/g, ' ');
                const hit = item.ocrText.slice(idx, idx + matchLen);
                const suffix =
                  item.ocrText.slice(idx + matchLen, end).replace(/\s+/g, ' ') +
                  (end < item.ocrText.length ? '…' : '');
                return (
                  <div className="absolute inset-x-1.5 bottom-1.5 z-10 flex items-center gap-1 rounded-lg bg-black/78 px-2 py-1 text-[10px] leading-tight text-white shadow-md backdrop-blur-md">
                    <ScanText className="h-3 w-3 shrink-0 text-violet-300" />
                    <span className="truncate">
                      {prefix}
                      <mark className="rounded-xs bg-amber-400/95 px-0.5 font-semibold text-slate-950">
                        {hit}
                      </mark>
                      {suffix}
                    </span>
                  </div>
                );
              }
            }
            return (
              <>
                {item.ocrText && (
                  <span
                    title={`已识别文字：${item.ocrText.slice(0, 60)}`}
                    className="absolute bottom-2 left-2 flex items-center gap-0.5 rounded-md bg-violet-600/85 px-1.5 py-0.5 text-[9.5px] font-semibold text-white backdrop-blur-md"
                  >
                    <ScanText className="h-2.5 w-2.5" />
                    OCR
                  </span>
                )}
                {item.previewTitle && (
                  <span className="absolute right-2 bottom-2 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-md">
                    {item.previewTitle}
                  </span>
                )}
              </>
            );
          })()}
        </div>
      ) : (
        <div className="relative flex flex-1 flex-col overflow-hidden px-3.5 py-2.5">
          {item.contentType === 'code' && (
            <pre className="flex-1 overflow-hidden whitespace-pre-wrap break-all rounded-xl bg-slate-900/[0.04] p-2 font-mono text-[11.5px] leading-[1.48] text-slate-800 dark:bg-black/30 dark:text-slate-200">
              {item.textContent}
            </pre>
          )}

          {item.contentType === 'link' && (
            <div className="flex flex-1 flex-col justify-between gap-2">
              <div className="flex items-center gap-2 rounded-xl bg-blue-500/8 px-2.5 py-2 dark:bg-blue-400/10">
                <Globe className="h-4 w-4 shrink-0 text-blue-500 dark:text-blue-400" />
                <span className="truncate text-[12px] font-semibold text-blue-600 dark:text-blue-300">
                  {item.previewTitle || '网页链接'}
                </span>
              </div>
              <p className="line-clamp-4 break-all text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
                {item.textContent}
              </p>
            </div>
          )}

          {item.contentType === 'files' && (
            <div className="flex flex-1 flex-col gap-1.5 overflow-hidden">
              {parseFiles(item)
                .slice(0, 4)
                .map((filePath, idx) => {
                  const parts = filePath.split(/[/\\]/);
                  const base = parts[parts.length - 1] || filePath;
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-lg bg-slate-900/[0.04] px-2 py-1.5 text-[11.5px] text-slate-700 dark:bg-white/[0.06] dark:text-slate-200"
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span className="truncate font-medium">{base}</span>
                    </div>
                  );
                })}
            </div>
          )}

          {item.contentType === 'text' && (
            renderMarkdown ? (
              <div
                data-user-content="1"
                className="max-h-full flex-1 overflow-hidden text-slate-700 dark:text-slate-200"
              >
                <React.Suspense
                  fallback={
                    <p className="line-clamp-6 whitespace-pre-wrap break-words text-[12.5px] leading-[1.55] text-slate-700 dark:text-slate-200">
                      {item.textContent}
                    </p>
                  }
                >
                  <LazyMarkdownView content={item.textContent} compact />
                </React.Suspense>
              </div>
            ) : (
              <p
                data-user-content="1"
                className="line-clamp-6 whitespace-pre-wrap break-words text-[12.5px] leading-[1.55] text-slate-700 dark:text-slate-200"
              >
                {item.textContent}
              </p>
            )
          )}
        </div>
      )}

      {/* Footer Meta & Hover Action Bar */}
      <div className="relative flex h-[32px] shrink-0 items-center justify-between border-t border-slate-900/[0.06] px-3 text-[11px] text-slate-400 dark:border-white/[0.07] dark:text-slate-500">
        <div className="flex items-center gap-1.5">
          <span>{isImage ? item.previewTitle || 'PNG 图片' : `${item.charCount} 字符`}</span>
          {item.pinboardIds.length > 0 && (
            <div className="flex items-center gap-1 pl-1">
              {item.pinboardIds.map((pid) => {
                const board = pinboards.find((p) => p.id === pid);
                if (!board) return null;
                return (
                  <span
                    key={pid}
                    title={board.name}
                    style={{ backgroundColor: board.color }}
                    className="h-2 w-2 rounded-full"
                  />
                );
              })}
            </div>
          )}
          {item.hasRichSnapshot && (
            <span
              title="已保留 Office/富文本原始二进制格式快照（回车原样粘贴 · Shift+Enter 纯文本）"
              className="rounded bg-violet-500/14 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-600 dark:bg-violet-500/20 dark:text-violet-300"
            >
              富格式
            </span>
          )}
        </div>

        {/* Quick Actions */}
        <div
          className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          {item.isSensitive && peekSensitive && (
            <button
              type="button"
              title="重新隐藏敏感内容"
              onClick={() => setPeekSensitive(false)}
              className="rounded-md p-1 text-amber-500 hover:bg-amber-500/12"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title="加入/移出连续粘贴队列"
            onClick={onToggleStack}
            className={[
              'rounded-md p-1 transition-colors',
              inStackIndex >= 0
                ? 'bg-blue-500/15 text-blue-500'
                : 'hover:bg-slate-900/8 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400',
            ].join(' ')}
          >
            <Layers className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="收藏到看板"
            onClick={() => setPinMenuOpen((v) => !v)}
            className={[
              'rounded-md p-1 transition-colors',
              item.pinboardIds.length > 0
                ? 'text-amber-500 bg-amber-500/10'
                : 'hover:bg-slate-900/8 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400',
            ].join(' ')}
          >
            <FolderKanban className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="QuickLook 预览 (Space)"
            onClick={onQuickLook}
            className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-900/8 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="删除 (Delete)"
            onClick={onDelete}
            className="rounded-md p-1 text-slate-500 transition-colors hover:bg-red-500/15 hover:text-red-500 dark:text-slate-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Pinboard Popover */}
        {pinMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 bottom-9 z-30 w-40 rounded-xl border border-slate-900/10 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-zinc-900/95"
          >
            <div className="px-2 py-1 text-[10px] font-medium text-slate-400">
              归类到固定看板
            </div>
            {pinboards.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-slate-400">暂无看板</div>
            ) : (
              pinboards.map((pb) => {
                const pinned = item.pinboardIds.includes(pb.id);
                return (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => onTogglePinboard(pb.id)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12px] text-slate-700 transition-colors hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        style={{ backgroundColor: pb.color }}
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                      />
                      <span className="truncate">{pb.name}</span>
                    </span>
                    {pinned && <span className="text-xs font-bold text-blue-500">✓</span>}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const ClipboardCard = React.memo(ClipboardCardInner);
