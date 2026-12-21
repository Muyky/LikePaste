import type { ClipboardItem } from '../types';

export interface ListFilterContext {
  query: string;
  activeType: string;
  activePinboardId: number | null;
  isSimilarMode: boolean;
  hasExtraImageFilter?: boolean;
  pageSize: number;
}

export function applyItemCreated(
  items: ClipboardItem[],
  created: ClipboardItem,
  ctx: ListFilterContext
): { items: ClipboardItem[]; inserted: boolean } {
  if (ctx.isSimilarMode || ctx.query.trim().length > 0 || ctx.hasExtraImageFilter) {
    return { items, inserted: false };
  }
  if (ctx.activeType !== 'all') {
    if (ctx.activeType === 'favorite' ? !created.isFavorite : created.contentType !== ctx.activeType) {
      return { items, inserted: false };
    }
  }
  if (ctx.activePinboardId !== null && !created.pinboardIds.includes(ctx.activePinboardId)) {
    return { items, inserted: false };
  }
  const deduped = items.filter((it) => it.id !== created.id);
  if (created.isFavorite) {
    return { items: [created, ...deduped], inserted: true };
  }
  const firstNonFav = deduped.findIndex((it) => !it.isFavorite);
  if (firstNonFav === -1) {
    return { items: [...deduped, created], inserted: true };
  }
  if (firstNonFav === 0) {
    return { items: [created, ...deduped], inserted: true };
  }
  return {
    items: [...deduped.slice(0, firstNonFav), created, ...deduped.slice(firstNonFav)],
    inserted: true,
  };
}

export function matchesNonQueryFilter(item: ClipboardItem, ctx: ListFilterContext): boolean {
  if (ctx.activeType === 'favorite') {
    if (!item.isFavorite) return false;
  } else if (ctx.activeType !== 'all') {
    if (item.contentType !== ctx.activeType) return false;
  }
  if (ctx.activePinboardId !== null && !item.pinboardIds.includes(ctx.activePinboardId)) {
    return false;
  }
  return true;
}

export function applyItemUpdated(
  items: ClipboardItem[],
  updated: ClipboardItem,
  changed: string[],
  ctx: ListFilterContext
): { items: ClipboardItem[]; changedInPlace: boolean; needsRefresh: boolean } {
  const hasQuery = ctx.query.trim().length > 0;
  const affectsFavorite = changed.includes('favorite');
  const affectsPinboard = changed.includes('pinboard');
  const affectsSearchable =
    changed.includes('content') || changed.includes('alias') || changed.includes('ocr');
  const affectsOrder = changed.includes('recopy') || affectsFavorite;

  const idx = items.findIndex((it) => it.id === updated.id);
  if (idx === -1) {
    if (ctx.isSimilarMode) {
      return { items, changedInPlace: false, needsRefresh: false };
    }
    if (hasQuery) {
      return { items, changedInPlace: false, needsRefresh: affectsSearchable };
    }
    if (matchesNonQueryFilter(updated, ctx) && (affectsFavorite || affectsPinboard || affectsOrder)) {
      return { items, changedInPlace: false, needsRefresh: true };
    }
    // Never insert unknown items in-place (especially under search/filter/pagination).
    return { items, changedInPlace: false, needsRefresh: false };
  }

  if (!ctx.isSimilarMode && !matchesNonQueryFilter(updated, ctx)) {
    return {
      items: items.filter((_, i) => i !== idx),
      changedInPlace: true,
      needsRefresh: false,
    };
  }

  const cur = items[idx];
  if (
    cur.updatedAt === updated.updatedAt &&
    cur.alias === updated.alias &&
    cur.isFavorite === updated.isFavorite &&
    cur.textContent === updated.textContent &&
    cur.isSensitive === updated.isSensitive &&
    cur.ocrText === updated.ocrText &&
    cur.metadataJson === updated.metadataJson &&
    cur.pinboardIds.length === updated.pinboardIds.length &&
    cur.pinboardIds.every((id, i) => id === updated.pinboardIds[i])
  ) {
    return { items, changedInPlace: false, needsRefresh: false };
  }

  const next = items.slice();
  next[idx] = updated;

  if (!hasQuery && !ctx.isSimilarMode && ctx.activePinboardId === null && affectsOrder) {
    next.splice(idx, 1);
    if (updated.isFavorite) {
      next.unshift(updated);
    } else {
      const firstNonFav = next.findIndex((it) => !it.isFavorite);
      const insertAt = firstNonFav === -1 ? next.length : firstNonFav;
      next.splice(insertAt, 0, updated);
    }
  }

  return {
    items: next,
    changedInPlace: true,
    needsRefresh: hasQuery && (affectsSearchable || affectsOrder),
  };
}

export function applyItemDeleted(
  items: ClipboardItem[],
  deletedIds: number[],
  selectedIndex: number
): { items: ClipboardItem[]; selectedIndex: number; removedCount: number } {
  if (deletedIds.length === 0) {
    return { items, selectedIndex, removedCount: 0 };
  }
  const idSet = new Set(deletedIds);
  let removedBefore = 0;
  const bound = Math.min(selectedIndex, items.length);
  for (let i = 0; i < bound; i++) {
    if (idSet.has(items[i].id)) {
      removedBefore += 1;
    }
  }
  const next = items.filter((it) => !idSet.has(it.id));
  const removedCount = items.length - next.length;
  if (removedCount === 0) {
    return { items, selectedIndex, removedCount: 0 };
  }
  const shifted = selectedIndex - removedBefore;
  const nextIndex = next.length === 0 ? 0 : Math.max(0, Math.min(shifted, next.length - 1));
  return { items: next, selectedIndex: nextIndex, removedCount };
}
