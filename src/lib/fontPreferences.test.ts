import { describe, expect, it } from 'vitest';
import {
  buildFontStack,
  computeFontScaleMetrics,
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_UI_FONT_STACK,
} from './fontPreferences';

describe('fontPreferences', () => {
  it('sanitizes quotes and semicolons in buildFontStack', () => {
    expect(buildFontStack('', DEFAULT_UI_FONT_STACK)).toBe(DEFAULT_UI_FONT_STACK);
    expect(buildFontStack('Noto" Sans; SC', DEFAULT_CODE_FONT_STACK)).toBe(
      `"Noto Sans SC", ${DEFAULT_CODE_FONT_STACK}`
    );
  });

  it('clamps font sizes more conservatively on compact displays', () => {
    const compact = computeFontScaleMetrics(18, 1366, 768);
    const large = computeFontScaleMetrics(18, 2560, 1440);
    expect(compact.uiScale).toBe(1.1);
    expect(large.uiScale).toBe(1.16);
    expect(compact.cardTextSize).toBe(15.5);
    expect(large.cardTextSize).toBe(17);
  });

  it('keeps standard metrics at 13px default', () => {
    const std = computeFontScaleMetrics(13, 1920, 1080);
    expect(std.baseSize).toBe(13);
    expect(std.uiScale).toBe(1);
    expect(std.cardTextSize).toBe(12.5);
    expect(std.cardCodeSize).toBe(11.5);
    expect(std.qlTextSize).toBe(13.5);
  });
});
