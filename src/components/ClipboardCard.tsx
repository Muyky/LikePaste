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
import { resolveImageSrc, startNativeFileDrag, startNativeFilesDrag } from '../lib/api';
import {
  buildCardSummaryText,
  computeRemainSeconds,
  findOcrSearchSnippet,
} from '../lib/cardModel';
import { isEnglishLanguage } from '../lib/i18nDomBridge';
import {
  formatRelativeTime,
  getContrastText,
  getItemDisplayTitle,
  parseFiles,
  TYPE_META,
} from '../lib/itemUtils';
import type { AppLanguage, CardColorMode, ClipboardItem, Pinboard } from '../types';

const LazyMarkdownView = React.lazy(() =>
  import('./MarkdownView').then((m) => ({ default: m.MarkdownView }))
);

export type ClipboardCardVariant = 'card' | 'drawer' | 'row';

export interface ClipboardCardProps {
  item: ClipboardItem;
  index: number;
  variant?: ClipboardCardVariant;
  cardWidth?: number;
  cardHeight?: number;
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
  onToggleStack?: () => void;
  onDragStartCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEndCard: () => void;
  onDragOverCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveCard: () => void;
  onDropOnCard: (e: React.DragEvent<HTMLDivElement>) => void;
  onCtrlPinDragStart?: (item: ClipboardItem) => void;
  onContextMenuCard: (e: React.MouseEvent<HTMLDivElement>) => void;
}

const CardDropIndicator: React.FC<{
  canReorder: boolean;
  dropIndicator: 'before' | 'after' | null;
  orientation: 'horizontal' | 'vertical';
  barHeightClass?: string;
}> = ({ canReorder, dropIndicator, orientation, barHeightClass = 'h-1' }) => {
  if (!canReorder || !dropIndicator) return null;
  if (orientation === 'horizontal') {
    return (
      <div
        className={`pointer-events-none absolute inset-y-2 ${dropIndicator === 'before' ? 'left-0' : 'right-0'} z-40 w-1 rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]`}
      />
    );
  }
  return (
    <div
      className={`pointer-events-none absolute inset-x-2 ${dropIndicator === 'before' ? 'top-0' : 'bottom-0'} z-40 ${barHeightClass} rounded-full bg-blue-500 shadow-[0_0_8px_#3B82F6]`}
    />
  );
};

const CardPinboardDots: React.FC<{
  pinboardIds: number[];
  pinboards: Pinboard[];
  dotClassName: string;
  containerClassName?: string;
  maxCount?: number;
}> = ({ pinboardIds, pinboards, dotClassName, containerClassName = 'flex items-center gap-1', maxCount }) => {
  if (pinboardIds.length === 0) return null;
  const ids = maxCount !== undefined ? pinboardIds.slice(0, maxCount) : pinboardIds;
  return (
    <div className={containerClassName}>
      {ids.map((pid) => {
        const board = pinboards.find((p) => p.id === pid);
        if (!board) return null;
        return (
          <span
            key={pid}
            title={board.name}
            style={{ backgroundColor: board.color }}
            className={`${dotClassName} rounded-full`}
          />
        );
      })}
    </div>
  );
};

const CardPinboardPopover: React.FC<{
  pinboards: Pinboard[];
  itemPinboardIds: number[];
  onTogglePinboard: (pinboardId: number) => void;
  compact?: boolean;
}> = ({ pinboards, itemPinboardIds, onTogglePinboard, compact = false }) => (
  <div
    onClick={(e) => e.stopPropagation()}
    className={
      compact
        ? 'absolute right-2 bottom-6 z-40 w-38 rounded-xl border border-slate-900/10 bg-white/95 p-1 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-zinc-900/95'
        : 'absolute right-2 bottom-9 z-30 w-40 rounded-xl border border-slate-900/10 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-zinc-900/95'
    }
  >
    {!compact && (
      <div className="px-2 py-1 text-[10px] font-medium text-slate-400">归类到固定看板</div>
    )}
    {pinboards.length === 0 ? (
      <div className={`px-2 ${compact ? 'py-1' : 'py-1.5'} text-[11px] text-slate-400`}>
        暂无看板
      </div>
    ) : (
      pinboards.map((pb) => {
        const pinned = itemPinboardIds.includes(pb.id);
        return (
          <button
            key={pb.id}
            type="button"
            onClick={() => onTogglePinboard(pb.id)}
            className={
              compact
                ? 'flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10'
                : 'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12px] text-slate-700 transition-colors hover:bg-slate-900/6 dark:text-slate-200 dark:hover:bg-white/10'
            }
          >
            <span className={`flex items-center ${compact ? 'gap-1.5' : 'gap-2'} truncate`}>
              <span
                style={{ backgroundColor: pb.color }}
                className={`${compact ? 'h-2 w-2' : 'h-2.5 w-2.5'} shrink-0 rounded-full`}
              />
              <span className="truncate">{pb.name}</span>
            </span>
            {pinned && (
              <span className={`${compact ? '' : 'text-xs '}font-bold text-blue-500`}>✓</span>
            )}
          </button>
        );
      })
    )}
  </div>
);

const CardHeaderMetaControls: React.FC<{
  item: ClipboardItem;
  index: number;
  multiSelected: boolean;
  onEditTitle?: () => void;
  onToggleFavorite: () => void;
  compact: boolean;
  timeText?: string;
}> = ({ item, index, multiSelected, onEditTitle, onToggleFavorite, compact, timeText }) => (
  <div className={`flex ${compact ? 'shrink-0 items-center gap-1.5' : 'items-center gap-1'}`}>
    {multiSelected && (
      <span
        className={`flex ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4 shadow-xs'} items-center justify-center rounded-full bg-white text-blue-600`}
      >
        <Check className={`${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} stroke-[3]`} />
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
        className={`${compact ? 'rounded p-0.5' : 'rounded-md p-0.5'} text-white/65 opacity-0 transition-all hover:text-white group-hover:opacity-100 group-focus-within:opacity-100`}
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
        compact ? 'rounded p-0.5 transition-all' : 'rounded-md p-0.5 transition-all',
        item.isFavorite
          ? 'text-amber-300 opacity-100'
          : 'text-white/65 opacity-0 hover:text-white group-hover:opacity-100',
      ].join(' ')}
    >
      <Star className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} ${item.isFavorite ? 'fill-current' : ''}`} />
    </button>
    {!compact && (
      <GripHorizontal className="h-3.5 w-3.5 text-white/50 opacity-0 transition-opacity group-hover:opacity-100" />
    )}
    {compact && timeText && <span className="text-[10px] text-white/80">{timeText}</span>}
    {index < 9 && (
      <span
        className={
          compact
            ? 'rounded bg-black/25 px-1.5 py-0.5 text-[9.5px] font-medium text-white/95'
            : 'rounded-md bg-black/20 px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-white/90'
        }
      >
        Alt+{index + 1}
      </span>
    )}
  </div>
);

const ClipboardCardInner: React.FC<ClipboardCardProps> = ({
  item,
  index,
  variant = 'card',
  cardWidth = 252,
  cardHeight,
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
  const draggingFromImageRef = useRef(false);

  const { color: typeColor, Icon } = TYPE_META[item.contentType];
  const accentColor = colorMode === 'type' ? typeColor : item.sourceColor;
  const isColor = item.contentType === 'color';
  const isImage = item.contentType === 'image';
  const isFiles = item.contentType === 'files';
  const isNativeDraggable = isImage || isFiles;
  const showAppIcon = Boolean(item.sourceIcon && !iconError);
  const en = language ? language.toLowerCase().startsWith('en') : isEnglishLanguage();
  const title = getItemDisplayTitle(item, language);
  const summaryText = buildCardSummaryText(item, en);
  const remainSec = computeRemainSeconds(item.expiresAt);
  const filesSizeLabel = (() => {
    if (!isFiles || !item.metadataJson) return null;
    try {
      const meta = JSON.parse(item.metadataJson) as { totalBytes?: number };
      const bytes = Number(meta.totalBytes || 0);
      if (!Number.isFinite(bytes) || bytes <= 0) return null;
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    } catch {
      return null;
    }
  })();

  const triggerNativeDragOut = () => {
    if (isImage) {
      void startNativeFileDrag(item.textContent);
    } else if (isFiles) {
      const paths = parseFiles(item);
      if (paths.length > 0) {
        void startNativeFilesDrag(paths);
      }
    }
  };

  const beginImageFileDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey) return;
    if ((e.target as HTMLElement | null)?.closest('button, [data-no-drag]')) return;
    e.stopPropagation();
    draggingFromImageRef.current = true;
    imgDragStartRef.current = { x: e.clientX, y: e.clientY };
    imgDraggedRef.current = false;
    const resetPointer = () => {
      draggingFromImageRef.current = false;
      imgDragStartRef.current = null;
    };
    window.addEventListener('pointerup', resetPointer, { once: true });
  };

  const nativeImgDragHandlers = {
    onPointerDown: beginImageFileDrag,
    onPointerMove: (e: React.PointerEvent) => {
      if (!imgDragStartRef.current || imgDraggedRef.current) return;
      if (
        Math.hypot(
          e.clientX - imgDragStartRef.current.x,
          e.clientY - imgDragStartRef.current.y
        ) > 5
      ) {
        imgDraggedRef.current = true;
        imgDragStartRef.current = null;
        draggingFromImageRef.current = false;
        triggerNativeDragOut();
      }
    },
    onPointerUp: () => {
      imgDragStartRef.current = null;
      draggingFromImageRef.current = false;
    },
    onPointerCancel: () => {
      imgDragStartRef.current = null;
    },
  };

  const rootDragAndClickProps = {
    role: 'option' as const,
    'aria-selected': selected || multiSelected,
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
      if (e.ctrlKey && onCtrlPinDragStart) {
        e.preventDefault();
        draggingFromImageRef.current = false;
        imgDragStartRef.current = null;
        onCtrlPinDragStart(item);
        return;
      }
      if (isNativeDraggable && (draggingFromImageRef.current || imgDraggedRef.current)) {
        e.preventDefault();
        const shouldStart = !imgDraggedRef.current;
        draggingFromImageRef.current = false;
        imgDragStartRef.current = null;
        imgDraggedRef.current = true;
        if (shouldStart) {
          triggerNativeDragOut();
        }
        return;
      }
      onDragStartCard(e);
    },
    onDragEnd: () => {
      draggingFromImageRef.current = false;
      imgDragStartRef.current = null;
      imgDraggedRef.current = false;
      onDragEndCard();
    },
    onDragOver: onDragOverCard,
    onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
        onDragLeaveCard();
      }
    },
    onDrop: onDropOnCard,
    onClick: onSelect,
    onDoubleClick: () => onPaste(false),
    onContextMenu: onContextMenuCard,
  };

  if (variant === 'row') {
    const rowH = Math.max(44, Math.min(84, cardHeight ?? 54));
    const badgeSize = rowH < 50 ? 28 : rowH >= 68 ? 40 : 32;
    const badgeIconClass = rowH < 50 ? 'h-3.5 w-3.5' : rowH >= 68 ? 'h-4.5 w-4.5' : 'h-4 w-4';
    return (
      <div
        {...rootDragAndClickProps}
        {...(isNativeDraggable ? nativeImgDragHandlers : {})}
        style={{
          height: `${rowH}px`,
          boxShadow: multiSelected
            ? 'var(--card-multi-shadow)'
            : selected
              ? 'var(--card-selected-shadow)'
              : undefined,
        }}
        className={[
          'card-surface-glass group relative flex w-full select-none items-center gap-2.5 rounded-[11px] border px-2.5 transition-all duration-120',
          isNativeDraggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
          isDragging ? 'scale-[0.98] opacity-45' : '',
          multiSelected
            ? 'border-transparent bg-blue-500/16'
            : selected
              ? 'border-transparent bg-blue-500/12 dark:bg-blue-500/16'
              : 'border-transparent bg-white/55 hover:border-slate-900/10 hover:bg-white/85 dark:bg-white/[0.04] dark:hover:border-white/12 dark:hover:bg-white/[0.08]',
        ].join(' ')}
      >
        <CardDropIndicator
          canReorder={canReorder}
          dropIndicator={dropIndicator}
          orientation="vertical"
          barHeightClass="h-0.5"
        />

        {/* Left Color / Thumbnail / App Icon Badge */}
        {item.isSensitive ? (
          <div
            style={{ width: `${badgeSize}px`, height: `${badgeSize}px` }}
            className="flex shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/12 text-amber-500"
          >
            <Lock className={badgeIconClass} />
          </div>
        ) : isColor ? (
          <div
            style={{ backgroundColor: item.textContent.trim(), width: `${badgeSize}px`, height: `${badgeSize}px` }}
            className="shrink-0 rounded-lg border border-black/10 shadow-xs dark:border-white/15"
          />
        ) : isImage ? (
          <div
            title="直接拖出图片文件到微信、桌面或 Word"
            style={{ width: `${badgeSize}px`, height: `${badgeSize}px` }}
            className="shrink-0 overflow-hidden rounded-lg border border-slate-900/10 bg-slate-900/5 dark:border-white/10"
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
            style={{ backgroundColor: accentColor, width: `${badgeSize}px`, height: `${badgeSize}px` }}
            className="flex shrink-0 items-center justify-center rounded-lg text-white shadow-xs"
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
              <Icon className={`${badgeIconClass} text-white`} />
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
            <span
              data-user-content="1"
              className="truncate text-[12px] font-semibold text-slate-800 dark:text-slate-100"
            >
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
            <CardPinboardDots
              pinboardIds={item.pinboardIds}
              pinboards={pinboards}
              dotClassName="h-1.5 w-1.5"
              containerClassName="flex items-center gap-0.5 pl-0.5"
              maxCount={3}
            />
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

  if (variant === 'drawer') {
    const drawerH = Math.max(80, Math.min(220, cardHeight ?? 112));
    const isUltraCompact = drawerH < 96;
    const headerH = isUltraCompact ? 24 : 28;
    const footerH = isUltraCompact ? 20 : 24;
    const thumbH = Math.max(28, Math.min(120, drawerH - (isUltraCompact ? 50 : 62)));
    const thumbW = Math.round(thumbH * 1.55);
    const clampLines = drawerH < 96 ? 1 : drawerH < 136 ? 2 : drawerH < 176 ? 4 : 6;
    const clampStyle: React.CSSProperties = {
      display: '-webkit-box',
      WebkitLineClamp: clampLines,
      WebkitBoxOrient: 'vertical',
      overflow: 'hidden',
    };

    return (
      <div
        {...rootDragAndClickProps}
        {...(isNativeDraggable ? nativeImgDragHandlers : {})}
        onMouseLeave={() => setPinMenuOpen(false)}
        style={{
          height: `${drawerH}px`,
          backgroundColor: 'var(--card-bg)',
          boxShadow: multiSelected
            ? 'var(--card-multi-shadow)'
            : selected
              ? 'var(--card-selected-shadow)'
              : 'var(--card-shadow)',
        }}
        className={[
          'card-surface-glass group relative flex w-full select-none cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-[11px] border transition-all duration-150',
          isDragging ? 'scale-[0.97] opacity-45 ring-2 ring-blue-400/60' : '',
          selected || multiSelected
            ? 'border-transparent'
            : 'border-slate-900/8 hover:border-slate-900/18 dark:border-white/10 dark:hover:border-white/20',
        ].join(' ')}
      >
        <CardDropIndicator
          canReorder={canReorder}
          dropIndicator={dropIndicator}
          orientation="vertical"
        />

        {/* Compact Colored Header Strip */}
        <div
          style={{ backgroundColor: accentColor, height: `${headerH}px` }}
          className="flex shrink-0 items-center justify-between px-2.5 text-white"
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
          <CardHeaderMetaControls
            item={item}
            index={index}
            multiSelected={multiSelected}
            onEditTitle={onEditTitle}
            onToggleFavorite={onToggleFavorite}
            compact={true}
            timeText={formatRelativeTime(item.updatedAt, language)}
          />
        </div>

        {/* Body */}
        <div
          className={`flex min-h-0 flex-1 ${
            !item.isSensitive && item.contentType === 'text' && renderMarkdown
              ? 'items-start'
              : 'items-center'
          } gap-2.5 px-3 ${isUltraCompact ? 'py-1' : 'py-1.5'}`}
        >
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
                <div
                  data-user-content="1"
                  className="font-mono text-sm font-bold text-slate-800 dark:text-slate-100"
                >
                  {item.textContent.trim().toUpperCase()}
                </div>
                <div className="text-[10.5px] text-slate-400">双击粘贴色值</div>
              </div>
            </div>
          ) : isImage ? (
            <div className="flex flex-1 items-center gap-2.5 overflow-hidden">
              <div
                title="直接拖出图片文件到微信、桌面或 Word"
                {...nativeImgDragHandlers}
                style={{ width: `${thumbW}px`, height: `${thumbH}px` }}
                className="shrink-0 cursor-grab overflow-hidden rounded-lg bg-slate-900/5 active:cursor-grabbing dark:bg-black/35"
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
                <div
                  data-user-content="1"
                  className="truncate text-[11.5px] font-medium text-slate-700 dark:text-slate-200"
                >
                  {item.previewTitle || (en ? 'PNG Image' : 'PNG 图片')}
                </div>
                {!isUltraCompact && (
                  <div className="text-[10.5px] text-slate-400">双击粘贴 · Space 大图</div>
                )}
              </div>
            </div>
          ) : item.contentType === 'files' ? (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2 text-[11.5px] text-slate-700 dark:text-slate-200">
              <div className="flex min-w-0 items-center gap-2">
                <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
                <span data-user-content="1" style={clampStyle} className="break-all">
                  {summaryText}
                </span>
              </div>
              {filesSizeLabel && (
                <span className="shrink-0 rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
                  {filesSizeLabel}
                </span>
              )}
            </div>
          ) : item.contentType === 'link' ? (
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
              <p
                data-user-content="1"
                style={clampStyle}
                className="break-all text-[11.5px] leading-snug text-blue-600 dark:text-blue-300"
              >
                {item.textContent}
              </p>
            </div>
          ) : item.contentType === 'code' ? (
            <pre
              data-user-content="1"
              style={clampStyle}
              className="w-full overflow-hidden whitespace-pre-wrap break-all rounded-lg bg-slate-900/[0.04] px-2 py-1 font-mono text-[11px] leading-snug text-slate-800 dark:bg-black/30 dark:text-slate-200"
            >
              {item.textContent}
            </pre>
          ) : item.contentType === 'text' && renderMarkdown ? (
            <div
              data-user-content="1"
              className="h-full max-h-full w-full overflow-hidden text-slate-700 dark:text-slate-200"
            >
              <React.Suspense
                fallback={
                  <p style={clampStyle} className="w-full whitespace-pre-wrap break-words text-[length:var(--app-card-compact-size)] leading-snug text-slate-700 dark:text-slate-200">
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
              style={clampStyle}
              className="w-full whitespace-pre-wrap break-words text-[length:var(--app-card-compact-size)] leading-snug text-slate-700 dark:text-slate-200"
            >
              {item.textContent}
            </p>
          )}
        </div>

        {/* Compact Footer */}
        <div
          style={{ height: `${footerH}px` }}
          className="relative flex shrink-0 items-center justify-between border-t border-slate-900/[0.05] px-2.5 text-[10px] text-slate-400 dark:border-white/[0.06]"
        >
          <div className="flex items-center gap-1.5">
            <span>
              {isImage
                ? item.previewTitle || (en ? 'Image' : '图片')
                : en
                  ? `${item.charCount} chars`
                  : `${item.charCount} 字符`}
            </span>
            <CardPinboardDots
              pinboardIds={item.pinboardIds}
              pinboards={pinboards}
              dotClassName="h-1.5 w-1.5"
            />
          </div>

          <div
            className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            {onToggleStack && (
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
            )}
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
            <CardPinboardPopover
              pinboards={pinboards}
              itemPinboardIds={item.pinboardIds}
              onTogglePinboard={onTogglePinboard}
              compact={true}
            />
          )}
        </div>
      </div>
    );
  }

  // Default variant: 'card' (Horizontal Shelf Card)
  const colorContrast = isColor ? getContrastText(item.textContent) : undefined;
  const ocrSnippet = isImage ? findOcrSearchSnippet(item.ocrText, searchQuery) : null;

  return (
    <div
      {...rootDragAndClickProps}
      {...(isNativeDraggable ? nativeImgDragHandlers : {})}
      onMouseLeave={() => setPinMenuOpen(false)}
      style={{
        width: `${cardWidth}px`,
        backgroundColor: 'var(--card-bg)',
        boxShadow: multiSelected
          ? 'var(--card-multi-shadow)'
          : selected
            ? 'var(--card-selected-shadow)'
            : 'var(--card-shadow)',
      }}
      className={[
        'card-surface-glass group relative flex h-full shrink-0 select-none cursor-grab active:cursor-grabbing flex-col overflow-hidden rounded-[13px] border transition-all duration-150',
        isDragging ? 'scale-95 opacity-45 ring-2 ring-blue-400/60' : '',
        selected || multiSelected
          ? 'border-transparent -translate-y-0.5'
          : 'border-slate-900/8 dark:border-white/10 hover:-translate-y-0.5 hover:border-slate-900/15 dark:hover:border-white/20',
      ].join(' ')}
    >
      <CardDropIndicator
        canReorder={canReorder}
        dropIndicator={dropIndicator}
        orientation="horizontal"
      />

      {/* macOS Paste signature colored header bar */}
      <div
        style={{ backgroundColor: accentColor }}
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
                {title}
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

        <CardHeaderMetaControls
          item={item}
          index={index}
          multiSelected={multiSelected}
          onEditTitle={onEditTitle}
          onToggleFavorite={onToggleFavorite}
          compact={false}
        />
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
          title={
            onCtrlPinDragStart
              ? '直接拖出图片文件到微信、桌面或 Word · 拖动标题栏可排序/归类 · Ctrl+拖出贴图'
              : '直接拖出图片文件到微信、桌面或 Word · 拖动标题栏可排序/归类'
          }
          {...nativeImgDragHandlers}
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
            title="拖出图片文件到微信、桌面或 Word"
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={beginImageFileDrag}
            className="absolute right-1.5 bottom-1.5 z-20 flex h-6 w-6 cursor-grab items-center justify-center rounded-lg border border-white/25 bg-black/62 text-white/90 opacity-0 shadow-md backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-blue-500 active:cursor-grabbing"
          >
            <ExternalLink className="h-3 w-3" />
          </div>
          {ocrSnippet ? (
            <div className="absolute inset-x-1.5 bottom-1.5 z-10 flex items-center gap-1 rounded-lg bg-black/78 px-2 py-1 text-[10px] leading-tight text-white shadow-md backdrop-blur-md">
              <ScanText className="h-3 w-3 shrink-0 text-violet-300" />
              <span className="truncate">
                {ocrSnippet.prefix}
                <mark className="rounded-xs bg-amber-400/95 px-0.5 font-semibold text-slate-950">
                  {ocrSnippet.hit}
                </mark>
                {ocrSnippet.suffix}
              </span>
            </div>
          ) : (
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
          )}
        </div>
      ) : (
        <div className="relative flex flex-1 flex-col overflow-hidden px-3.5 py-2.5">
          {item.contentType === 'code' && (
            <pre
              data-user-content="1"
              className="flex-1 overflow-hidden whitespace-pre-wrap break-all rounded-xl bg-slate-900/[0.04] p-2 font-mono text-[length:var(--app-card-code-size)] leading-[1.48] text-slate-800 dark:bg-black/30 dark:text-slate-200"
            >
              {item.textContent}
            </pre>
          )}

          {item.contentType === 'link' && (
            <div className="flex flex-1 flex-col justify-between gap-2">
              <div className="flex items-center gap-2 rounded-xl bg-blue-500/8 px-2.5 py-2 dark:bg-blue-400/10">
                <Globe className="h-4 w-4 shrink-0 text-blue-500 dark:text-blue-400" />
                <span
                  data-user-content={item.previewTitle ? '1' : undefined}
                  className="truncate text-[12px] font-semibold text-blue-600 dark:text-blue-300"
                >
                  {item.previewTitle || '网页链接'}
                </span>
              </div>
              <p
                data-user-content="1"
                className="line-clamp-4 break-all text-[12px] leading-relaxed text-slate-600 dark:text-slate-300"
              >
                {item.textContent}
              </p>
            </div>
          )}

          {item.contentType === 'files' && (
            <div className="flex flex-1 flex-col gap-1.5 overflow-hidden">
              {filesSizeLabel && (
                <div className="flex items-center justify-between px-0.5 text-[10px] text-slate-400">
                  <span className="font-mono">{filesSizeLabel}</span>
                </div>
              )}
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
                      <span data-user-content="1" className="truncate font-medium">
                        {base}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}

          {item.contentType === 'text' &&
            (renderMarkdown ? (
              <div
                data-user-content="1"
                className="max-h-full flex-1 overflow-hidden text-slate-700 dark:text-slate-200"
              >
                <React.Suspense
                  fallback={
                    <p className="line-clamp-6 whitespace-pre-wrap break-words text-[length:var(--app-card-text-size)] leading-[1.55] text-slate-700 dark:text-slate-200">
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
                className="line-clamp-6 whitespace-pre-wrap break-words text-[length:var(--app-card-text-size)] leading-[1.55] text-slate-700 dark:text-slate-200"
              >
                {item.textContent}
              </p>
            ))}
        </div>
      )}

      {/* Footer Meta & Hover Action Bar */}
      <div className="relative flex h-[32px] shrink-0 items-center justify-between border-t border-slate-900/[0.06] px-3 text-[11px] text-slate-400 dark:border-white/[0.07] dark:text-slate-500">
        <div className="flex items-center gap-1.5">
          <span>{isImage ? item.previewTitle || 'PNG 图片' : `${item.charCount} 字符`}</span>
          <CardPinboardDots
            pinboardIds={item.pinboardIds}
            pinboards={pinboards}
            dotClassName="h-2 w-2"
            containerClassName="flex items-center gap-1 pl-1"
          />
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
          {onToggleStack && (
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
          )}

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
          <CardPinboardPopover
            pinboards={pinboards}
            itemPinboardIds={item.pinboardIds}
            onTogglePinboard={onTogglePinboard}
            compact={false}
          />
        )}
      </div>
    </div>
  );
};

export const ClipboardCard = React.memo(ClipboardCardInner);
