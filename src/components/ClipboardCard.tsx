import React, { useState } from 'react';
import {
  Code2,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  GripHorizontal,
  Image as ImageIcon,
  Layers,
  Palette,
  Pin,
  Trash2,
} from 'lucide-react';
import { resolveImageSrc } from '../lib/api';
import type { CardColorMode, ClipboardItem, ContentType, Pinboard } from '../types';

export interface ClipboardCardProps {
  item: ClipboardItem;
  index: number;
  cardWidth: number;
  colorMode: CardColorMode;
  selected: boolean;
  inStackIndex: number;
  pinboards: Pinboard[];
  isDragging: boolean;
  dropIndicator: 'before' | 'after' | null;
  canReorder: boolean;
  onSelect: () => void;
  onPaste: (plainText: boolean) => void;
  onQuickLook: () => void;
  onDelete: () => void;
  onTogglePinboard: (pinboardId: number) => void;
  onToggleStack: () => void;
  onDragStartCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEndCard: () => void;
  onDragOverCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveCard: () => void;
  onDropOnCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onContextMenuCard: (e: React.MouseEvent<HTMLDivElement>) => void;
}

const TYPE_META: Record<
  ContentType,
  { label: string; color: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  text: { label: '文本', color: '#3B82F6', Icon: FileText },
  code: { label: '代码', color: '#6366F1', Icon: Code2 },
  link: { label: '链接', color: '#0EA5E9', Icon: Globe },
  color: { label: '颜色', color: '#EC4899', Icon: Palette },
  image: { label: '图片', color: '#8B5CF6', Icon: ImageIcon },
  files: { label: '文件', color: '#F59E0B', Icon: FolderOpen },
};

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} 天前`;
}

function getContrastText(hex: string): string {
  const clean = hex.trim().replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return '#FFFFFF';
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

function parseFiles(item: ClipboardItem): string[] {
  try {
    if (item.metadataJson) {
      const parsed = JSON.parse(item.metadataJson) as { files?: string[] };
      if (Array.isArray(parsed.files)) return parsed.files;
    }
  } catch {
    // fallback
  }
  return item.textContent.split('\n').filter(Boolean);
}

const ClipboardCardInner: React.FC<ClipboardCardProps> = ({
  item,
  index,
  cardWidth,
  colorMode,
  selected,
  inStackIndex,
  pinboards,
  isDragging,
  dropIndicator,
  canReorder,
  onSelect,
  onPaste,
  onQuickLook,
  onDelete,
  onTogglePinboard,
  onToggleStack,
  onDragStartCard,
  onDragEndCard,
  onDragOverCard,
  onDragLeaveCard,
  onDropOnCard,
  onContextMenuCard,
}) => {
  const [pinMenuOpen, setPinMenuOpen] = useState(false);
  const [iconError, setIconError] = useState(false);
  const { label, color: typeColor, Icon } = TYPE_META[item.contentType];
  const headerColor = colorMode === 'type' ? typeColor : item.sourceColor;
  const isColor = item.contentType === 'color';
  const isImage = item.contentType === 'image';
  const colorContrast = isColor ? getContrastText(item.textContent) : undefined;
  const showAppIcon = Boolean(item.sourceIcon && !iconError);

  return (
    <div
      role="option"
      aria-selected={selected}
      draggable
      onDragStart={onDragStartCard}
      onDragEnd={onDragEndCard}
      onDragOver={onDragOverCard}
      onDragLeave={onDragLeaveCard}
      onDrop={onDropOnCard}
      onClick={onSelect}
      onDoubleClick={() => onPaste(false)}
      onContextMenu={onContextMenuCard}
      onMouseLeave={() => setPinMenuOpen(false)}
      style={{
        width: `${cardWidth}px`,
        backgroundColor: 'var(--card-bg)',
        boxShadow: selected
          ? '0 0 0 2px #3B82F6, 0 14px 32px -8px rgba(59, 130, 246, 0.35)'
          : 'var(--card-shadow)',
      }}
      className={[
        'group relative flex h-full shrink-0 cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-2xl border transition-all duration-150',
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
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold leading-tight">
                {item.alias || (item.contentType === 'code' && item.previewTitle ? item.previewTitle : label)}
              </span>
              {inStackIndex >= 0 && (
                <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-bold">
                  #{inStackIndex + 1}
                </span>
              )}
            </div>
            <div className="truncate text-[10px] text-white/80 leading-tight">
              {item.sourceApp} · {formatRelativeTime(item.updatedAt)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <GripHorizontal className="h-3.5 w-3.5 text-white/50 opacity-0 transition-opacity group-hover:opacity-100" />
          {index < 9 && (
            <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-white/90">
              Alt+{index + 1}
            </span>
          )}
        </div>
      </div>

      {/* Content Body */}
      {isColor ? (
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
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-slate-900/[0.04] dark:bg-black/35">
          <img
            src={resolveImageSrc(item.textContent)}
            alt={item.previewTitle || '剪贴板图片'}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-full w-full object-cover"
          />
          {item.previewTitle && (
            <span className="absolute right-2 bottom-2 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-md">
              {item.previewTitle}
            </span>
          )}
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
            <p className="line-clamp-6 whitespace-pre-wrap break-words text-[12.5px] leading-[1.55] text-slate-700 dark:text-slate-200">
              {item.textContent}
            </p>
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
        </div>

        {/* Quick Actions */}
        <div
          className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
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
            <Pin className="h-3.5 w-3.5" />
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
