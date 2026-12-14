import React, { useRef, useState } from 'react';
import { Check, Eye, FolderKanban, FolderOpen, Globe, Layers, Lock, Pencil, Star, Trash2 } from 'lucide-react';
import { resolveImageSrc, startNativeFileDrag } from '../lib/api';
import {
  formatRelativeTime,
  getItemDisplayTitle,
  parseFiles,
  TYPE_META,
} from '../lib/itemUtils';
import type { AppLanguage, CardColorMode, ClipboardItem, Pinboard } from '../types';
import { isEnglishLanguage } from '../lib/i18nDomBridge';

interface CompactCardItemProps {
  item: ClipboardItem;
  index: number;
  variant: 'drawer' | 'row';
  colorMode: CardColorMode;
  language?: AppLanguage;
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

const CompactCardItemInner: React.FC<CompactCardItemProps> = ({
  item,
  index,
  variant,
  colorMode,
  language,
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
  const imgDragRef = useRef<{ x: number; y: number } | null>(null);
  const imgDraggedRef = useRef(false);

  const imgDragHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || !e.altKey) return;
      e.stopPropagation();
      imgDragRef.current = { x: e.clientX, y: e.clientY };
      imgDraggedRef.current = false;
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!imgDragRef.current || imgDraggedRef.current) return;
      if (Math.hypot(e.clientX - imgDragRef.current.x, e.clientY - imgDragRef.current.y) > 6) {
        imgDraggedRef.current = true;
        imgDragRef.current = null;
        void startNativeFileDrag(item.textContent);
      }
    },
    onPointerUp: () => {
      imgDragRef.current = null;
    },
    onPointerCancel: () => {
      imgDragRef.current = null;
    },
  };
  const { color: typeColor, Icon } = TYPE_META[item.contentType];
  const accentColor = colorMode === 'type' ? typeColor : item.sourceColor;
  const showAppIcon = Boolean(item.sourceIcon && !iconError);
  const isImage = item.contentType === 'image';
  const isColor = item.contentType === 'color';
  const en = language ? language.toLowerCase().startsWith('en') : isEnglishLanguage();
  const title = getItemDisplayTitle(item, language);

  const summaryText = (() => {
    if (item.isSensitive) {
      return en ? '•••••••••••• (Sensitive masked)' : '••••••••••••（敏感内容已脱敏）';
    }
    if (item.contentType === 'files') {
      const files = parseFiles(item);
      const first = files[0]?.split(/[/\\]/).pop() || item.textContent;
      return files.length > 1
        ? en
          ? `${first} + ${files.length - 1} more`
          : `${first} 等 ${files.length} 个文件`
        : first;
    }
    if (isImage) {
      return item.ocrText
        ? `[OCR] ${item.ocrText.replace(/\s+/g, ' ').trim()}`
        : item.previewTitle
          ? en
            ? `Image · ${item.previewTitle}`
            : `图片 · ${item.previewTitle}`
          : en
            ? 'Clipboard Image'
            : '剪贴板图片';
    }
    return item.textContent.replace(/\s+/g, ' ').trim();
  })();

  if (variant === 'row') {
    return (
      <div
        role="option"
        aria-selected={selected}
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
        className={[
          'group relative flex h-[54px] w-full select-none cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 transition-all duration-120',
          isDragging ? 'scale-[0.98] opacity-45' : '',
          multiSelected
            ? 'border-blue-600 bg-blue-500/18 ring-1 ring-blue-500/50'
            : selected
              ? 'border-blue-500/60 bg-blue-500/12 shadow-xs dark:bg-blue-500/16'
              : 'border-transparent bg-white/55 hover:border-slate-900/10 hover:bg-white/85 dark:bg-white/[0.04] dark:hover:border-white/12 dark:hover:bg-white/[0.08]',
        ].join(' ')}
      >
        {canReorder && dropIndicator === 'before' && (
          <div className="pointer-events-none absolute inset-x-2 top-0 z-40 h-0.5 rounded-full bg-blue-500 shadow-[0_0_6px_#3B82F6]" />
        )}
        {canReorder && dropIndicator === 'after' && (
          <div className="pointer-events-none absolute inset-x-2 bottom-0 z-40 h-0.5 rounded-full bg-blue-500 shadow-[0_0_6px_#3B82F6]" />
        )}

        {/* Left Color / Thumbnail / App Icon Badge */}
        {isColor ? (
          <div
            style={{ backgroundColor: item.textContent.trim() }}
            className="h-8 w-8 shrink-0 rounded-lg border border-black/10 shadow-xs dark:border-white/15"
          />
        ) : isImage ? (
          <div
            title="拖出图片可直接粘贴/发送到外部软件"
            {...imgDragHandlers}
            className="h-8 w-8 shrink-0 cursor-grab overflow-hidden rounded-lg border border-slate-900/10 bg-slate-900/5 active:cursor-grabbing dark:border-white/10"
          >
            <img
              src={resolveImageSrc(item.textContent, 480)}
              alt={title}
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div
            style={{ backgroundColor: accentColor }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-xs"
          >
            {showAppIcon ? (
              <img
                src={resolveImageSrc(item.sourceIcon!)}
                alt={item.sourceApp}
                loading="lazy"
                draggable={false}
                onError={() => setIconError(true)}
                className="h-4.5 w-4.5 object-contain"
              />
            ) : (
              <Icon className="h-4 w-4 text-white" />
            )}
          </div>
        )}

        {/* Middle Primary & Secondary text */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {multiSelected && (
              <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
            )}
            {item.isFavorite && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />}
            {item.isSensitive && <Lock className="h-3 w-3 shrink-0 text-amber-500" />}
            <span data-user-content="1" className="truncate text-[12px] font-semibold text-slate-800 dark:text-slate-100">
              {item.alias || summaryText || title}
            </span>
            {inStackIndex >= 0 && (
              <span className="shrink-0 rounded bg-blue-500 px-1 py-0.2 text-[9px] font-bold text-white">
                #{inStackIndex + 1}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
            <span className="truncate">{item.sourceApp}</span>
            <span>·</span>
            <span className="shrink-0">{formatRelativeTime(item.updatedAt, language)}</span>
            {item.pinboardIds.length > 0 && (
              <span className="flex items-center gap-0.5 pl-0.5">
                {item.pinboardIds.slice(0, 3).map((pid) => {
                  const pb = pinboards.find((p) => p.id === pid);
                  return pb ? (
                    <span
                      key={pid}
                      style={{ backgroundColor: pb.color }}
                      className="h-1.5 w-1.5 rounded-full"
                    />
                  ) : null;
                })}
              </span>
            )}
          </div>
        </div>

        {/* Right Badge / Quick Hover Actions */}
        <div className="flex shrink-0 items-center gap-1">
          <div
            onClick={(e) => e.stopPropagation()}
            className="hidden items-center gap-0.5 group-hover:flex"
          >
            <button
              type="button"
              title="独立大窗预览 (Space)"
              onClick={onQuickLook}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/12 dark:hover:text-white"
            >
              <Eye className="h-3 w-3" />
            </button>
            <button
              type="button"
              title="删除 (Del)"
              onClick={onDelete}
              className="rounded-md p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-500"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          {index < 9 && (
            <span className="rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-500 group-hover:hidden dark:bg-white/10 dark:text-slate-400">
              Alt+{index + 1}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Variant: "drawer" — compact card tailored for Side Drawer (360-420px wide)
  return (
    <div
      role="option"
      aria-selected={selected}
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
        backgroundColor: 'var(--card-bg)',
        boxShadow: selected
          ? '0 0 0 2px #3B82F6, 0 8px 20px -6px rgba(59, 130, 246, 0.32)'
          : 'var(--card-shadow)',
      }}
      className={[
        'group relative flex h-[112px] w-full select-none cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-xl border transition-all duration-150',
        isDragging ? 'scale-[0.97] opacity-45 ring-2 ring-blue-400/60' : '',
        selected
          ? 'border-blue-500'
          : 'border-slate-900/8 hover:border-slate-900/18 dark:border-white/10 dark:hover:border-white/20',
      ].join(' ')}
    >
      {canReorder && dropIndicator === 'before' && (
        <div className="pointer-events-none absolute inset-x-2 top-0 z-40 h-1 rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]" />
      )}
      {canReorder && dropIndicator === 'after' && (
        <div className="pointer-events-none absolute inset-x-2 bottom-0 z-40 h-1 rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]" />
      )}

      {/* Compact Colored Header Strip */}
      <div
        style={{ backgroundColor: accentColor }}
        className="flex h-[28px] shrink-0 items-center justify-between px-2.5 text-white"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {showAppIcon ? (
            <img
              src={resolveImageSrc(item.sourceIcon!)}
              alt={item.sourceApp}
              loading="lazy"
              draggable={false}
              onError={() => setIconError(true)}
              className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
            />
          ) : (
            <Icon className="h-3.5 w-3.5 shrink-0 text-white" />
          )}
          <span className="truncate text-[11px] font-semibold">{title}</span>
          <span className="truncate text-[10px] text-white/75">· {item.sourceApp}</span>
          {inStackIndex >= 0 && (
            <span className="rounded bg-black/30 px-1 py-0.2 text-[9.5px] font-bold">
              #{inStackIndex + 1}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {multiSelected && (
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-blue-600">
              <Check className="h-2.5 w-2.5 stroke-[3]" />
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
              className="rounded p-0.5 text-white/65 opacity-0 transition-all hover:text-white group-hover:opacity-100"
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
              'rounded p-0.5 transition-all',
              item.isFavorite
                ? 'text-amber-300 opacity-100'
                : 'text-white/65 opacity-0 hover:text-white group-hover:opacity-100',
            ].join(' ')}
          >
            <Star className={`h-3 w-3 ${item.isFavorite ? 'fill-current' : ''}`} />
          </button>
          <span className="text-[10px] text-white/80">{formatRelativeTime(item.updatedAt, language)}</span>
          {index < 9 && (
            <span className="rounded bg-black/25 px-1.5 py-0.5 text-[9.5px] font-medium text-white/95">
              Alt+{index + 1}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex min-h-0 flex-1 items-center gap-2.5 px-3 py-1.5">
        {item.isSensitive ? (
          <div className="flex flex-1 items-center gap-2 text-amber-600 dark:text-amber-400">
            <Lock className="h-4 w-4 shrink-0" />
            <span className="font-mono text-xs tracking-wider">
              {en ? '•••••••••••• (Sensitive)' : '••••••••••••（敏感内容）'}
            </span>
          </div>
        ) : isColor ? (
          <div className="flex flex-1 items-center gap-2.5">
            <div
              style={{ backgroundColor: item.textContent.trim() }}
              className="h-10 w-14 shrink-0 rounded-lg border border-black/10 shadow-inner dark:border-white/15"
            />
            <div className="min-w-0">
              <div data-user-content="1" className="font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                {item.textContent.trim().toUpperCase()}
              </div>
              <div className="text-[10.5px] text-slate-400">双击粘贴色值</div>
            </div>
          </div>
        ) : isImage ? (
          <div className="flex flex-1 items-center gap-2.5 overflow-hidden">
            <div
              title="拖出图片可直接粘贴/发送到外部软件"
              {...imgDragHandlers}
              className="h-12 w-20 shrink-0 cursor-grab overflow-hidden rounded-lg bg-slate-900/5 active:cursor-grabbing dark:bg-black/35"
            >
              <img
                src={resolveImageSrc(item.textContent, 480)}
                alt={title}
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div data-user-content="1" className="truncate text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                {item.previewTitle || (en ? 'PNG Image' : 'PNG 图片')}
              </div>
              <div className="text-[10.5px] text-slate-400">双击粘贴 · Space 大图</div>
            </div>
          </div>
        ) : item.contentType === 'files' ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 text-[11.5px] text-slate-700 dark:text-slate-200">
            <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
            <span data-user-content="1" className="line-clamp-2 break-all">{summaryText}</span>
          </div>
        ) : item.contentType === 'link' ? (
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
            <p data-user-content="1" className="line-clamp-2 break-all text-[11.5px] leading-snug text-blue-600 dark:text-blue-300">
              {item.textContent}
            </p>
          </div>
        ) : item.contentType === 'code' ? (
          <pre data-user-content="1" className="line-clamp-2 w-full overflow-hidden whitespace-pre-wrap break-all rounded-lg bg-slate-900/[0.04] px-2 py-1 font-mono text-[11px] leading-snug text-slate-800 dark:bg-black/30 dark:text-slate-200">
            {item.textContent}
          </pre>
        ) : (
          <p data-user-content="1" className="line-clamp-2 w-full whitespace-pre-wrap break-words text-[12px] leading-snug text-slate-700 dark:text-slate-200">
            {item.textContent}
          </p>
        )}
      </div>

      {/* Compact Footer */}
      <div className="relative flex h-[24px] shrink-0 items-center justify-between border-t border-slate-900/[0.05] px-2.5 text-[10px] text-slate-400 dark:border-white/[0.06]">
        <div className="flex items-center gap-1.5">
          <span>
            {isImage
              ? item.previewTitle || (en ? 'Image' : '图片')
              : en
                ? `${item.charCount} chars`
                : `${item.charCount} 字符`}
          </span>
          {item.pinboardIds.length > 0 && (
            <div className="flex items-center gap-1">
              {item.pinboardIds.map((pid) => {
                const pb = pinboards.find((p) => p.id === pid);
                return pb ? (
                  <span
                    key={pid}
                    title={pb.name}
                    style={{ backgroundColor: pb.color }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                ) : null;
              })}
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title="加入/移出连续粘贴队列"
            onClick={onToggleStack}
            className={[
              'rounded p-0.5 transition-colors',
              inStackIndex >= 0
                ? 'bg-blue-500/15 text-blue-500'
                : 'text-slate-400 hover:bg-slate-900/8 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Layers className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="收藏到看板"
            onClick={() => setPinMenuOpen((v) => !v)}
            className={[
              'rounded p-0.5 transition-colors',
              item.pinboardIds.length > 0
                ? 'bg-amber-500/10 text-amber-500'
                : 'text-slate-400 hover:bg-slate-900/8 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <FolderKanban className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="独立大窗预览 (Space)"
            onClick={onQuickLook}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-900/8 dark:hover:bg-white/10"
          >
            <Eye className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="删除 (Del)"
            onClick={onDelete}
            className="rounded p-0.5 text-slate-400 hover:bg-red-500/15 hover:text-red-500"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>

        {pinMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 bottom-6 z-40 w-38 rounded-xl border border-slate-900/10 bg-white/95 p-1 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-zinc-900/95"
          >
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
  );
};

export const CompactCardItem = React.memo(CompactCardItemInner);
