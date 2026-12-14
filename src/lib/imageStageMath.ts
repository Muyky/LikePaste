export interface Size {
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export function computeFitSize(box: Size, natural: Size): Size {
  if (box.w <= 0 || box.h <= 0 || natural.w <= 0 || natural.h <= 0) {
    return { w: 0, h: 0 };
  }
  const ratio = Math.min(box.w / natural.w, box.h / natural.h);
  return {
    w: Math.max(1, Math.floor(natural.w * ratio)),
    h: Math.max(1, Math.floor(natural.h * ratio)),
  };
}

export function clampPan(pan: Point, zoom: number, rendered: Size, box: Size): Point {
  if (zoom <= 1.01) {
    return { x: 0, y: 0 };
  }
  if (rendered.w <= 0 || rendered.h <= 0 || box.w <= 0 || box.h <= 0) {
    return pan;
  }
  const maxX = Math.max(0, (rendered.w * zoom - box.w) / 2);
  const maxY = Math.max(0, (rendered.h * zoom - box.h) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, pan.x)),
    y: Math.max(-maxY, Math.min(maxY, pan.y)),
  };
}

export function computeZoomToPoint(params: {
  prevZoom: number;
  prevPan: Point;
  nextZoom: number;
  rendered: Size;
  box: Size;
  cursorOffset?: Point;
}): { zoom: number; pan: Point } {
  const clamped = Math.max(0.5, Math.min(8, params.nextZoom));
  if (clamped <= 1.01) {
    return { zoom: 1, pan: { x: 0, y: 0 } };
  }
  const safePrevZoom = params.prevZoom > 0 ? params.prevZoom : 1;
  const k = clamped / safePrevZoom;
  const rawPan: Point = params.cursorOffset
    ? {
        x: params.cursorOffset.x - (params.cursorOffset.x - params.prevPan.x) * k,
        y: params.cursorOffset.y - (params.cursorOffset.y - params.prevPan.y) * k,
      }
    : {
        x: params.prevPan.x * k,
        y: params.prevPan.y * k,
      };
  return {
    zoom: clamped,
    pan: clampPan(rawPan, clamped, params.rendered, params.box),
  };
}

export function computeActualPercent(renderedW: number, naturalW: number, zoom: number): number {
  if (naturalW <= 0 || renderedW <= 0) {
    return Math.round(zoom * 100);
  }
  return Math.max(1, Math.round(((renderedW * zoom) / naturalW) * 100));
}
