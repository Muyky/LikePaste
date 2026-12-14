import type { AppSettings } from '../types';

export interface ResolvedFeatureFlags {
  imageEditor: boolean;
  qrCode: boolean;
  pasteStack: boolean;
  scratchpad: boolean;
  newCard: boolean;
  similarImageSearch: boolean;
  smartRules: boolean;
  pinCards: boolean;
  stats: boolean;
  ocr: boolean;
  autoOcr: boolean;
  markdownPreview: boolean;
  wysiwygMarkdown: boolean;
  smartAction: boolean;
  imageQuickAccess: boolean;
}

export function resolveFeatureFlags(settings: Partial<AppSettings>): ResolvedFeatureFlags {
  return {
    imageEditor: settings.imageEditorEnabled === true,
    qrCode: settings.qrCodeEnabled === true,
    pasteStack: settings.pasteStackEnabled === true,
    scratchpad: settings.scratchpadEnabled === true,
    newCard: settings.newCardEnabled === true,
    similarImageSearch: settings.similarImageSearchEnabled === true,
    smartRules: settings.smartRulesEnabled === true,
    pinCards: settings.pinCardsEnabled !== false,
    stats: settings.statsEnabled === true,
    ocr: settings.ocrEnabled !== false,
    autoOcr: settings.ocrEnabled !== false && settings.autoOcrEnabled === true,
    markdownPreview: settings.markdownPreviewEnabled !== false,
    wysiwygMarkdown: settings.wysiwygMarkdownEnabled === true,
    smartAction: settings.smartActionEnabled === true,
    imageQuickAccess: settings.imageQuickAccessEnabled === true,
  };
}

export type FeatureFlagSettingsPatch = Pick<
  AppSettings,
  | 'imageEditorEnabled'
  | 'qrCodeEnabled'
  | 'pasteStackEnabled'
  | 'scratchpadEnabled'
  | 'newCardEnabled'
  | 'similarImageSearchEnabled'
  | 'smartRulesEnabled'
  | 'pinCardsEnabled'
  | 'statsEnabled'
  | 'ocrEnabled'
  | 'autoOcrEnabled'
  | 'markdownPreviewEnabled'
  | 'wysiwygMarkdownEnabled'
  | 'smartActionEnabled'
  | 'imageQuickAccessEnabled'
>;

export const MINIMAL_FEATURE_PRESET: FeatureFlagSettingsPatch = {
  imageEditorEnabled: false,
  qrCodeEnabled: false,
  pasteStackEnabled: false,
  scratchpadEnabled: false,
  newCardEnabled: false,
  similarImageSearchEnabled: false,
  smartRulesEnabled: false,
  pinCardsEnabled: true,
  statsEnabled: false,
  ocrEnabled: true,
  autoOcrEnabled: false,
  markdownPreviewEnabled: true,
  wysiwygMarkdownEnabled: false,
  smartActionEnabled: false,
  imageQuickAccessEnabled: false,
};

export const FULL_FEATURE_PRESET: FeatureFlagSettingsPatch = {
  imageEditorEnabled: true,
  qrCodeEnabled: true,
  pasteStackEnabled: true,
  scratchpadEnabled: true,
  newCardEnabled: true,
  similarImageSearchEnabled: true,
  smartRulesEnabled: true,
  pinCardsEnabled: true,
  statsEnabled: true,
  ocrEnabled: true,
  autoOcrEnabled: true,
  markdownPreviewEnabled: true,
  wysiwygMarkdownEnabled: true,
  smartActionEnabled: true,
  imageQuickAccessEnabled: true,
};
