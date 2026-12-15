import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Hand, Maximize2, Minus, Plus, ScanText } from 'lucide-react';
import { copyTextOnly, ensureItemOcrLayout, resolveImageSrc } from '../lib/api';
import {
  clampPan,
  computeActualPercent,
  computeFitSize,
  computeZoomToPoint,
} from '../lib/imageStageMath';
import type { ClipboardItem, OcrLayout, OcrWordBox } from '../types';

interface LiveTextImageProps {
  item: ClipboardItem;
  highlightQuery?: string;
  interactive?: boolean;
  autoFetchLayout?: boolean;
  maxDim?: number;
  thumbDim?: number;
  deferFullMs?: number;
  zoomable?: boolean;
  checkerboard?: boolean;
  className?: string;
  imgClassName?: string;
  onItemUpdated?: (updated: ClipboardItem) => void;
  onLayoutLoaded?: (layout: OcrLayout | null) => void;
  onCopiedText?: (text: string) => void;
}

const MAX_CACHE_ENTRIES = 80;
const itemLayoutCache = new Map<number, OcrLayout>();
const metadataParseCache = new Map<string, OcrLayout | null>();
const wordWidthRatioCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null | undefined;

function measureWordWidthRatio(text: string): number {
  if (!text) return 0;
  const cached = wordWidthRatioCache.get(text);
  if (cached !== undefined) return cached;
  if (measureCtx === undefined) {
    try {
      const canvas = document.createElement('canvas');
      measureCtx = canvas.getContext('2d');
      if (measureCtx) {
        measureCtx.font = '20px "Microsoft YaHei", "Segoe UI", system-ui, sans-serif';
      }
    } catch {
      measureCtx = null;
    }
  }
  const ratio = measureCtx ? measureCtx.measureText(text).width / 20 : text.length * 0.6;
  if (wordWidthRatioCache.size >= 1000) {
    const firstKey = wordWidthRatioCache.keys().next().value;
    if (firstKey !== undefined) wordWidthRatioCache.delete(firstKey);
  }
  wordWidthRatioCache.set(text, ratio);
  return ratio;
}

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
  maxDim = 2048,
  thumbDim,
  deferFullMs = 0,
  zoomable = false,
  checkerboard = false,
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
  const [imgReady, setImgReady] = useState(false);
  const [fullAllowed, setFullAllowed] = useState(() => !(thumbDim && thumbDim < maxDim));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const [panMode, setPanMode] = useState(false);
  const [spacePanning, setSpacePanning] = useState(false);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [useOriginalSrc, setUseOriginalSrc] = useState(!zoomable);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [localLayout, setLocalLayout] = useState<OcrLayout | null>(
    () => getCachedOcrLayout(item.id) ?? parseOcrLayout(item.metadataJson)
  );
  const [loadingLayout, setLoadingLayout] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [pillPos, setPillPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const [copiedFlash, setCopiedFlash] = useState(false);

  // Parse true original image dimensions from metadata if available (so ?max=2048 still reports accurate 100% scale)
  const metaNaturalDims = useMemo(() => {
    if (!item.metadataJson) return null;
    try {
      const m = JSON.parse(item.metadataJson);
      if (typeof m?.width === 'number' && m.width > 0 && typeof m?.height === 'number' && m.height > 0) {
        return { w: m.width as number, h: m.height as number };
      }
    } catch {
      // ignore
    }
    return null;
  }, [item.metadataJson]);

  // Reset zoom/pan/ready state whenever item changes, and optionally defer full-res decode behind thumbnail
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanMode(false);
    setUseOriginalSrc(!zoomable);
    setImgReady(false);
    if (thumbDim && thumbDim < maxDim) {
      setFullAllowed(false);
      const timer = window.setTimeout(
        () => setFullAllowed(true),
        deferFullMs > 0 ? deferFullMs : 350
      );
      return () => window.clearTimeout(timer);
    }
    setFullAllowed(true);
  }, [item.id, zoomable, deferFullMs, thumbDim, maxDim]);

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

  const effectiveNatural = useMemo(() => {
    if (metaNaturalDims && metaNaturalDims.w > 0 && metaNaturalDims.h > 0) {
      return metaNaturalDims;
    }
    return naturalSize;
  }, [metaNaturalDims, naturalSize]);

  const renderedSize = useMemo(
    () => computeFitSize(boxSize, effectiveNatural),
    [boxSize, effectiveNatural]
  );

  // Upgrade preview image to full original resolution seamlessly once zoomed in
  useEffect(() => {
    if (zoomable && !useOriginalSrc && zoom > 1.2) {
      setUseOriginalSrc(true);
    }
  }, [zoomable, useOriginalSrc, zoom]);

  const actualPct = useMemo(
    () => computeActualPercent(renderedSize.w, effectiveNatural.w, zoom),
    [effectiveNatural.w, renderedSize.w, zoom]
  );

  const zoomToPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      let cursorOffset: { x: number; y: number } | undefined;
      if (clientX !== undefined && clientY !== undefined && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        cursorOffset = {
          x: clientX - (rect.left + rect.width / 2),
          y: clientY - (rect.top + rect.height / 2),
        };
      }
      const next = computeZoomToPoint({
        prevZoom: zoomRef.current,
        prevPan: panRef.current,
        nextZoom: nextZoomRaw,
        rendered: renderedSize,
        box: boxSize,
        cursorOffset,
      });
      zoomRef.current = next.zoom;
      panRef.current = next.pan;
      setZoom(next.zoom);
      setPan(next.pan);
    },
    [renderedSize, boxSize]
  );

  const resetFit = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const toggleFitOrActual = useCallback(
    (clientX?: number, clientY?: number) => {
      if (!zoomable || renderedSize.w <= 0 || effectiveNatural.w <= 0) return;
      const actualZoom = Math.max(1, Math.min(8, effectiveNatural.w / renderedSize.w));
      if (zoom > 1.05 || actualZoom <= 1.05) {
        if (zoom > 1.05) {
          resetFit();
        } else {
          zoomToPoint(2, clientX, clientY);
        }
      } else {
        setUseOriginalSrc(true);
        zoomToPoint(actualZoom, clientX, clientY);
      }
    },
    [zoomable, renderedSize.w, effectiveNatural.w, zoom, resetFit, zoomToPoint]
  );

  // Keyboard zoom/pan shortcuts: Ctrl+/-/0/1/9, Space hold for hand pan, Arrow keys pan when zoomed
  useEffect(() => {
    if (!zoomable) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Space' && zoom > 1.01 && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        setSpacePanning(true);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          zoomToPoint(zoom * 1.25);
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          zoomToPoint(zoom / 1.25);
          return;
        }
        if (e.key === '0' || e.key === '9') {
          e.preventDefault();
          resetFit();
          return;
        }
        if (e.key === '1') {
          e.preventDefault();
          if (renderedSize.w > 0 && effectiveNatural.w > 0) {
            setUseOriginalSrc(true);
            zoomToPoint(Math.max(0.5, Math.min(8, effectiveNatural.w / renderedSize.w)));
          }
          return;
        }
      }

      if (zoom > 1.01) {
        const step = 48;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setPan((p) => clampPan({ x: p.x + step, y: p.y }, zoomRef.current, renderedSize, boxSize));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setPan((p) => clampPan({ x: p.x - step, y: p.y }, zoomRef.current, renderedSize, boxSize));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setPan((p) => clampPan({ x: p.x, y: p.y + step }, zoomRef.current, renderedSize, boxSize));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          setPan((p) => clampPan({ x: p.x, y: p.y - step }, zoomRef.current, renderedSize, boxSize));
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePanning(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [zoomable, zoom, renderedSize, boxSize, effectiveNatural.w, resetFit, zoomToPoint]);

  const lines = localLayout?.lines ?? [];
  const isPanActive = zoomable && zoom > 1.01 && (panMode || spacePanning || lines.length === 0);

  const handleStageWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!zoomable) return;
      e.preventDefault();
      const clamped = Math.max(-180, Math.min(180, e.deltaY));
      const factor = Math.pow(e.ctrlKey ? 1.006 : 1.0018, -clamped);
      zoomToPoint(zoom * factor, e.clientX, e.clientY);
    },
    [zoomable, zoom, zoomToPoint]
  );

  const handleStageMouseDown = (e: React.MouseEvent) => {
    if (!zoomable || zoom <= 1.01) return;
    // Allow panning with middle button, Alt+Left, Space+Left, active Pan Mode, or direct left-drag when no OCR overlay
    if (e.button === 1 || (e.button === 0 && (isPanActive || e.altKey))) {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingPan(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      const onMove = (ev: MouseEvent) => {
        const drag = panDragRef.current;
        if (!drag) return;
        const clamped = clampPan(
          {
            x: drag.origX + (ev.clientX - drag.startX),
            y: drag.origY + (ev.clientY - drag.startY),
          },
          zoomRef.current,
          renderedSize,
          boxSize
        );
        panRef.current = clamped;
        setPan(clamped);
      };
      const onUp = () => {
        panDragRef.current = null;
        setIsDraggingPan(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }
  };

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
            if (el.contains(range.endContainer) && range.endOffset === 0) continue;
            if (
              el.contains(range.startContainer) &&
              range.startOffset >= (range.startContainer.textContent?.length ?? 0)
            ) {
              continue;
            }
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

  const coordW = localLayout?.width || effectiveNatural.w || 1;
  const coordH = localLayout?.height || effectiveNatural.h || 1;
  const layerScale = renderedSize.w > 0 && coordW > 0 ? renderedSize.w / coordW : 1;
  const thumbSrc = thumbDim && thumbDim < maxDim ? resolveImageSrc(item.textContent, thumbDim) : null;
  const fullSrc = fullAllowed ? resolveImageSrc(item.textContent, useOriginalSrc ? 4096 : maxDim) : null;
  const showThumb = Boolean(thumbSrc && !imgReady);
  const isPixelated = zoomable && actualPct >= 400;

  return (
    <div
      ref={containerRef}
      onWheel={zoomable ? handleStageWheel : undefined}
      onMouseDown={zoomable ? handleStageMouseDown : undefined}
      onDoubleClick={
        zoomable
          ? (e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              toggleFitOrActual(e.clientX, e.clientY);
            }
          : undefined
      }
      style={
        checkerboard
          ? {
              backgroundImage:
                'linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
            }
          : undefined
      }
      className={[
        `relative flex h-full w-full items-center justify-center overflow-hidden ${className}`,
        isDraggingPan ? 'cursor-grabbing' : isPanActive ? 'cursor-grab' : '',
      ].join(' ')}
    >
      <div
        ref={imageBoxRef}
        style={{
          ...(renderedSize.w > 0 && renderedSize.h > 0
            ? { width: renderedSize.w, height: renderedSize.h }
            : {}),
          ...(zoomable
            ? {
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'center center',
                willChange: zoom > 1.01 ? 'transform' : undefined,
              }
            : {}),
        }}
        className={[
          'relative flex max-h-full max-w-full shrink-0 items-center justify-center leading-none transition-opacity duration-150',
          imgReady || showThumb ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      >
        {thumbSrc && showThumb && (
          <img
            src={thumbSrc}
            alt=""
            draggable={false}
            style={isPixelated ? { imageRendering: 'pixelated' } : undefined}
            onLoad={(e) => {
              const target = e.currentTarget;
              if (target.naturalWidth > 0 && target.naturalHeight > 0 && naturalSize.w === 0) {
                setNaturalSize({
                  w: target.naturalWidth,
                  h: target.naturalHeight,
                });
              }
              setFullAllowed(true);
            }}
            onError={() => setFullAllowed(true)}
            className={
              renderedSize.w > 0 && renderedSize.h > 0
                ? `pointer-events-none block h-full w-full select-none object-contain ${imgClassName}`
                : `pointer-events-none block max-h-full max-w-full w-auto h-auto select-none object-contain ${imgClassName}`
            }
          />
        )}
        {fullSrc && (
          <img
            ref={imgRef}
            src={fullSrc}
            alt={item.previewTitle || '剪贴板图片'}
            draggable={false}
            style={isPixelated ? { imageRendering: 'pixelated' } : undefined}
            onLoad={(e) => {
              const target = e.currentTarget;
              if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                setNaturalSize({
                  w: target.naturalWidth,
                  h: target.naturalHeight,
                });
              }
              if (typeof target.decode === 'function') {
                target
                  .decode()
                  .catch(() => {})
                  .finally(() => setImgReady(true));
              } else {
                setImgReady(true);
              }
            }}
            className={[
              renderedSize.w > 0 && renderedSize.h > 0
                ? `block h-full w-full select-none object-contain ${imgClassName}`
                : `block max-h-full max-w-full w-auto h-auto select-none object-contain ${imgClassName}`,
              thumbSrc
                ? `transition-opacity duration-150 ${imgReady ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0'}`
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
          />
        )}

        {/* macOS Preview-grade Live Text layer:
            built in natural pixel coordinates + uniform outer scale(renderedW / naturalW),
            word-level spans aligned directly to WinRT OcrWordBox, full-layer pointer-events-auto
            so users can start drag-selecting from anywhere on the image */}
        {renderedSize.w > 10 && renderedSize.h > 10 && lines.length > 0 && (
          <div
            ref={overlayRef}
            onMouseDown={interactive && !isPanActive ? (e) => e.stopPropagation() : undefined}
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
              interactive && !isPanActive
                ? 'pointer-events-auto cursor-text overflow-hidden select-text'
                : 'pointer-events-none overflow-hidden select-none'
            }
          >
            {lines.map((line, li) => {
              const rawWords: OcrWordBox[] =
                line.words && line.words.length > 0
                  ? line.words
                  : [{ text: line.text, x: line.x, y: line.y, w: line.w, h: line.h }];
              const lineWords =
                rawWords.length > 1 ? [...rawWords].sort((a, b) => a.x - b.x) : rawWords;
              const hitWordIndices = computeLineWordHits(
                lineWords,
                normalizedQuery.raw,
                normalizedQuery.compact
              );
              const lineLeft = line.x * coordW;
              const lineTop = line.y * coordH;
              const lineW = Math.max(1, line.w * coordW);
              const lineH = Math.max(1, line.h * coordH);
              const wordHeights = lineWords
                .map((w) => Math.max(1, w.h * coordH))
                .sort((a, b) => a - b);
              const p75H =
                wordHeights[Math.min(wordHeights.length - 1, Math.floor(wordHeights.length * 0.75))] ??
                lineH;
              const lineFontPx = Math.max(4, Math.min(lineH, p75H) * 0.86);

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
                    const relLeft = Math.max(0, (word.x - line.x) * coordW);
                    const wordW = Math.max(1, word.w * coordW);
                    const nextWord = lineWords[wi + 1];
                    let boxW = wordW;
                    if (nextWord) {
                      const nextRelLeft = Math.max(relLeft + wordW, (nextWord.x - line.x) * coordW);
                      const gap = nextRelLeft - (relLeft + wordW);
                      if (gap > 0 && gap < lineH * 0.45) {
                        boxW = nextRelLeft - relLeft;
                      }
                    }
                    let scaleX = 1;
                    if (word.text.length > 1) {
                      const measuredW = measureWordWidthRatio(word.text) * lineFontPx;
                      if (measuredW > 1) {
                        scaleX = Math.max(0.55, Math.min(1.65, wordW / measuredW));
                      }
                    }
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
                          top: 0,
                          width: `${boxW}px`,
                          height: `${lineH}px`,
                          fontSize: `${lineFontPx}px`,
                          lineHeight: `${lineH}px`,
                          transformOrigin: 'left center',
                          transform: Math.abs(scaleX - 1) > 0.03 ? `scaleX(${scaleX.toFixed(3)})` : undefined,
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
              {`已选 ${selectedText.length} 字`}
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
      {/* Compact Zoom & Resolution Floating Control Bar (Preview Mode) */}
      {zoomable && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-zinc-900/78 px-2 py-1 text-[10.5px] font-medium text-white/90 shadow-lg backdrop-blur-md transition-opacity hover:bg-zinc-900/92"
        >
          <button
            type="button"
            title="缩小 (Ctrl+-)"
            onClick={() => zoomToPoint(zoom / 1.25)}
            className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="点击切换 100% 实际像素 / 适合窗口 (双击图片也可切换)"
            onClick={() => toggleFitOrActual()}
            className="min-w-[42px] rounded-full px-1.5 py-0.5 text-center font-mono text-[10.5px] tabular-nums hover:bg-white/15"
          >
            {actualPct}%
          </button>
          <button
            type="button"
            title="放大 (Ctrl+=)"
            onClick={() => zoomToPoint(zoom * 1.25)}
            className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Plus className="h-3 w-3" />
          </button>
          {zoom > 1.01 && (
            <>
              <span className="mx-0.5 h-3 w-px bg-white/18" />
              <button
                type="button"
                title={panMode ? '切回选字模式' : '抓手平移模式（也可按住 Space 或中键拖动）'}
                onClick={() => setPanMode((v) => !v)}
                className={[
                  'rounded-full p-1 transition-colors',
                  panMode ? 'bg-blue-500 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white',
                ].join(' ')}
              >
                <Hand className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="适合窗口 (Ctrl+0)"
                onClick={resetFit}
                className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            </>
          )}
          {effectiveNatural.w > 0 && effectiveNatural.h > 0 && (
            <>
              <span className="mx-0.5 h-3 w-px bg-white/18" />
              <span className="px-1 font-mono text-[10px] text-white/65">
                {effectiveNatural.w}×{effectiveNatural.h}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
};
