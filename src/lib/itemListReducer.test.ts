import { describe, expect, it } from 'vitest';
import type { ClipboardItem } from '../types';
import {
  applyItemCreated,
  applyItemDeleted,
  applyItemUpdated,
  type ListFilterContext,
} from './itemListReducer';

function makeItem(overrides: Partial<ClipboardItem> & { id: number }): ClipboardItem {
  return {
    contentType: 'text',
    textContent: `item-${overrides.id}`,
    alias: null,
    ocrText: null,
    previewTitle: null,
    metadataJson: null,
    sourceApp: 'TestApp',
    sourceColor: '#3b82f6',
    sourceIcon: null,
    charCount: 6,
    contentHash: `hash-${overrides.id}`,
    isFavorite: false,
    isSensitive: false,
    hasRichSnapshot: false,
    expiresAt: null,
    createdAt: 1000 + overrides.id,
    updatedAt: 1000 + overrides.id,
    sortOrder: 0,
    pinboardIds: [],
    ...overrides,
  };
}

const baseCtx: ListFilterContext = {
  query: '',
  activeType: 'all',
  activePinboardId: null,
  isSimilarMode: false,
  pageSize: 40,
};

describe('itemListReducer', () => {
  it('prepends and deduplicates newly created items when unfiltered', () => {
    const initial = [makeItem({ id: 2 }), makeItem({ id: 1 })];
    const created = makeItem({ id: 3 });
    const res = applyItemCreated(initial, created, baseCtx);
    expect(res.inserted).toBe(true);
    expect(res.items.map((i) => i.id)).toEqual([3, 2, 1]);

    const reMoved = applyItemCreated(res.items, makeItem({ id: 1, updatedAt: 9999 }), baseCtx);
    expect(reMoved.inserted).toBe(true);
    expect(reMoved.items.map((i) => i.id)).toEqual([1, 3, 2]);

    // When all existing items are favorites, a new non-favorite item goes after all favorites
    const allFavs = [
      makeItem({ id: 10, isFavorite: true }),
      makeItem({ id: 11, isFavorite: true }),
    ];
    const nonFavNew = applyItemCreated(allFavs, makeItem({ id: 12, isFavorite: false }), baseCtx);
    expect(nonFavNew.inserted).toBe(true);
    expect(nonFavNew.items.map((i) => i.id)).toEqual([10, 11, 12]);
  });

  it('does not insert new items when search query or mismatched filter is active', () => {
    const initial = [makeItem({ id: 1 })];
    expect(applyItemCreated(initial, makeItem({ id: 2 }), { ...baseCtx, query: 'foo' }).inserted).toBe(false);
    expect(
      applyItemCreated(initial, makeItem({ id: 2, contentType: 'text' }), {
        ...baseCtx,
        activeType: 'image',
      }).inserted
    ).toBe(false);
    expect(
      applyItemCreated(initial, makeItem({ id: 2, pinboardIds: [1] }), {
        ...baseCtx,
        activePinboardId: 2,
      }).inserted
    ).toBe(false);
    expect(
      applyItemCreated(initial, makeItem({ id: 2, pinboardIds: [2] }), {
        ...baseCtx,
        activePinboardId: 2,
      }).inserted
    ).toBe(true);
  });

  it('updates items in-place, deduplicates optimistic updates, and never inserts unknown IDs', () => {
    const item1 = makeItem({ id: 1, alias: 'old', updatedAt: 2000 });
    const item2 = makeItem({ id: 2 });
    const list = [item1, item2];

    // Identical optimistic broadcast is a no-op (keeps exact array reference)
    const noop = applyItemUpdated(list, { ...item1 }, ['alias'], { ...baseCtx, query: 'old' });
    expect(noop.changedInPlace).toBe(false);
    expect(noop.needsRefresh).toBe(false);
    expect(noop.items).toBe(list);

    // Real update patches in-place without reordering even under search, and flags needsRefresh for searchable fields
    const updated = { ...item1, alias: 'new', updatedAt: 2001 };
    const patched = applyItemUpdated(list, updated, ['alias'], { ...baseCtx, query: 'old' });
    expect(patched.changedInPlace).toBe(true);
    expect(patched.needsRefresh).toBe(true);
    expect(patched.items[0].alias).toBe('new');
    expect(patched.items.map((i) => i.id)).toEqual([1, 2]);

    // Missing ID under search with searchable change flags needsRefresh without inserting
    const missingSearch = applyItemUpdated(list, makeItem({ id: 99 }), ['ocr'], {
      ...baseCtx,
      query: 'old',
    });
    expect(missingSearch.changedInPlace).toBe(false);
    expect(missingSearch.needsRefresh).toBe(true);
    expect(missingSearch.items).toBe(list);
  });

  it('handles filter membership, recopy/favorite ordering, and missing matching items on update', () => {
    const fav1 = makeItem({ id: 1, isFavorite: true });
    const normal2 = makeItem({ id: 2, isFavorite: false });
    const normal3 = makeItem({ id: 3, isFavorite: false, pinboardIds: [5] });

    // Unfavoriting under favorite filter removes locally
    const unfav = applyItemUpdated([fav1], { ...fav1, isFavorite: false, updatedAt: 2000 }, ['favorite'], {
      ...baseCtx,
      activeType: 'favorite',
    });
    expect(unfav.changedInPlace).toBe(true);
    expect(unfav.items).toEqual([]);
    expect(unfav.needsRefresh).toBe(false);

    // Removing pinboard under pinboard filter removes locally
    const unboard = applyItemUpdated([normal3], { ...normal3, pinboardIds: [], updatedAt: 2000 }, ['pinboard'], {
      ...baseCtx,
      activePinboardId: 5,
    });
    expect(unboard.changedInPlace).toBe(true);
    expect(unboard.items).toEqual([]);

    // Recopying a non-favorite item moves it right after favorites
    const recopy = applyItemUpdated(
      [fav1, normal2, normal3],
      { ...normal3, updatedAt: 5000 },
      ['recopy'],
      baseCtx
    );
    expect(recopy.changedInPlace).toBe(true);
    expect(recopy.items.map((i) => i.id)).toEqual([1, 3, 2]);

    // Missing item gaining matching pinboard triggers refresh
    const missingPin = applyItemUpdated([normal3], makeItem({ id: 99, pinboardIds: [5] }), ['pinboard'], {
      ...baseCtx,
      activePinboardId: 5,
    });
    expect(missingPin.changedInPlace).toBe(false);
    expect(missingPin.needsRefresh).toBe(true);

    // Toggling favorite or recopying while search query is active flags needsRefresh for ordering calibration
    const favSearch = applyItemUpdated(
      [normal2],
      { ...normal2, isFavorite: true, updatedAt: 6000 },
      ['favorite'],
      { ...baseCtx, query: 'item' }
    );
    expect(favSearch.changedInPlace).toBe(true);
    expect(favSearch.needsRefresh).toBe(true);

    const recopySearch = applyItemUpdated(
      [normal2],
      { ...normal2, updatedAt: 7000 },
      ['recopy'],
      { ...baseCtx, query: 'item' }
    );
    expect(recopySearch.changedInPlace).toBe(true);
    expect(recopySearch.needsRefresh).toBe(true);
  });

  it('removes batch-deleted IDs, shifts selectedIndex for items before selection, and ignores off-page IDs', () => {
    const list = [makeItem({ id: 10 }), makeItem({ id: 20 }), makeItem({ id: 30 })];
    // Deleting item before selectedIndex (1 -> 0) keeps item 20 selected
    const beforeShift = applyItemDeleted(list, [10], 1);
    expect(beforeShift.removedCount).toBe(1);
    expect(beforeShift.items.map((i) => i.id)).toEqual([20, 30]);
    expect(beforeShift.selectedIndex).toBe(0);

    // Deleting an ID not on the current page is a no-op
    const offPage = applyItemDeleted(list, [999], 2);
    expect(offPage.removedCount).toBe(0);
    expect(offPage.items).toBe(list);
    expect(offPage.selectedIndex).toBe(2);

    const res = applyItemDeleted(list, [20, 30], 2);
    expect(res.removedCount).toBe(2);
    expect(res.items.map((i) => i.id)).toEqual([10]);
    expect(res.selectedIndex).toBe(0);

    const empty = applyItemDeleted(res.items, [10], 0);
    expect(empty.items).toEqual([]);
    expect(empty.selectedIndex).toBe(0);
  });
});
