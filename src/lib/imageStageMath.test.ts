import { describe, expect, it } from 'vitest';
import {
  clampPan,
  computeActualPercent,
  computeFitSize,
  computeZoomToPoint,
} from './imageStageMath';

describe('imageStageMath', () => {
  it('computes uniform contain fit sizes and handles zero dimensions', () => {
    expect(computeFitSize({ w: 800, h: 600 }, { w: 1600, h: 800 })).toEqual({ w: 800, h: 400 });
    expect(computeFitSize({ w: 800, h: 600 }, { w: 600, h: 1200 })).toEqual({ w: 300, h: 600 });
    expect(computeFitSize({ w: 0, h: 600 }, { w: 100, h: 100 })).toEqual({ w: 0, h: 0 });
    expect(computeFitSize({ w: 800, h: 600 }, { w: 0, h: 100 })).toEqual({ w: 0, h: 0 });
  });

  it('clamps pan to overflow bounds and resets when zoom <= 1.01', () => {
    const box = { w: 400, h: 300 };
    const rendered = { w: 400, h: 200 };

    expect(clampPan({ x: 120, y: -80 }, 1, rendered, box)).toEqual({ x: 0, y: 0 });

    // At 2x: scaled is 800x400 -> maxX = (800-400)/2 = 200, maxY = (400-300)/2 = 50
    expect(clampPan({ x: 350, y: -120 }, 2, rendered, box)).toEqual({ x: 200, y: -50 });

    // At 1.2x: scaled height 240 <= box 300 -> maxY = 0
    expect(clampPan({ x: 30, y: 40 }, 1.2, rendered, box)).toEqual({ x: 30, y: 0 });
  });

  it('preserves cursor anchor on zoom and clamps max zoom to 8', () => {
    const box = { w: 400, h: 300 };
    const rendered = { w: 400, h: 300 };

    // Zooming 1 -> 2 around cursor (50, -30) shifts pan by (-50, 30)
    const z1 = computeZoomToPoint({
      prevZoom: 1,
      prevPan: { x: 0, y: 0 },
      nextZoom: 2,
      rendered,
      box,
      cursorOffset: { x: 50, y: -30 },
    });
    expect(z1.zoom).toBe(2);
    expect(z1.pan).toEqual({ x: -50, y: 30 });

    // Zooming back <= 1.01 resets pan to origin
    const zReset = computeZoomToPoint({
      prevZoom: 2,
      prevPan: { x: -50, y: 30 },
      nextZoom: 0.9,
      rendered,
      box,
    });
    expect(zReset).toEqual({ zoom: 1, pan: { x: 0, y: 0 } });

    // Clamps upper bound to 8
    const zMax = computeZoomToPoint({
      prevZoom: 4,
      prevPan: { x: 0, y: 0 },
      nextZoom: 12,
      rendered,
      box,
    });
    expect(zMax.zoom).toBe(8);
  });

  it('computes accurate native pixel percentage with fallback', () => {
    expect(computeActualPercent(400, 1600, 1)).toBe(25);
    expect(computeActualPercent(400, 1600, 4)).toBe(100);
    expect(computeActualPercent(0, 1600, 1.5)).toBe(150);
    expect(computeActualPercent(400, 0, 2)).toBe(200);
  });
});
