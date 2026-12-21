import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ClipboardCopy,
  Download,
  Eraser,
  EyeOff,
  Hash,
  MousePointer2,
  Redo2,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import {
  ensureItemOcrLayout,
  resolveImageSrc,
  saveEditedImage,
} from '../lib/api';
import { parseOcrLayout } from './LiveTextImage';
import type { ClipboardItem } from '../types';

type ToolType = 'none' | 'rect' | 'arrow' | 'step' | 'text' | 'mosaic';
type AspectPreset = 'auto' | '16:9' | '4:3' | '1:1';

interface BgPreset {
  id: string;
  label: string;
  css: string;
  stops: [string, string, string?];
  angleDeg: number;
}

const BG_PRESETS: BgPreset[] = [
  { id: 'none', label: '无背景', css: 'transparent', stops: ['transparent', 'transparent'], angleDeg: 135 },
  { id: 'aurora', label: '极光紫蓝', css: 'linear-gradient(135deg, #6366F1, #8B5CF6, #EC4899)', stops: ['#6366F1', '#8B5CF6', '#EC4899'], angleDeg: 135 },
  { id: 'ocean', label: '深海蔚蓝', css: 'linear-gradient(135deg, #0EA5E9, #2563EB, #1E3A8A)', stops: ['#0EA5E9', '#2563EB', '#1E3A8A'], angleDeg: 135 },
  { id: 'sunset', label: '日落晚霞', css: 'linear-gradient(135deg, #F97316, #EC4899, #8B5CF6)', stops: ['#F97316', '#EC4899', '#8B5CF6'], angleDeg: 135 },
  { id: 'mint', label: '青柠薄荷', css: 'linear-gradient(135deg, #10B981, #06B6D4, #3B82F6)', stops: ['#10B981', '#06B6D4', '#3B82F6'], angleDeg: 135 },
  { id: 'amber', label: '暖金琥珀', css: 'linear-gradient(135deg, #F59E0B, #EF4444)', stops: ['#F59E0B', '#EF4444'], angleDeg: 135 },
  { id: 'rose', label: '柔粉雾霭', css: 'linear-gradient(135deg, #FDA4AF, #F472B6, #C084FC)', stops: ['#FDA4AF', '#F472B6', '#C084FC'], angleDeg: 135 },
  { id: 'slate', label: '石墨暗灰', css: 'linear-gradient(135deg, #334155, #1E293B, #0F172A)', stops: ['#334155', '#1E293B', '#0F172A'], angleDeg: 135 },
  { id: 'paper', label: '纯净柔白', css: 'linear-gradient(135deg, #F8FAFC, #E2E8F0)', stops: ['#F8FAFC', '#E2E8F0'], angleDeg: 135 },
  { id: 'midnight', label: '暗夜霓虹', css: 'linear-gradient(135deg, #111827, #312E81, #581C87)', stops: ['#111827', '#312E81', '#581C87'], angleDeg: 135 },
];

const STROKE_COLORS = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6', '#A855F7', '#FFFFFF', '#18181B'];

interface Annotation {
  id: string;
  type: Exclude<ToolType, 'none'>;
  // Normalized 0..1 relative to the source image rectangle
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
  text?: string;
  stepNum?: number;
}

interface StudioStyle {
  bgId: string;
  padding: number;
  radius: number;
  shadow: number;
  aspect: AspectPreset;
  windowFrame: boolean;
}

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b1[3-9]\d{9}\b/,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  /https?:\/\/\S+/i,
  /\b(?:sk-|ghp_|gho_|AKIA|AIza)[A-Za-z0-9_-]{8,}\b/,
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
  /\b\d{15,19}\b/,
];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function computeCompositionMetrics(imgW: number, imgH: number, style: StudioStyle) {
  const hasBg = style.bgId !== 'none';
  const titleBarH = style.windowFrame ? Math.max(26, Math.round(Math.min(imgW, imgH) * 0.055)) : 0;
  const cardW = imgW;
  const cardH = imgH + titleBarH;

  if (!hasBg) {
    return {
      canvasW: cardW,
      canvasH: cardH,
      cardX: 0,
      cardY: 0,
      cardW,
      cardH,
      imgX: 0,
      imgY: titleBarH,
      imgW,
      imgH,
      titleBarH,
    };
  }

  const pad = Math.round((style.padding / 100) * Math.max(imgW, imgH) * 0.22);
  let canvasW = cardW + pad * 2;
  let canvasH = cardH + pad * 2;

  if (style.aspect !== 'auto') {
    const targetRatio =
      style.aspect === '16:9' ? 16 / 9 : style.aspect === '4:3' ? 4 / 3 : 1;
    const currentRatio = canvasW / canvasH;
    if (currentRatio < targetRatio) {
      canvasW = Math.round(canvasH * targetRatio);
    } else {
      canvasH = Math.round(canvasW / targetRatio);
    }
  }

  const cardX = Math.round((canvasW - cardW) / 2);
  const cardY = Math.round((canvasH - cardH) / 2);

  return {
    canvasW,
    canvasH,
    cardX,
    cardY,
    cardW,
    cardH,
    imgX: cardX,
    imgY: cardY + titleBarH,
    imgW,
    imgH,
    titleBarH,
  };
}

function getAnnotationBoundsPx(
  ann: Annotation,
  m: ReturnType<typeof computeCompositionMetrics>
): { x: number; y: number; w: number; h: number } {
  const scaleRef = Math.max(m.imgW, m.imgH) / 900;
  const ax1 = m.imgX + ann.x1 * m.imgW;
  const ay1 = m.imgY + ann.y1 * m.imgH;
  const ax2 = m.imgX + ann.x2 * m.imgW;
  const ay2 = m.imgY + ann.y2 * m.imgH;

  if (ann.type === 'step') {
    const r = Math.max(14, (11 + ann.strokeWidth * 1.4) * scaleRef) + 4;
    return { x: ax1 - r, y: ay1 - r, w: r * 2, h: r * 2 };
  }
  if (ann.type === 'text') {
    const fz = Math.max(16, (14 + ann.strokeWidth * 2.5) * scaleRef);
    const estW = Math.max(fz * 1.5, (ann.text?.length || 1) * fz * 0.72);
    return { x: ax1 - 4, y: ay1 - 4, w: estW + 8, h: fz * 1.3 + 8 };
  }
  const pad = Math.max(6, ann.strokeWidth * scaleRef + 4);
  return {
    x: Math.min(ax1, ax2) - pad,
    y: Math.min(ay1, ay2) - pad,
    w: Math.abs(ax2 - ax1) + pad * 2,
    h: Math.abs(ay2 - ay1) + pad * 2,
  };
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestAnnotations(
  pt: { x: number; y: number },
  annotations: Annotation[],
  m: ReturnType<typeof computeCompositionMetrics>
): Annotation | null {
  const px = m.imgX + pt.x * m.imgW;
  const py = m.imgY + pt.y * m.imgH;
  const scaleRef = Math.max(m.imgW, m.imgH) / 900;

  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    if (ann.type === 'arrow') {
      const ax1 = m.imgX + ann.x1 * m.imgW;
      const ay1 = m.imgY + ann.y1 * m.imgH;
      const ax2 = m.imgX + ann.x2 * m.imgW;
      const ay2 = m.imgY + ann.y2 * m.imgH;
      const tol = Math.max(12, ann.strokeWidth * scaleRef * 3.0);
      if (pointToSegmentDist(px, py, ax1, ay1, ax2, ay2) <= tol) {
        return ann;
      }
    } else {
      const b = getAnnotationBoundsPx(ann, m);
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return ann;
      }
    }
  }
  return null;
}

function renderComposition(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  style: StudioStyle,
  annotations: Annotation[],
  draftAnn: Annotation | null,
  selectedId: string | null = null
) {
  const imgW = img.naturalWidth || 800;
  const imgH = img.naturalHeight || 600;
  const m = computeCompositionMetrics(imgW, imgH, style);

  canvas.width = m.canvasW;
  canvas.height = m.canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return m;

  ctx.clearRect(0, 0, m.canvasW, m.canvasH);

  // 1. Background gradient
  const preset = BG_PRESETS.find((p) => p.id === style.bgId) ?? BG_PRESETS[0];
  if (preset.id !== 'none') {
    const grad = ctx.createLinearGradient(0, 0, m.canvasW, m.canvasH);
    grad.addColorStop(0, preset.stops[0]);
    if (preset.stops[2]) {
      grad.addColorStop(0.5, preset.stops[1]);
      grad.addColorStop(1, preset.stops[2]);
    } else {
      grad.addColorStop(1, preset.stops[1]);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, m.canvasW, m.canvasH);
  }

  const radiusPx = style.bgId === 'none' && !style.windowFrame
    ? 0
    : Math.round((style.radius / 32) * Math.min(imgW, imgH) * 0.08);

  // 2. Drop shadow for the image card
  if (style.bgId !== 'none' && style.shadow > 0) {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(style.shadow / 100) * 0.45})`;
    ctx.shadowBlur = Math.round((style.shadow / 100) * Math.max(imgW, imgH) * 0.06);
    ctx.shadowOffsetY = Math.round((style.shadow / 100) * Math.max(imgW, imgH) * 0.02);
    ctx.fillStyle = '#18181B';
    drawRoundedRectPath(ctx, m.cardX, m.cardY, m.cardW, m.cardH, radiusPx);
    ctx.fill();
    ctx.restore();
  }

  // 3. Clipped card (optional macOS title bar + source image + annotations)
  ctx.save();
  drawRoundedRectPath(ctx, m.cardX, m.cardY, m.cardW, m.cardH, radiusPx);
  ctx.clip();

  if (style.windowFrame && m.titleBarH > 0) {
    ctx.fillStyle = '#1F242D';
    ctx.fillRect(m.cardX, m.cardY, m.cardW, m.titleBarH);
    const dotR = Math.max(4.5, m.titleBarH * 0.19);
    const dotY = m.cardY + m.titleBarH / 2;
    const dotGap = dotR * 3.1;
    const startX = m.cardX + dotR * 2.6;
    ['#FF5F56', '#FFBD2E', '#27C93F'].forEach((c, idx) => {
      ctx.beginPath();
      ctx.arc(startX + idx * dotGap, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });
  }

  ctx.drawImage(img, m.imgX, m.imgY, m.imgW, m.imgH);

  // 4. Render all annotations + active draft
  const all = draftAnn ? [...annotations, draftAnn] : annotations;
  const scaleRef = Math.max(imgW, imgH) / 900;

  for (const ann of all) {
    const ax1 = m.imgX + ann.x1 * m.imgW;
    const ay1 = m.imgY + ann.y1 * m.imgH;
    const ax2 = m.imgX + ann.x2 * m.imgW;
    const ay2 = m.imgY + ann.y2 * m.imgH;
    const sw = Math.max(2, ann.strokeWidth * scaleRef);

    if (ann.type === 'mosaic') {
      const rx = Math.round(Math.min(ax1, ax2));
      const ry = Math.round(Math.min(ay1, ay2));
      const rw = Math.round(Math.abs(ax2 - ax1));
      const rh = Math.round(Math.abs(ay2 - ay1));
      if (rw > 4 && rh > 4) {
        const block = Math.max(8, Math.round(ann.strokeWidth * 3.2 * scaleRef));
        const sx = Math.max(0, Math.round(Math.min(ann.x1, ann.x2) * imgW));
        const sy = Math.max(0, Math.round(Math.min(ann.y1, ann.y2) * imgH));
        const swImg = Math.max(1, Math.round(Math.abs(ann.x2 - ann.x1) * imgW));
        const shImg = Math.max(1, Math.round(Math.abs(ann.y2 - ann.y1) * imgH));

        const tinyW = Math.max(2, Math.round(swImg / block));
        const tinyH = Math.max(2, Math.round(shImg / block));
        const off = document.createElement('canvas');
        off.width = tinyW;
        off.height = tinyH;
        const octx = off.getContext('2d');
        if (octx) {
          octx.imageSmoothingEnabled = true;
          octx.drawImage(img, sx, sy, swImg, shImg, 0, 0, tinyW, tinyH);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(off, 0, 0, tinyW, tinyH, rx, ry, rw, rh);
          ctx.restore();
        }
      }
    } else if (ann.type === 'rect') {
      ctx.save();
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = sw;
      ctx.lineJoin = 'round';
      ctx.strokeRect(
        Math.min(ax1, ax2),
        Math.min(ay1, ay2),
        Math.abs(ax2 - ax1),
        Math.abs(ay2 - ay1)
      );
      ctx.restore();
    } else if (ann.type === 'arrow') {
      const dx = ax2 - ax1;
      const dy = ay2 - ay1;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const angle = Math.atan2(dy, dx);
        const headLen = Math.max(14, sw * 4.2);
        ctx.save();
        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineWidth = sw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax1, ay1);
        ctx.lineTo(ax2 - Math.cos(angle) * headLen * 0.65, ay2 - Math.sin(angle) * headLen * 0.65);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(
          ax2 - headLen * Math.cos(angle - Math.PI / 6),
          ay2 - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          ax2 - headLen * Math.cos(angle + Math.PI / 6),
          ay2 - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (ann.type === 'step') {
      const r = Math.max(14, (11 + ann.strokeWidth * 1.4) * scaleRef);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 8 * scaleRef;
      ctx.beginPath();
      ctx.arc(ax1, ay1, r, 0, Math.PI * 2);
      ctx.fillStyle = ann.color;
      ctx.fill();
      ctx.lineWidth = Math.max(2, 2.2 * scaleRef);
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = ann.color === '#FFFFFF' ? '#18181B' : '#FFFFFF';
      ctx.font = `700 ${Math.round(r * 1.15)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ann.stepNum ?? 1), ax1, ay1 + 1);
      ctx.restore();
    } else if (ann.type === 'text' && ann.text) {
      const fz = Math.max(16, (14 + ann.strokeWidth * 2.5) * scaleRef);
      ctx.save();
      ctx.font = `700 ${Math.round(fz)}px "Microsoft YaHei", "Segoe UI", system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.lineWidth = Math.max(3, fz * 0.16);
      ctx.strokeStyle = ann.color === '#18181B' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.65)';
      ctx.strokeText(ann.text, ax1, ay1);
      ctx.fillStyle = ann.color;
      ctx.fillText(ann.text, ax1, ay1);
      ctx.restore();
    }

    // Draw selection box if this annotation is selected (hidden automatically on export)
    if (selectedId && ann.id === selectedId) {
      const b = getAnnotationBoundsPx(ann, m);
      ctx.save();
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = Math.max(2, 2 * scaleRef);
      ctx.setLineDash([Math.max(5, 6 * scaleRef), Math.max(4, 4 * scaleRef)]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);
      const handleR = Math.max(4, 4.5 * scaleRef);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = Math.max(1.5, 1.8 * scaleRef);
      for (const [hx, hy] of [
        [b.x, b.y],
        [b.x + b.w, b.y],
        [b.x, b.y + b.h],
        [b.x + b.w, b.y + b.h],
      ]) {
        ctx.beginPath();
        ctx.arc(hx, hy, handleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.restore();
  return m;
}

interface ImageEditorPaneProps {
  item: ClipboardItem;
  onItemUpdated?: (updated: ClipboardItem) => void;
  onExitEdit: () => void;
  onOverwriteDone?: () => void;
  onCopiedDone?: () => void;
}

export const ImageEditorPane: React.FC<ImageEditorPaneProps> = ({
  item,
  onItemUpdated,
  onExitEdit,
  onOverwriteDone,
  onCopiedDone,
}) => {
  const [tool, setTool] = useState<ToolType>('arrow');
  const [color, setColor] = useState('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [style, setStyle] = useState<StudioStyle>({
    bgId: 'none',
    padding: 40,
    radius: 14,
    shadow: 50,
    aspect: 'auto',
    windowFrame: false,
  });
  const [inspectorTab, setInspectorTab] = useState<'annotate' | 'background'>('annotate');

  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [undoStack, setUndoStack] = useState<Annotation[][]>([]);
  const [redoStack, setRedoStack] = useState<Annotation[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftAnn, setDraftAnn] = useState<Annotation | null>(null);
  const [pendingTextPos, setPendingTextPos] = useState<{ x: number; y: number } | null>(null);
  const [textInputVal, setTextInputVal] = useState('');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const dragMoveRef = useRef<{
    id: string;
    startPt: { x: number; y: number };
    orig: Annotation;
    snapshot: Annotation[];
    moved: boolean;
  } | null>(null);

  const commitAnnotations = useCallback((next: Annotation[]) => {
    setAnnotations((prev) => {
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const metricsRef = useRef<ReturnType<typeof computeCompositionMetrics> | null>(null);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const PROXY_MAX_DIM = 1600;
  const nativeDims = React.useMemo(() => {
    if (!item.metadataJson) return null;
    try {
      const m = JSON.parse(item.metadataJson) as { width?: number; height?: number };
      const w = Number(m.width || 0);
      const h = Number(m.height || 0);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return { w, h };
      }
    } catch {
      // ignore malformed metadata
    }
    return null;
  }, [item.metadataJson]);
  const isProxyActive = Boolean(
    nativeDims && Math.max(nativeDims.w, nativeDims.h) > PROXY_MAX_DIM
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 1800);
  }, []);

  // Reset annotations whenever the previewed image item changes
  useEffect(() => {
    setAnnotations([]);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedId(null);
    setDraftAnn(null);
    setPendingTextPos(null);
  }, [item.id]);

  // Load source image into HTMLImageElement
  useEffect(() => {
    if (!item) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setImgLoadedTick((t) => t + 1);
    };
    img.src = resolveImageSrc(item.textContent, PROXY_MAX_DIM);
  }, [item]);

  // Re-render canvas whenever image, style, selection, or annotations change
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    metricsRef.current = renderComposition(canvas, img, style, annotations, draftAnn, selectedId);
  }, [imgLoadedTick, style, annotations, draftAnn, selectedId]);

  const toNormalizedImgCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const m = metricsRef.current;
    if (!canvas || !m) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;
    const nx = Math.max(0, Math.min(1, (cx - m.imgX) / Math.max(1, m.imgW)));
    const ny = Math.max(0, Math.min(1, (cy - m.imgY) / Math.max(1, m.imgH)));
    return { x: nx, y: ny };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toNormalizedImgCoords(e);
    const m = metricsRef.current;
    if (!pt || !m) return;

    // Right-click on any annotation selects it immediately for quick move/delete
    if (e.button === 2) {
      e.preventDefault();
      const hit = hitTestAnnotations(pt, annotations, m);
      if (hit) {
        setSelectedId(hit.id);
        setTool('none');
      } else {
        setSelectedId(null);
      }
      return;
    }

    if (e.button !== 0) return;

    // Select / Move mode (tool === 'none')
    if (tool === 'none') {
      const hit = hitTestAnnotations(pt, annotations, m);
      if (hit) {
        setSelectedId(hit.id);
        setColor(hit.color);
        setStrokeWidth(hit.strokeWidth);
        dragMoveRef.current = {
          id: hit.id,
          startPt: pt,
          orig: { ...hit },
          snapshot: annotations,
          moved: false,
        };
      } else {
        setSelectedId(null);
      }
      return;
    }

    // Even in drawing tools, clicking an already-selected annotation lets you drag it!
    if (selectedId) {
      const hit = hitTestAnnotations(pt, annotations, m);
      if (hit && hit.id === selectedId) {
        dragMoveRef.current = {
          id: hit.id,
          startPt: pt,
          orig: { ...hit },
          snapshot: annotations,
          moved: false,
        };
        return;
      }
    }

    setSelectedId(null);

    if (tool === 'step') {
      const nextStep =
        annotations.filter((a) => a.type === 'step').reduce((acc, a) => Math.max(acc, a.stepNum ?? 0), 0) + 1;
      const ann: Annotation = {
        id: `ann-${Date.now()}`,
        type: 'step',
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color,
        strokeWidth,
        stepNum: nextStep,
      };
      commitAnnotations([...annotations, ann]);
      setSelectedId(ann.id);
      return;
    }

    if (tool === 'text') {
      setPendingTextPos(pt);
      setTextInputVal('');
      return;
    }

    setDraftAnn({
      id: `ann-${Date.now()}`,
      type: tool,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      color,
      strokeWidth,
    });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toNormalizedImgCoords(e);
    if (!pt) return;

    if (dragMoveRef.current) {
      const d = dragMoveRef.current;
      const dx = pt.x - d.startPt.x;
      const dy = pt.y - d.startPt.y;
      if (Math.hypot(dx, dy) > 0.002) {
        d.moved = true;
      }
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === d.id
            ? {
                ...a,
                x1: Math.max(0, Math.min(1, d.orig.x1 + dx)),
                y1: Math.max(0, Math.min(1, d.orig.y1 + dy)),
                x2: Math.max(0, Math.min(1, d.orig.x2 + dx)),
                y2: Math.max(0, Math.min(1, d.orig.y2 + dy)),
              }
            : a
        )
      );
      return;
    }

    if (!draftAnn) return;
    setDraftAnn((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
  };

  const handleCanvasMouseUp = () => {
    if (dragMoveRef.current) {
      const d = dragMoveRef.current;
      dragMoveRef.current = null;
      if (d.moved) {
        setUndoStack((u) => [...u.slice(-39), d.snapshot]);
        setRedoStack([]);
      }
      return;
    }

    if (!draftAnn) return;
    const moved = Math.hypot(draftAnn.x2 - draftAnn.x1, draftAnn.y2 - draftAnn.y1) > 0.008;
    if (moved) {
      commitAnnotations([...annotations, draftAnn]);
      setSelectedId(draftAnn.id);
    }
    setDraftAnn(null);
  };

  const commitTextAnnotation = () => {
    if (pendingTextPos && textInputVal.trim()) {
      const ann: Annotation = {
        id: `ann-${Date.now()}`,
        type: 'text',
        x1: pendingTextPos.x,
        y1: pendingTextPos.y,
        x2: pendingTextPos.x,
        y2: pendingTextPos.y,
        color,
        strokeWidth,
        text: textInputVal.trim(),
      };
      commitAnnotations([...annotations, ann]);
      setSelectedId(ann.id);
    }
    setPendingTextPos(null);
    setTextInputVal('');
  };

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitAnnotations(annotations.filter((a) => a.id !== selectedId));
    setSelectedId(null);
  }, [selectedId, annotations, commitAnnotations]);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prevSnap = u[u.length - 1];
      setRedoStack((r) => [...r, annotations]);
      setAnnotations(prevSnap);
      setSelectedId(null);
      return u.slice(0, -1);
    });
  }, [annotations]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const nextSnap = r[r.length - 1];
      setUndoStack((u) => [...u, annotations]);
      setAnnotations(nextSnap);
      setSelectedId(null);
      return r.slice(0, -1);
    });
  }, [annotations]);

  const handleAutoRedactSensitive = async () => {
    if (!item) return;
    setBusyMsg('正在分析图内敏感信息...');
    try {
      let layout = parseOcrLayout(item.metadataJson);
      if (!layout) {
        const res = await ensureItemOcrLayout(item.id);
        onItemUpdated?.(res.item);
        layout = res.layout ?? parseOcrLayout(res.item.metadataJson);
      }
      if (!layout || layout.lines.length === 0) {
        showToast('未在图片中识别到文字');
        return;
      }

      const added: Annotation[] = [];
      for (const line of layout.lines) {
        // Check word-level first for precision, then fall back to whole line
        let matchedWord = false;
        for (const w of line.words) {
          if (SENSITIVE_PATTERNS.some((re) => re.test(w.text))) {
            matchedWord = true;
            added.push({
              id: `redact-${Date.now()}-${added.length}`,
              type: 'mosaic',
              x1: Math.max(0, w.x - 0.004),
              y1: Math.max(0, w.y - 0.004),
              x2: Math.min(1, w.x + w.w + 0.004),
              y2: Math.min(1, w.y + w.h + 0.004),
              color,
              strokeWidth: 4,
            });
          }
        }
        if (!matchedWord && SENSITIVE_PATTERNS.some((re) => re.test(line.text))) {
          added.push({
            id: `redact-line-${Date.now()}-${added.length}`,
            type: 'mosaic',
            x1: Math.max(0, line.x - 0.004),
            y1: Math.max(0, line.y - 0.004),
            x2: Math.min(1, line.x + line.w + 0.004),
            y2: Math.min(1, line.y + line.h + 0.004),
            color,
            strokeWidth: 4,
          });
        }
      }

      if (added.length === 0) {
        showToast('未检测到手机号、邮箱、链接或密钥');
      } else {
        setAnnotations((prev) => {
          const next = [...prev, ...added];
          commitAnnotations(next);
          return next;
        });
        showToast(`已自动打码 ${added.length} 处敏感信息（可撤销或点选删除）`);
      }
    } catch {
      showToast('敏感信息识别失败');
    } finally {
      setBusyMsg(null);
    }
  };

  const exportingRef = useRef(false);

  const handleExport = useCallback(
    async (mode: 'copy' | 'save_file' | 'overwrite') => {
      if (exportingRef.current) return;
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img) return;
      exportingRef.current = true;
      setBusyMsg(
        mode === 'overwrite'
          ? '正在覆盖原图并同步贴图...'
          : mode === 'copy'
            ? '正在另存并写入剪贴板...'
            : '正在保存 PNG...'
      );
      try {
        let dataUrl: string;
        if (isProxyActive) {
          const nativeImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const full = new Image();
            full.crossOrigin = 'anonymous';
            full.onload = () => resolve(full);
            full.onerror = () => reject(new Error('加载原图失败'));
            full.src = resolveImageSrc(item.textContent);
          });
          const offscreen = document.createElement('canvas');
          renderComposition(offscreen, nativeImg, style, annotations, null, null);
          dataUrl = offscreen.toDataURL('image/png');
        } else {
          // Render cleanly WITHOUT selection box before exporting PNG
          renderComposition(canvas, img, style, annotations, null, null);
          dataUrl = canvas.toDataURL('image/png');
          // Restore visual selection box immediately after capture
          renderComposition(canvas, img, style, annotations, null, selectedId);
        }
        await saveEditedImage(dataUrl, mode, item?.id);
        showToast(
          mode === 'overwrite'
            ? '已覆盖原图并同步更新桌面贴图！'
            : mode === 'copy'
              ? '已另存为新记录并复制到剪贴板！'
              : '已保存图片！'
        );
        if (mode === 'overwrite') {
          window.setTimeout(() => (onOverwriteDone ?? onCopiedDone)?.(), 180);
        } else if (mode === 'copy') {
          window.setTimeout(() => onCopiedDone?.(), 550);
        }
      } catch (err) {
        showToast(`导出失败：${String(err)}`);
      } finally {
        exportingRef.current = false;
        setBusyMsg(null);
      }
    },
    [showToast, style, annotations, selectedId, onOverwriteDone, onCopiedDone, item?.id, item?.textContent, isProxyActive]
  );

  // Keyboard shortcuts scoped to editor pane (stopPropagation prevents QuickLook conflicts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pendingTextPos) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedId) {
          setSelectedId(null);
        } else {
          onExitEdit();
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        e.stopPropagation();
        handleDeleteSelected();
      } else if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) {
        e.stopPropagation();
        setTool('none');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        void handleExport(item ? 'overwrite' : 'save_file');
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        e.stopPropagation();
        void handleExport('copy');
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [pendingTextPos, selectedId, handleDeleteSelected, handleUndo, handleRedo, handleExport, onExitEdit, item]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden select-none">
      {/* Compact Embedded Editor Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-slate-900/8 bg-slate-900/[0.02] px-3 dark:border-white/10 dark:bg-white/[0.02]">
        <button
          type="button"
          onClick={onExitEdit}
          className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回预览
        </button>

        {/* Compact Icon-First Annotation Tool Strip */}
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-900/8 bg-slate-900/[0.04] p-0.5 dark:border-white/10 dark:bg-white/[0.05]">
          {(
            [
              { id: 'none', icon: MousePointer2, label: '选择 / 移动标注 (V)' },
              { id: 'arrow', icon: ArrowUpRight, label: '箭头' },
              { id: 'rect', icon: Square, label: '方框' },
              { id: 'step', icon: Hash, label: '序号圆点 ①②③' },
              { id: 'text', icon: Type, label: '文字批注' },
              { id: 'mosaic', icon: EyeOff, label: '马赛克打码' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                title={t.label}
                onClick={() => setTool(t.id)}
                className={[
                  'flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                  tool === t.id
                    ? 'bg-blue-500 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/10',
                ].join(' ')}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}

          <span className="mx-0.5 h-4 w-px bg-slate-900/12 dark:bg-white/12" />

          <button
            type="button"
            title="一键智能识别并打码手机号/邮箱/链接/密钥"
            onClick={() => void handleAutoRedactSensitive()}
            className="flex items-center gap-1 rounded-lg bg-amber-500/12 px-2 py-1 text-[11px] font-semibold text-amber-600 transition-colors hover:bg-amber-500 hover:text-white dark:text-amber-400"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span className="hidden md:inline">智能打码</span>
          </button>

          <span className="mx-0.5 h-4 w-px bg-slate-900/12 dark:bg-white/12" />

          <button
            type="button"
            title="撤销 (Ctrl+Z)"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-900/8 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="重做 (Ctrl+Y)"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-900/8 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={selectedId ? '删除选中的标注 (Del)' : '清空全部标注'}
            disabled={annotations.length === 0}
            onClick={() => {
              if (selectedId) {
                handleDeleteSelected();
              } else {
                commitAnnotations([]);
              }
            }}
            className={[
              'rounded-lg p-1 transition-colors disabled:opacity-35',
              selectedId
                ? 'bg-red-500/15 text-red-500 hover:bg-red-500 hover:text-white'
                : 'text-slate-500 hover:bg-red-500/15 hover:text-red-500 dark:text-slate-300',
            ].join(' ')}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split Area: Canvas Preview + Compact Right Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Canvas Stage */}
        <div className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-slate-900/[0.05] p-4 dark:bg-black/50">
          {!item ? (
            <div className="text-xs text-slate-400">正在加载图片...</div>
          ) : (
            <canvas
              ref={canvasRef}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              onContextMenu={(e) => e.preventDefault()}
              className={[
                'max-h-full max-w-full rounded-lg shadow-2xl',
                tool === 'none' ? 'cursor-default' : 'cursor-crosshair',
              ].join(' ')}
            />
          )}

          {/* Inline Text Input Modal when placing a text annotation */}
          {pendingTextPos && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/35 backdrop-blur-[2px]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitTextAnnotation();
                }}
                className="w-72 rounded-2xl border border-white/15 bg-white p-3.5 shadow-2xl dark:bg-zinc-900"
              >
                <div className="mb-2 text-xs font-semibold">输入标注文字</div>
                <input
                  autoFocus
                  value={textInputVal}
                  onChange={(e) => setTextInputVal(e.target.value)}
                  placeholder="在此输入说明文字..."
                  className="mb-3 w-full rounded-xl border border-slate-900/12 bg-slate-900/[0.03] px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-white/15 dark:bg-white/6"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPendingTextPos(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/10"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-500 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-600"
                  >
                    确定
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Subtle Proxy Resolution Indicator */}
          {isProxyActive && nativeDims && (
            <div
              title={`${nativeDims.w} × ${nativeDims.h}`}
              className="pointer-events-none absolute top-3 left-3 rounded-full border border-white/15 bg-zinc-900/65 px-2.5 py-1 text-[10.5px] font-medium text-white/90 shadow-md backdrop-blur-xl"
            >
              代理预览 · 导出原图
            </div>
          )}

          {/* Status / Toast pill */}
          {(busyMsg || toast) && (
            <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-zinc-900/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              {busyMsg || toast}
            </div>
          )}
        </div>

        {/* Compact Right Inspector Sidebar (224px, Scrollable Options + Prominent Fixed Save Actions) */}
        <aside className="flex w-56 shrink-0 flex-col border-l border-slate-900/8 bg-white/75 text-xs dark:border-white/10 dark:bg-zinc-900/75">
          <div className="shelf-scroll-y min-h-0 flex-1 overflow-y-auto p-3">
          {/* Inspector Mode Tabs */}
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-900/[0.05] p-1 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setInspectorTab('annotate')}
              className={[
                'rounded-lg py-1 text-[11px] font-semibold transition-colors',
                inspectorTab === 'annotate'
                  ? 'bg-white text-slate-800 shadow-sm dark:bg-zinc-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400',
              ].join(' ')}
            >
              标注样式
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('background')}
              className={[
                'rounded-lg py-1 text-[11px] font-semibold transition-colors',
                inspectorTab === 'background'
                  ? 'bg-white text-slate-800 shadow-sm dark:bg-zinc-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400',
              ].join(' ')}
            >
              背景套壳
            </button>
          </div>

          {inspectorTab === 'annotate' ? (
            <div className="space-y-4">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">标注颜色</span>
                  <Eraser className="h-3.5 w-3.5 text-slate-400" />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {STROKE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setColor(c);
                        if (selectedId) {
                          commitAnnotations(
                            annotations.map((a) => (a.id === selectedId ? { ...a, color: c } : a))
                          );
                        }
                      }}
                      style={{ backgroundColor: c }}
                      className={[
                        'h-7 w-full rounded-lg border transition-transform hover:scale-105',
                        color === c
                          ? 'border-blue-500 ring-2 ring-blue-500/60'
                          : 'border-slate-900/15 dark:border-white/20',
                      ].join(' ')}
                    />
                  ))}
                </div>
              </section>

              <section className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">粗细 / 马赛克颗粒</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">{strokeWidth}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={10}
                  value={strokeWidth}
                  onChange={(e) => {
                    const nextW = Number(e.target.value);
                    setStrokeWidth(nextW);
                    if (selectedId) {
                      setAnnotations((prev) =>
                        prev.map((a) => (a.id === selectedId ? { ...a, strokeWidth: nextW } : a))
                      );
                    }
                  }}
                  className="w-full accent-blue-500"
                />
              </section>

              <div className="rounded-xl bg-blue-500/8 p-2.5 text-[10.5px] leading-relaxed text-blue-600 dark:text-blue-300">
                <kbd className="font-mono font-semibold">V</kbd> 选择/拖动标注 ·{' '}
                <kbd className="font-mono font-semibold">Del</kbd> 删除选中 ·{' '}
                <kbd className="font-mono font-semibold">右键</kbd> 快速选中标注
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Background Presets */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">背景预设</span>
                  <span className="text-[10px] text-slate-400">
                    {BG_PRESETS.find((p) => p.id === style.bgId)?.label}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {BG_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.label}
                      onClick={() => setStyle((s) => ({ ...s, bgId: p.id }))}
                      style={{
                        background:
                          p.id === 'none'
                            ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%) 50% / 10px 10px'
                            : p.css,
                      }}
                      className={[
                        'h-7 rounded-lg border transition-transform hover:scale-105',
                        style.bgId === p.id
                          ? 'border-blue-500 ring-2 ring-blue-500/50'
                          : 'border-slate-900/12 dark:border-white/15',
                      ].join(' ')}
                    />
                  ))}
                </div>
              </section>

              {style.bgId !== 'none' && (
                <section className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">画布比例</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['auto', '16:9', '4:3', '1:1'] as AspectPreset[]).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setStyle((s) => ({ ...s, aspect: a }))}
                        className={[
                          'rounded-lg py-1 text-[10.5px] font-medium transition-colors',
                          style.aspect === a
                            ? 'bg-blue-500 text-white'
                            : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {a === 'auto' ? '自适应' : a}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-2.5">
                {style.bgId !== 'none' && (
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">内边距</span>
                      <span className="font-mono text-slate-700 dark:text-slate-200">{style.padding}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={style.padding}
                      onChange={(e) => setStyle((s) => ({ ...s, padding: Number(e.target.value) }))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                )}

                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">圆角</span>
                    <span className="font-mono text-slate-700 dark:text-slate-200">{style.radius}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    value={style.radius}
                    onChange={(e) => setStyle((s) => ({ ...s, radius: Number(e.target.value) }))}
                    className="w-full accent-blue-500"
                  />
                </div>

                {style.bgId !== 'none' && (
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">立体阴影</span>
                      <span className="font-mono text-slate-700 dark:text-slate-200">{style.shadow}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={style.shadow}
                      onChange={(e) => setStyle((s) => ({ ...s, shadow: Number(e.target.value) }))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between rounded-xl bg-slate-900/[0.04] px-2.5 py-2 dark:bg-white/[0.05]">
                  <span className="font-medium text-slate-700 dark:text-slate-200">窗口装饰顶栏</span>
                  <input
                    type="checkbox"
                    checked={style.windowFrame}
                    onChange={(e) => setStyle((s) => ({ ...s, windowFrame: e.target.checked }))}
                    className="h-4 w-4 accent-blue-500"
                  />
                </label>
              </section>
            </div>
          )}
          </div>

          {/* Prominent Fixed Export & Save Footer */}
          <div className="shrink-0 space-y-1.5 border-t border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.02]">
            {item && (
              <button
                type="button"
                disabled={Boolean(busyMsg)}
                onClick={() => void handleExport('overwrite')}
                title="覆盖原图记录并实时同步所有桌面贴图，完成后自动关闭编辑窗口 (Ctrl+S)"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                覆盖原图 (Ctrl+S)
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => void handleExport('copy')}
              title="保留原图，另存新记录并复制成品到剪贴板"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-500 disabled:opacity-50"
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              另存并复制
            </button>
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => void handleExport('save_file')}
              title="单独保存为本地 PNG 文件"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 bg-white px-3 py-1.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/6 disabled:opacity-50 dark:border-white/12 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15"
            >
              <Download className="h-3.5 w-3.5" />
              保存为 PNG 文件
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
