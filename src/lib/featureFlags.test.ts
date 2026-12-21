import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_SETTINGS } from './defaultSettings';
import {
  FULL_FEATURE_PRESET,
  MINIMAL_FEATURE_PRESET,
  resolveFeatureFlags,
} from './featureFlags';

describe('featureFlags', () => {
  it('resolves lightweight defaults for new installs', () => {
    const flags = resolveFeatureFlags(DEFAULT_APP_SETTINGS);
    expect(flags).toEqual({
      imageEditor: false,
      qrCode: false,
      pasteStack: false,
      scratchpad: false,
      newCard: false,
      similarImageSearch: false,
      smartRules: false,
      pinCards: true,
      stats: false,
      ocr: true,
      autoOcr: false,
      markdownPreview: true,
      wysiwygMarkdown: true,
      smartAction: true,
      imageQuickAccess: true,
    });
  });

  it('disables wysiwygMarkdown automatically when markdownPreviewEnabled is false', () => {
    const flags = resolveFeatureFlags({
      ...DEFAULT_APP_SETTINGS,
      markdownPreviewEnabled: false,
      wysiwygMarkdownEnabled: true,
    });
    expect(flags.markdownPreview).toBe(false);
    expect(flags.wysiwygMarkdown).toBe(false);
  });

  it('disables autoOcr automatically when ocrEnabled is false', () => {
    const flags = resolveFeatureFlags({
      ...DEFAULT_APP_SETTINGS,
      ocrEnabled: false,
      autoOcrEnabled: true,
    });
    expect(flags.ocr).toBe(false);
    expect(flags.autoOcr).toBe(false);
  });

  it('supports switching between minimal and full feature presets', () => {
    const minimal = resolveFeatureFlags({ ...DEFAULT_APP_SETTINGS, ...MINIMAL_FEATURE_PRESET });
    expect(minimal.imageEditor).toBe(false);
    expect(minimal.pinCards).toBe(true);

    const full = resolveFeatureFlags({ ...DEFAULT_APP_SETTINGS, ...FULL_FEATURE_PRESET });
    expect(full.imageEditor).toBe(true);
    expect(full.qrCode).toBe(true);
    expect(full.pasteStack).toBe(true);
    expect(full.autoOcr).toBe(true);
    expect(full.wysiwygMarkdown).toBe(true);
    expect(full.smartAction).toBe(true);
    expect(full.imageQuickAccess).toBe(true);
  });
});
