import type { AppSettings, LayoutMode } from '../types';

export const CARD_WIDTH_RANGE = { min: 180, max: 420, default: 252 } as const;
export const DRAWER_CARD_HEIGHT_RANGE = { min: 80, max: 220, default: 112 } as const;
export const LIST_ROW_HEIGHT_RANGE = { min: 44, max: 84, default: 54 } as const;
export const SIDE_DRAWER_WIDTH_RANGE = { min: 320, max: 520, default: 396 } as const;
export const POPOVER_WIDTH_RANGE = { min: 280, max: 620, default: 340 } as const;
export const POPOVER_HEIGHT_RANGE = { min: 300, max: 780, default: 420 } as const;
export const SPOTLIGHT_LIST_WIDTH_RANGE = { min: 220, max: 420, default: 252 } as const;

function clampInt(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function clampCardWidth(val?: number): number {
  return clampInt(val, CARD_WIDTH_RANGE.min, CARD_WIDTH_RANGE.max, CARD_WIDTH_RANGE.default);
}

export function clampDrawerCardHeight(val?: number): number {
  return clampInt(
    val,
    DRAWER_CARD_HEIGHT_RANGE.min,
    DRAWER_CARD_HEIGHT_RANGE.max,
    DRAWER_CARD_HEIGHT_RANGE.default
  );
}

export function clampListRowHeight(val?: number): number {
  return clampInt(
    val,
    LIST_ROW_HEIGHT_RANGE.min,
    LIST_ROW_HEIGHT_RANGE.max,
    LIST_ROW_HEIGHT_RANGE.default
  );
}

export function clampSideDrawerWidth(val?: number): number {
  return clampInt(
    val,
    SIDE_DRAWER_WIDTH_RANGE.min,
    SIDE_DRAWER_WIDTH_RANGE.max,
    SIDE_DRAWER_WIDTH_RANGE.default
  );
}

export function clampPopoverWidth(val?: number): number {
  return clampInt(
    val,
    POPOVER_WIDTH_RANGE.min,
    POPOVER_WIDTH_RANGE.max,
    POPOVER_WIDTH_RANGE.default
  );
}

export function clampPopoverHeight(val?: number): number {
  return clampInt(
    val,
    POPOVER_HEIGHT_RANGE.min,
    POPOVER_HEIGHT_RANGE.max,
    POPOVER_HEIGHT_RANGE.default
  );
}

export function clampSpotlightListWidth(val?: number): number {
  return clampInt(
    val,
    SPOTLIGHT_LIST_WIDTH_RANGE.min,
    SPOTLIGHT_LIST_WIDTH_RANGE.max,
    SPOTLIGHT_LIST_WIDTH_RANGE.default
  );
}

export function normalizeSizingSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    cardWidth: clampCardWidth(settings.cardWidth),
    drawerCardHeight: clampDrawerCardHeight(settings.drawerCardHeight),
    listRowHeight: clampListRowHeight(settings.listRowHeight),
    sideDrawerWidth: clampSideDrawerWidth(settings.sideDrawerWidth),
    popoverWidth: clampPopoverWidth(settings.popoverWidth),
    popoverHeight: clampPopoverHeight(settings.popoverHeight),
  };
}

export type WheelSizingResult =
  | { kind: 'locked' }
  | {
      kind: 'updated';
      nextSettings: AppSettings;
      label: string;
      value: number;
      resizeTarget?: 'sideDrawer' | 'popover';
    }
  | null;

/**
 * Computes the next sizing state for Ctrl+Wheel (primary card dimension per layout)
 * and Ctrl+Shift+Wheel (panel / list column width, never blocked by cardWidthLocked).
 */
export function computeWheelSizingUpdate(
  base: AppSettings,
  layoutMode: LayoutMode,
  dir: 1 | -1,
  shiftKey: boolean
): WheelSizingResult {
  if (shiftKey) {
    if (layoutMode === 'side-left' || layoutMode === 'side-right') {
      const cur = clampSideDrawerWidth(base.sideDrawerWidth);
      const next = clampSideDrawerWidth(cur + dir * 16);
      if (next === cur) return null;
      return {
        kind: 'updated',
        nextSettings: { ...base, sideDrawerWidth: next },
        label: '侧边抽屉宽度',
        value: next,
        resizeTarget: 'sideDrawer',
      };
    }
    if (layoutMode === 'cursor-popover') {
      const cur = clampPopoverWidth(base.popoverWidth);
      const next = clampPopoverWidth(cur + dir * 16);
      if (next === cur) return null;
      return {
        kind: 'updated',
        nextSettings: { ...base, popoverWidth: next },
        label: '就近浮窗宽度',
        value: next,
        resizeTarget: 'popover',
      };
    }
    if (layoutMode === 'center-spotlight') {
      const cur = clampSpotlightListWidth(base.cardWidth);
      const next = clampSpotlightListWidth(cur + dir * 12);
      if (next === cur) return null;
      return {
        kind: 'updated',
        nextSettings: { ...base, cardWidth: next },
        label: '左侧列表宽度',
        value: next,
      };
    }
    return null;
  }

  if (base.cardWidthLocked) {
    return { kind: 'locked' };
  }

  if (layoutMode === 'side-left' || layoutMode === 'side-right') {
    const cur = clampDrawerCardHeight(base.drawerCardHeight);
    const next = clampDrawerCardHeight(cur + dir * 10);
    if (next === cur) return null;
    return {
      kind: 'updated',
      nextSettings: { ...base, drawerCardHeight: next },
      label: '抽屉卡片高度',
      value: next,
    };
  }

  if (layoutMode === 'center-spotlight' || layoutMode === 'cursor-popover') {
    const cur = clampListRowHeight(base.listRowHeight);
    const next = clampListRowHeight(cur + dir * 4);
    if (next === cur) return null;
    return {
      kind: 'updated',
      nextSettings: { ...base, listRowHeight: next },
      label: '列表卡片高度',
      value: next,
    };
  }

  const cur = clampCardWidth(base.cardWidth);
  const next = clampCardWidth(cur + dir * 12);
  if (next === cur) return null;
  return {
    kind: 'updated',
    nextSettings: { ...base, cardWidth: next },
    label: '卡片宽度',
    value: next,
  };
}
