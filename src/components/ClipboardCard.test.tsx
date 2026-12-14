import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ClipboardItem, Pinboard } from '../types';
import { ClipboardCard, type ClipboardCardVariant } from './ClipboardCard';

const samplePinboards: Pinboard[] = [
  { id: 1, name: 'Work', color: '#3b82f6', sortOrder: 0, itemCount: 1 },
];

function makeItem(overrides: Partial<ClipboardItem> = {}): ClipboardItem {
  return {
    id: 101,
    contentType: 'text',
    textContent: 'Hello unified card',
    alias: null,
    ocrText: null,
    previewTitle: null,
    metadataJson: null,
    sourceApp: 'VSCode',
    sourceColor: '#3b82f6',
    sourceIcon: null,
    charCount: 18,
    contentHash: 'hash-101',
    isFavorite: false,
    isSensitive: false,
    hasRichSnapshot: false,
    expiresAt: null,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    sortOrder: 0,
    pinboardIds: [1],
    ...overrides,
  };
}

const noop = () => {};

function renderVariant(
  variant: ClipboardCardVariant,
  item: ClipboardItem,
  opts: { selected?: boolean; searchQuery?: string } = {}
): string {
  return renderToStaticMarkup(
    <ClipboardCard
      item={item}
      index={0}
      variant={variant}
      cardWidth={252}
      colorMode="app"
      language="zh-CN"
      searchQuery={opts.searchQuery ?? ''}
      selected={opts.selected ?? false}
      multiSelected={false}
      inStackIndex={-1}
      pinboards={samplePinboards}
      isDragging={false}
      dropIndicator={null}
      canReorder={true}
      onSelect={noop}
      onPaste={noop}
      onQuickLook={noop}
      onDelete={noop}
      onToggleFavorite={noop}
      onTogglePinboard={noop}
      onToggleStack={noop}
      onDragStartCard={noop}
      onDragEndCard={noop}
      onDragOverCard={noop}
      onDragLeaveCard={noop}
      onDropOnCard={noop}
      onContextMenuCard={noop}
    />
  );
}

describe('ClipboardCard', () => {
  it('smoke-renders card, drawer, and row variants across content types without throwing', () => {
    const items: ClipboardItem[] = [
      makeItem({ contentType: 'text', textContent: 'Plain text note' }),
      makeItem({
        contentType: 'image',
        textContent: 'C:\\images\\shot.png',
        previewTitle: '800×600 · PNG',
        ocrText: 'Total invoice amount',
      }),
      makeItem({ contentType: 'color', textContent: '#FF5500' }),
      makeItem({ contentType: 'files', textContent: 'C:\\a.txt\nC:\\b.txt' }),
      makeItem({ contentType: 'text', isSensitive: true, textContent: 'sk-secret-token' }),
    ];

    for (const variant of ['card', 'drawer', 'row'] as const) {
      for (const item of items) {
        const html = renderVariant(variant, item, {
          selected: true,
          searchQuery: item.contentType === 'image' ? 'invoice' : '',
        });
        expect(html).toContain('role="option"');
        expect(html).toContain('aria-selected="true"');
        expect(html).toContain('Alt+1');
        if (item.isSensitive) {
          expect(html).not.toContain('sk-secret-token');
        }
      }
    }
  });

  it('masks sensitive image thumbnails in row variant and protects card user content', () => {
    const sensitiveImg = makeItem({
      contentType: 'image',
      isSensitive: true,
      textContent: 'C:\\images\\secret.png',
    });
    const rowHtml = renderVariant('row', sensitiveImg);
    expect(rowHtml).not.toContain('<img');
    expect(rowHtml).not.toContain('secret.png');

    for (const item of [
      makeItem({ contentType: 'code', textContent: 'const x = 1;' }),
      makeItem({ contentType: 'link', textContent: 'https://example.com', previewTitle: 'Example' }),
      makeItem({ contentType: 'files', textContent: 'C:\\docs\\spec.md' }),
    ]) {
      const cardHtml = renderVariant('card', item);
      expect(cardHtml).toContain('data-user-content="1"');
    }
  });
});
