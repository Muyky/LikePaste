import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ScanText } from 'lucide-react';
import { copyTextOnly, ensureItemOcrLayout, resolveImageSrc } from '../lib/api';
import type { ClipboardItem, OcrLayout } from '../types';

interface LiveTextImageProps {
  item: ClipboardItem;
  highlightQuery?: string;
  interactive?: boolean;
  autoFetchLayout?: boolean;
  className?: string;
  imgClassName?: string;
  onItemUpdated?: (updated: ClipboardItem) => void;
  onCopiedText?: (text: string) => void;
}

export function parseOcrLayout(metadataJson?: string | null): OcrLayout | null {
  if (!metadataJson) return null;
  try {
    const parsed = JSON.parse(metadataJson);
    const layout = parsed?.ocrLayout;
    if (layout && Array.isArray(layout.lines)) {
      return layout as OcrLayout;
    }
  } catch {
    // ignore invalid json
  }
  return null;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measureTextPx(text: string, fontSize: number): number {
  if (typeof document === 'undefined') return text.length * fontSize * 0.6;
  if (!measureCtx) {
    const c = document.createElement('canvas');
    measureCtx = c.getContext('2d');
  }
  if (!measureCtx) return text.length * fontSize * 0.6;
  measureCtx.font = `${fontSize}px "Microsoft YaHei", "Segoe UI", system-ui, sans-serif`;
  return measureCtx.measureText(text).width || 1;
}

export const LiveTextImage: React.FC<LiveTextImageProps> = ({
  item,
  highlightQuery,
  interactive = true,
  autoFetchLayout = true,
  className = '',
  imgClassName = '',
  onItemUpdated,
  onCopiedText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const fetchedIdRef = useRef<number | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [localLayout, setLocalLayout] = useState<OcrLayout | null>(() =>
    parseOcrLayout(item.metadataJson)
  );
  const [loadingLayout, setLoadingLayout] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [copiedFlash, setCopiedFlash] = useState(false);

  // Sync layout and reset natural size when item changes
  useEffect(() => {
    const parsed = parseOcrLayout(item.metadataJson);
    setLocalLayout(parsed);
    setSelectedText('');
    setCopiedFlash(false);

    // Immediately sync natural size if image is already cached/loaded, otherwise reset so old aspect ratio never leaks
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setNaturalSize({
        w: imgRef.current.naturalWidth,
        h: imgRef.current.naturalHeight,
      });
    } else {
      setNaturalSize({ w: 0, h: 0 });
    }

    if (!parsed && autoFetchLayout && item.id > 0 && fetchedIdRef.current !== item.id) {
      fetchedIdRef.current = item.id;
      setLoadingLayout(true);
      ensureItemOcrLayout(item.id)
        .then((updated) => {
          const nextLayout = parseOcrLayout(updated.metadataJson);
          if (nextLayout) setLocalLayout(nextLayout);
          onItemUpdated?.(updated);
        })
        .catch(() => {
          // ignore silent OCR failure
        })
        .finally(() => setLoadingLayout(false));
    }
  }, [item.id, item.metadataJson, autoFetchLayout, onItemUpdated]);

  // Track available container box so image fits strictly with zero scrollbars at any aspect ratio
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [item.textContent]);

  const renderedSize = useMemo(() => {
    if (boxSize.w <= 0 || boxSize.h <= 0) return { w: 0, h: 0 };
    if (naturalSize.w <= 0 || naturalSize.h <= 0) return { w: 0, h: 0 };
    const ratio = Math.min(boxSize.w / naturalSize.w, boxSize.h / naturalSize.h);
    return {
      w: Math.max(1, Math.floor(naturalSize.w * ratio)),
      h: Math.max(1, Math.floor(naturalSize.h * ratio)),
    };
  }, [boxSize, naturalSize]);

  // Listen to text selection inside the overlay
  useEffect(() => {
    if (!interactive) {
      setSelectedText('');
      return;
    }
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !overlayRef.current) {
        setSelectedText('');
        return;
      }
      const anchorIn = sel.anchorNode && overlayRef.current.contains(sel.anchorNode);
      const focusIn = sel.focusNode && overlayRef.current.contains(sel.focusNode);
      if (anchorIn || focusIn) {
        const text = sel.toString().trim();
        setSelectedText(text);
      } else {
        setSelectedText('');
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [interactive]);

  const handleCopySelection = async () => {
    if (!selectedText) return;
    await copyTextOnly(selectedText);
    setCopiedFlash(true);
    onCopiedText?.(selectedText);
    window.setTimeout(() => setCopiedFlash(false), 1400);
  };

  // Also intercept Ctrl+C when selection is inside LiveText overlay so clipboard history isn't polluted twice
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedText) {
        e.preventDefault();
        void copyTextOnly(selectedText).then(() => {
          setCopiedFlash(true);
          onCopiedText?.(selectedText);
          window.setTimeout(() => setCopiedFlash(false), 1400);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interactive, selectedText, onCopiedText]);

  const normalizedQuery = useMemo(() => {
    const q = (highlightQuery || '').trim().toLowerCase();
    return { raw: q, compact: q.replace(/\s+/g, '') };
  }, [highlightQuery]);

  const lines = localLayout?.lines ?? [];

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${className}`}
    >
      <div
        style={
          renderedSize.w > 0 && renderedSize.h > 0
            ? { width: renderedSize.w, height: renderedSize.h }
            : undefined
        }
        className="relative flex max-h-full max-w-full shrink-0 items-center justify-center leading-none"
      >
        <img
          ref={imgRef}
          src={resolveImageSrc(item.textContent)}
          alt={item.previewTitle || '剪贴板图片'}
          draggable={false}
          onLoad={(e) => {
            const target = e.currentTarget;
            if (target.naturalWidth > 0 && target.naturalHeight > 0) {
              setNaturalSize({
                w: target.naturalWidth,
                h: target.naturalHeight,
              });
            }
          }}
          className={
            renderedSize.w > 0 && renderedSize.h > 0
              ? `block h-full w-full select-none object-contain ${imgClassName}`
              : `block max-h-full max-w-full w-auto h-auto select-none object-contain ${imgClassName}`
          }
        />

        {/* Transparent macOS Live-Text style selectable OCR overlay:
            wrapper is pointer-events-none so empty image areas stay draggable in Pin windows,
            while individual OCR text spans are pointer-events-auto & stopPropagation for instant selection */}
        {renderedSize.w > 10 && renderedSize.h > 10 && lines.length > 0 && (
          <div
            ref={overlayRef}
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {lines.map((line, idx) => {
              const targetW = line.w * renderedSize.w;
              const targetH = line.h * renderedSize.h;
              const fontSize = Math.max(9, targetH * 0.86);
              const measuredW = measureTextPx(line.text, fontSize);
              const scaleX = Math.max(0.5, Math.min(1.85, targetW / Math.max(1, measuredW)));

              const lowerLine = line.text.toLowerCase();
              const isHit =
                normalizedQuery.raw.length > 0 &&
                (lowerLine.includes(normalizedQuery.raw) ||
                  lowerLine.replace(/\s+/g, '').includes(normalizedQuery.compact));

              return (
                <div
                  key={`${idx}-${line.x.toFixed(3)}-${line.y.toFixed(3)}`}
                  style={{
                    position: 'absolute',
                    left: `${line.x * 100}%`,
                    top: `${line.y * 100}%`,
                    width: `${line.w * 100}%`,
                    height: `${line.h * 100}%`,
                  }}
                  className={
                    isHit
                      ? 'rounded-[3px] bg-amber-400/35 ring-1 ring-amber-400/80'
                      : undefined
                  }
                >
                  {interactive && (
                    <span
                      onMouseDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      style={{
                        display: 'inline-block',
                        fontSize: `${fontSize}px`,
                        lineHeight: `${targetH}px`,
                        whiteSpace: 'pre',
                        transformOrigin: 'left top',
                        transform: `scaleX(${scaleX})`,
                        color: 'transparent',
                        fontFamily: '"Microsoft YaHei", "Segoe UI", system-ui, sans-serif',
                      }}
                      className="pointer-events-auto cursor-text select-text selection:bg-blue-500/38 selection:text-transparent"
                    >
                      {line.text}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Only show subtle loading indicator while lazily parsing old images */}
        {interactive && loadingLayout && !selectedText && (
          <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-md">
            <ScanText className="h-3 w-3 animate-pulse text-blue-300" />
            识别文字中...
          </div>
        )}

        {/* Floating copy pill when user drags/selects text on the image */}
        {interactive && selectedText && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            className="absolute right-2 bottom-2 z-20 flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/90 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur-md"
          >
            <span className="max-w-[140px] truncate text-white/75">
              已选 {selectedText.length} 字
            </span>
            <button
              type="button"
              onClick={() => void handleCopySelection()}
              className="inline-flex items-center gap-1 rounded-full bg-blue-500 px-2 py-0.5 text-[10.5px] font-semibold text-white transition-colors hover:bg-blue-600"
            >
              {copiedFlash ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedFlash ? '已复制' : '复制'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
