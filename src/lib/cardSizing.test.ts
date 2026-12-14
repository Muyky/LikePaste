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

  it('locks primary card size but never blocks Ctrl+Shift+Wheel panel width adjustment', () => {
    const lockedSettings = { ...DEFAULT_APP_SETTINGS, cardWidthLocked: true };

    expect(computeWheelSizingUpdate(lockedSettings, 'bottom', 1, false)).toEqual({ kind: 'locked' });
    expect(computeWheelSizingUpdate(lockedSettings, 'side-left', -1, false)).toEqual({
      kind: 'locked',
    });
    expect(computeWheelSizingUpdate(lockedSettings, 'cursor-popover', 1, false)).toEqual({
      kind: 'locked',
    });

    const drawerWidth = computeWheelSizingUpdate(lockedSettings, 'side-left', 1, true);
    expect(drawerWidth && drawerWidth.kind === 'updated' && drawerWidth.nextSettings.sideDrawerWidth).toBe(
      412
    );
    expect(drawerWidth && drawerWidth.kind === 'updated' && drawerWidth.resizeTarget).toBe(
      'sideDrawer'
    );

    const popoverWidth = computeWheelSizingUpdate(lockedSettings, 'cursor-popover', -1, true);
    expect(popoverWidth && popoverWidth.kind === 'updated' && popoverWidth.nextSettings.popoverWidth).toBe(
      324
    );
    expect(popoverWidth && popoverWidth.kind === 'updated' && popoverWidth.resizeTarget).toBe(
      'popover'
    );

    const spotlightCol = computeWheelSizingUpdate(lockedSettings, 'center-spotlight', 1, true);
    expect(spotlightCol && spotlightCol.kind === 'updated' && spotlightCol.nextSettings.cardWidth).toBe(
      264
    );

    expect(computeWheelSizingUpdate(lockedSettings, 'bottom', 1, true)).toBeNull();
  });
});
