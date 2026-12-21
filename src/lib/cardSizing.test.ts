import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_SETTINGS } from './defaultSettings';
import {
  clampCardWidth,
  clampDrawerCardHeight,
  clampListRowHeight,
  clampSpotlightListWidth,
  computeWheelSizingUpdate,
  normalizeSizingSettings,
} from './cardSizing';

describe('cardSizing', () => {
  it('clamps and migrates legacy or out-of-range sizing settings with unified 252 default', () => {
    expect(clampCardWidth(undefined)).toBe(252);
    expect(clampSpotlightListWidth(undefined)).toBe(252);
    expect(clampDrawerCardHeight(undefined)).toBe(112);
    expect(clampListRowHeight(undefined)).toBe(54);

    const migrated = normalizeSizingSettings({
      ...DEFAULT_APP_SETTINGS,
      cardWidth: 999,
      drawerCardHeight: 40,
      listRowHeight: 120,
      sideDrawerWidth: 100,
      popoverWidth: 900,
      popoverHeight: 150,
    });

    expect(migrated.cardWidth).toBe(420);
    expect(migrated.drawerCardHeight).toBe(80);
    expect(migrated.listRowHeight).toBe(84);
    expect(migrated.sideDrawerWidth).toBe(320);
    expect(migrated.popoverWidth).toBe(620);
    expect(migrated.popoverHeight).toBe(300);
  });

  it('adjusts primary card dimension per layout on Ctrl+Wheel', () => {
    const bottom = computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'bottom', 1, false);
    expect(bottom && bottom.kind === 'updated' && bottom.nextSettings.cardWidth).toBe(264);
    expect(bottom && bottom.kind === 'updated' && bottom.label).toBe('卡片宽度');

    const drawer = computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'side-right', 1, false);
    expect(drawer && drawer.kind === 'updated' && drawer.nextSettings.drawerCardHeight).toBe(122);
    expect(drawer && drawer.kind === 'updated' && drawer.label).toBe('抽屉卡片高度');

    const spotlight = computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'center-spotlight', -1, false);
    expect(spotlight && spotlight.kind === 'updated' && spotlight.nextSettings.listRowHeight).toBe(50);
    expect(spotlight && spotlight.kind === 'updated' && spotlight.label).toBe('列表卡片高度');

    const popover = computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'cursor-popover', 1, false);
    expect(popover && popover.kind === 'updated' && popover.nextSettings.listRowHeight).toBe(58);
  });

  it('locks both Ctrl+Wheel and Ctrl+Shift+Wheel across all layouts when cardWidthLocked is true', () => {
    const lockedSettings = { ...DEFAULT_APP_SETTINGS, cardWidthLocked: true };

    expect(computeWheelSizingUpdate(lockedSettings, 'bottom', 1, false)).toEqual({ kind: 'locked' });
    expect(computeWheelSizingUpdate(lockedSettings, 'side-left', -1, false)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'cursor-popover', 1, false)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'center-spotlight', 1, false)).toEqual({
      kind: 'locked',
    });

    expect(computeWheelSizingUpdate(lockedSettings, 'side-left', 1, true)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'cursor-popover', -1, true)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'center-spotlight', 1, true)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'bottom', 1, true)).toEqual({
      kind: 'locked',
    });

    const unlockedDrawer = computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'side-left', 1, true);
    expect(
      unlockedDrawer && unlockedDrawer.kind === 'updated' && unlockedDrawer.nextSettings.sideDrawerWidth
    ).toBe(412);
    expect(
      unlockedDrawer && unlockedDrawer.kind === 'updated' && unlockedDrawer.resizeTarget
    ).toBe('sideDrawer');

    const unlockedPopover = computeWheelSizingUpdate(
      DEFAULT_APP_SETTINGS,
      'cursor-popover',
      -1,
      true
    );
    expect(
      unlockedPopover && unlockedPopover.kind === 'updated' && unlockedPopover.nextSettings.popoverWidth
    ).toBe(324);
    expect(
      unlockedPopover && unlockedPopover.kind === 'updated' && unlockedPopover.resizeTarget
    ).toBe('popover');

    const unlockedSpotlight = computeWheelSizingUpdate(
      DEFAULT_APP_SETTINGS,
      'center-spotlight',
      1,
      true
    );
    expect(
      unlockedSpotlight && unlockedSpotlight.kind === 'updated' && unlockedSpotlight.nextSettings.cardWidth
    ).toBe(264);

    expect(computeWheelSizingUpdate(DEFAULT_APP_SETTINGS, 'bottom', 1, true)).toBeNull();
  });
});
