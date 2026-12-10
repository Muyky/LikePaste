import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ScanText } from 'lucide-react';
import { copyTextOnly, ensureItemOcrLayout, resolveImageSrc } from '../lib/api';
import type { ClipboardItem, OcrLayout, OcrWordBox } from '../types';

interface LiveTextImageProps {
  item: ClipboardItem;
  highlightQuery?: string;
  interactive?: boolean;
  autoFetchLayout?: boolean;
  className?: string;
  imgClassName?: string;
  onItemUpdated?: (updated: ClipboardItem) => void;
  onLayoutLoaded?: (layout: OcrLayout | null) => void;
  onCopiedText?: (text: string) => void;
}

const MAX_CACHE_ENTRIES = 80;
const itemLayoutCache = new Map<number, OcrLayout>();
const metadataParseCache = new Map<string, OcrLayout | null>();

export function getCachedOcrLayout(itemId: number): OcrLayout | null {
  return itemLayoutCache.get(itemId) ?? null;
}

export function setCachedOcrLayout(itemId: number, layout: OcrLayout | null): void {
  if (!layout) return;
  if (itemLayoutCache.size >= MAX_CACHE_ENTRIES && !itemLayoutCache.has(itemId)) {
    const firstKey = itemLayoutCache.keys().next().value;
    if (firstKey !== undefined) itemLayoutCache.delete(firstKey);
  }
  itemLayoutCache.set(itemId, layout);
}

/** Legacy parser with memoized cache for older items whose metadataJson still embeds ocrLayout */
export function parseOcrLayout(metadataJson?: string | null): OcrLayout | null {
  if (!metadataJson || !metadataJson.includes('ocrLayout')) return null;
  if (metadataParseCache.has(metadataJson)) {
    return metadataParseCache.get(metadataJson) ?? null;
  }
  let result: OcrLayout | null = null;
  try {
    const parsed = JSON.parse(metadataJson);
    const layout = parsed?.ocrLayout;
    if (layout && Array.isArray(layout.lines)) {
      result = layout as OcrLayout;
    }
  } catch {
    result = null;
  }
  if (metadataParseCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = metadataParseCache.keys().next().value;
    if (firstKey !== undefined) metadataParseCache.delete(firstKey);
  }
  metadataParseCache.set(metadataJson, result);
  return result;
}

function isCjkChar(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

function isAsciiPunct(ch: string): boolean {
  return /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/.test(ch);
}

function isAsciiDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function shouldDropSpaceBetween(prevChar: string, nextChar: string): boolean {
  if (!prevChar || !nextChar) return true;
  if (isCjkChar(prevChar) && isCjkChar(nextChar)) return true;
  if (isCjkChar(prevChar) && (isAsciiPunct(nextChar) || isAsciiDigit(nextChar))) return true;
  if ((isAsciiPunct(prevChar) || isAsciiDigit(prevChar)) && isCjkChar(nextChar)) return true;
  return false;
}

/**
 * Joins selected word tokens in reading order `(lineIndex, wordIndex)`:
 * - inserts spaces between Latin words while avoiding spurious spaces between CJK characters
 * - merges hyphenated Latin line wraps (`exam-\nple` -> `example`)
 */
function joinSelectedWords(words: Array<{ li: number; wi: number; text: string }>): string {
  if (words.length === 0) return '';
  const sorted = [...words].sort((a, b) => (a.li !== b.li ? a.li - b.li : a.wi - b.wi));

  const lineTexts: string[] = [];
  let curLineIdx = sorted[0].li;
  let curLineText = '';

  const pushLine = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (lineTexts.length > 0) {
      const prev = lineTexts[lineTexts.length - 1];
      const endsWithLatinHyphen =
        prev.length >= 2 &&
        prev.endsWith('-') &&
        /[A-Za-z]/.test(prev[prev.length - 2]);
      const startsWithLowerLatin = /^[a-z]/.test(trimmed);
      if (endsWithLatinHyphen && startsWithLowerLatin) {
        lineTexts[lineTexts.length - 1] = prev.slice(0, -1) + trimmed;
        return;
      }
    }
    lineTexts.push(trimmed);
  };

  for (const token of sorted) {
    const piece = token.text.trim();
    if (!piece) continue;
    if (token.li !== curLineIdx) {
      pushLine(curLineText);
      curLineIdx = token.li;
      curLineText = piece;
    } else if (!curLineText) {
      curLineText = piece;
    } else {
      const prevChar = curLineText[curLineText.length - 1];
      const nextChar = piece[0];
      curLineText += shouldDropSpaceBetween(prevChar, nextChar) ? piece : ` ${piece}`;
    }
  }
  pushLine(curLineText);
  return lineTexts.join('\n');
}

/** Computes which word indices within a line match the search query (supports single-word and multi-word phrases) */
function computeLineWordHits(
  words: OcrWordBox[],
  rawQuery: string,
  compactQuery: string
): Set<number> {
  const hits = new Set<number>();
  if (!rawQuery) return hits;

  // 1. Direct per-word substring matches
  words.forEach((w, idx) => {
    const lw = w.text.toLowerCase();
    if (lw.includes(rawQuery) || (compactQuery && lw.replace(/\s+/g, '').includes(compactQuery))) {
      hits.add(idx);
    }
  });
  if (hits.size > 0) return hits;

  // 2. Cross-word phrase match (e.g. searching "你好世界" across separate CJK word boxes or "hello world")
  if (!compactQuery) return hits;
  let concat = '';
  const spans: Array<{ wi: number; start: number; end: number }> = [];
  words.forEach((w, wi) => {
    const clean = w.text.toLowerCase().replace(/\s+/g, '');
    const start = concat.length;
    concat += clean;
    spans.push({ wi, start, end: concat.length });
  });
  let searchFrom = 0;
  while (searchFrom < concat.length) {
    const pos = concat.indexOf(compactQuery, searchFrom);
    if (pos === -1) break;
    const matchEnd = pos + compactQuery.length;
    for (const s of spans) {
      if (s.end > pos && s.start < matchEnd) {
        hits.add(s.wi);
      }
    }
    searchFrom = pos + Math.max(1, compactQuery.length);
  }
  return hits;
}

export const LiveTextImage: React.FC<LiveTextImageProps> = ({
  item,
  highlightQuery,
  interactive = true,
  autoFetchLayout = true,
  className = '',
  imgClassName = '',
  onItemUpdated,
  onLayoutLoaded,
  onCopiedText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imageBoxRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const onItemUpdatedRef = useRef(onItemUpdated);
  const onLayoutLoadedRef = useRef(onLayoutLoaded);
  onItemUpdatedRef.current = onItemUpdated;
  onLayoutLoadedRef.current = onLayoutLoaded;

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [localLayout, setLocalLayout] = useState<OcrLayout | null>(
    () => getCachedOcrLayout(item.id) ?? parseOcrLayout(item.metadataJson)
  );
  const [loadingLayout, setLoadingLayout] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [pillPos, setPillPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const [copiedFlash, setCopiedFlash] = useState(false);

  // Sync layout and reset natural size when item changes.
  // IMPORTANT: callbacks are stored in refs so parent re-renders never cancel an in-flight OCR request.
  useEffect(() => {
    let cancelled = false;
    const cached = getCachedOcrLayout(item.id) ?? parseOcrLayout(item.metadataJson);
    setLocalLayout(cached);
    setSelectedText('');
    setPillPos(null);
    setCopiedFlash(false);

    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setNaturalSize({
        w: imgRef.current.naturalWidth,
        h: imgRef.current.naturalHeight,
      });
    } else {
      setNaturalSize({ w: 0, h: 0 });
    }

    if (cached) {
      setCachedOcrLayout(item.id, cached);
      setLoadingLayout(false);
      onLayoutLoadedRef.current?.(cached);
      return;
    }

    if (!autoFetchLayout || item.id <= 0) {
      setLoadingLayout(false);
      return;
    }

    setLoadingLayout(true);
    ensureItemOcrLayout(item.id)
      .then((res) => {
        const nextLayout = res.layout ?? parseOcrLayout(res.item.metadataJson);
        if (nextLayout) {
          setCachedOcrLayout(item.id, nextLayout);
        }
        if (cancelled) return;
        setLocalLayout(nextLayout);
        onLayoutLoadedRef.current?.(nextLayout);
        onItemUpdatedRef.current?.(res.item);
      })
      .catch(() => {
        // ignore silent OCR failure
      })
      .finally(() => {
        if (!cancelled) setLoadingLayout(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, autoFetchLayout]);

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

  // Listen to word-level selection inside the overlay and compute smart copy text + floating pill coords
  useEffect(() => {
    if (!interactive) {
      setSelectedText('');
      setPillPos(null);
      return;
    }

    const handleSelectionChange = () => {
      const sel = window.getSelection();
      const overlay = overlayRef.current;
      const box = imageBoxRef.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !overlay || !box) {
        setSelectedText('');
        setPillPos(null);
        return;
      }

      const anchorIn = sel.anchorNode && overlay.contains(sel.anchorNode);
      const focusIn = sel.focusNode && overlay.contains(sel.focusNode);
      if (!anchorIn && !focusIn) {
        setSelectedText('');
        setPillPos(null);
        return;
      }

      const range = sel.getRangeAt(0);
      const wordNodes = overlay.querySelectorAll<HTMLElement>('[data-ocr-word]');
      const hitTokens: Array<{ li: number; wi: number; text: string }> = [];

      for (let i = 0; i < wordNodes.length; i++) {
        const el = wordNodes[i];
        try {
          if (range.intersectsNode(el)) {
            const li = Number(el.dataset.li ?? 0);
            const wi = Number(el.dataset.wi ?? 0);
            const txt = el.textContent ?? '';
            if (txt) hitTokens.push({ li, wi, text: txt });
          }
        } catch {
          // ignore cross-document node errors
        }
      }

      let finalText = '';
      if (hitTokens.length === 1 && range.startContainer === range.endContainer) {
        // Precise partial selection inside a single word span
        finalText = sel.toString().trim();
      } else if (hitTokens.length > 0) {
        finalText = joinSelectedWords(hitTokens);
      } else {
        finalText = sel.toString().trim();
      }

      setSelectedText(finalText);
      if (!finalText) {
        setPillPos(null);
        return;
      }

      // Position floating pill right above (or below if near top edge) the selection bounding box
      const selRect = range.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      if (selRect.width > 0 || selRect.height > 0) {
        const centerX = selRect.left + selRect.width / 2 - boxRect.left;
        const clampedX = Math.max(76, Math.min(boxRect.width - 76, centerX));
        const topRel = selRect.top - boxRect.top;
        const bottomRel = selRect.bottom - boxRect.top;
        const placeBelow = topRel < 40;
        const y = placeBelow
          ? Math.min(boxRect.height - 34, bottomRel + 8)
          : Math.max(6, topRel - 34);
        setPillPos({ x: clampedX, y, below: placeBelow });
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

  // Intercept Ctrl+C when selection is inside LiveText overlay to write our cleanly joined text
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
  const coordW = localLayout?.width || naturalSize.w || 1;
  const coordH = localLayout?.height || naturalSize.h || 1;
  const layerScale = renderedSize.w > 0 && coordW > 0 ? renderedSize.w / coordW : 1;

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${className}`}
    >
      <div
        ref={imageBoxRef}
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

        {/* macOS Preview-grade Live Text layer:
            built in natural pixel coordinates + uniform outer scale(renderedW / naturalW),
            word-level spans aligned directly to WinRT OcrWordBox, full-layer pointer-events-auto
            so users can start drag-selecting from anywhere on the image */}
        {renderedSize.w > 10 && renderedSize.h > 10 && lines.length > 0 && (
          <div
            ref={overlayRef}
            onMouseDown={interactive ? (e) => e.stopPropagation() : undefined}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: `${coordW}px`,
              height: `${coordH}px`,
              transformOrigin: '0 0',
              transform: `scale(${layerScale})`,
            }}
            className={
              interactive
                ? 'pointer-events-auto cursor-text overflow-hidden select-text'
                : 'pointer-events-none overflow-hidden select-none'
            }
          >
            {lines.map((line, li) => {
              const lineWords: OcrWordBox[] =
                line.words && line.words.length > 0
                  ? line.words
                  : [{ text: line.text, x: line.x, y: line.y, w: line.w, h: line.h }];
              const hitWordIndices = computeLineWordHits(
                lineWords,
                normalizedQuery.raw,
                normalizedQuery.compact
              );
              const lineLeft = line.x * coordW;
              const lineTop = line.y * coordH;
              const lineW = Math.max(1, line.w * coordW);
              const lineH = Math.max(1, line.h * coordH);

              return (
                <div
                  key={`${li}-${line.x.toFixed(3)}-${line.y.toFixed(3)}`}
                  style={{
                    position: 'absolute',
                    left: `${lineLeft}px`,
                    top: `${lineTop}px`,
                    width: `${lineW}px`,
                    height: `${lineH}px`,
                  }}
                >
                  {lineWords.map((word, wi) => {
                    const relLeft = (word.x - line.x) * coordW;
                    const relTop = (word.y - line.y) * coordH;
                    const wordW = Math.max(1, word.w * coordW);
                    const wordH = Math.max(1, word.h * coordH);
                    const fontSize = Math.max(1, wordH * 0.88);
                    const isWordHit = hitWordIndices.has(wi);

                    return (
                      <span
                        key={`${li}-${wi}`}
                        data-ocr-word="1"
                        data-li={li}
                        data-wi={wi}
                        style={{
                          position: 'absolute',
                          left: `${relLeft}px`,
                          top: `${relTop}px`,
                          minWidth: `${wordW}px`,
                          height: `${wordH}px`,
                          fontSize: `${fontSize}px`,
                          lineHeight: `${wordH}px`,
                          whiteSpace: 'pre',
                          color: 'transparent',
                          fontFamily: '"Microsoft YaHei", "Segoe UI", system-ui, sans-serif',
                        }}
                        className={[
                          'inline-flex items-center rounded-[2px]',
                          interactive
                            ? 'selection:bg-blue-500/38 selection:text-transparent'
                            : '',
                          isWordHit ? 'bg-amber-400/40 ring-1 ring-amber-400/85' : '',
                        ].join(' ')}
                      >
                        {word.text}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Subtle loading indicator while lazily parsing OCR layout */}
        {interactive && loadingLayout && !selectedText && (
          <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-md">
            <ScanText className="h-3 w-3 animate-pulse text-blue-300" />
            识别文字中...
          </div>
        )}

        {/* Floating copy pill positioned right above (or below) the active text selection */}
        {interactive && selectedText && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            style={
              pillPos
                ? {
                    left: `${pillPos.x}px`,
                    top: `${pillPos.y}px`,
                    transform: 'translateX(-50%)',
                  }
                : undefined
            }
            className={[
              'absolute z-20 flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/92 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur-md transition-[left,top] duration-75',
              pillPos ? '' : 'right-2 bottom-2',
            ].join(' ')}
          >
            <span className="max-w-[120px] truncate text-white/75">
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
