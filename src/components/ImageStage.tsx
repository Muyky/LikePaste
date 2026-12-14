import React from 'react';
import { LiveTextImage } from './LiveTextImage';
import type { ClipboardItem, OcrLayout } from '../types';

export interface ImageStageProps {
  item: ClipboardItem;
  highlightQuery?: string;
  interactive?: boolean;
  autoFetchLayout?: boolean;
  maxDim?: number;
  thumbDim?: number;
  deferFullMs?: number;
  zoomable?: boolean;
  checkerboard?: boolean;
  className?: string;
  imgClassName?: string;
  onItemUpdated?: (updated: ClipboardItem) => void;
  onLayoutLoaded?: (layout: OcrLayout | null) => void;
  onCopiedText?: (text: string) => void;
}

/** Unified zoomable/pannable image preview stage with progressive thumbnail-first loading and Live Text OCR. */
export const ImageStage: React.FC<ImageStageProps> = ({
  item,
  highlightQuery,
  interactive = true,
  autoFetchLayout = true,
  maxDim = 2048,
  thumbDim = 480,
  deferFullMs = 0,
  zoomable = true,
  checkerboard = false,
  className = '',
  imgClassName = '',
  onItemUpdated,
  onLayoutLoaded,
  onCopiedText,
}) => {
  return (
    <div
      className={`flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-slate-900/[0.04] dark:bg-black/40 ${className}`}
    >
      <LiveTextImage
        item={item}
        highlightQuery={highlightQuery}
        interactive={interactive}
        autoFetchLayout={autoFetchLayout}
        maxDim={maxDim}
        thumbDim={thumbDim}
        deferFullMs={deferFullMs}
        zoomable={zoomable}
        checkerboard={checkerboard}
        imgClassName={imgClassName}
        onItemUpdated={onItemUpdated}
        onLayoutLoaded={onLayoutLoaded}
        onCopiedText={onCopiedText}
      />
    </div>
  );
};
