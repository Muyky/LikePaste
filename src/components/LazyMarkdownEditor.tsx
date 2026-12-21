import React from 'react';

export interface LazyMarkdownEditorProps {
  value: string;
  sourceMode?: boolean;
  compact?: boolean;
  fontSize?: number;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (next: string) => void;
  onBlurFlush?: () => void;
}

const LazyWysiwyg = React.lazy(() =>
  import('./WysiwygMarkdownEditor').then((m) => ({ default: m.WysiwygMarkdownEditor }))
);

export const FallbackTextarea: React.FC<{
  value: string;
  compact?: boolean;
  fontSize?: number;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (next: string) => void;
  onBlurFlush?: () => void;
}> = ({ value, compact, fontSize, placeholder, autoFocus, onChange, onBlurFlush }) => (
  <textarea
    autoFocus={autoFocus}
    value={value}
    placeholder={placeholder}
    onChange={(e) => onChange(e.target.value)}
    onBlur={() => onBlurFlush?.()}
    spellCheck={false}
    style={fontSize ? { fontSize: `${fontSize}px` } : undefined}
    className={`w-full resize-none bg-transparent text-slate-700 outline-none dark:text-slate-200 ${
      compact ? 'min-h-[120px] text-[13px] leading-relaxed' : 'h-full min-h-[220px] text-[14px] leading-relaxed'
    }`}
  />
);

export class MarkdownEditorErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('[WysiwygMarkdownEditor]', error);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export const LazyMarkdownEditor: React.FC<LazyMarkdownEditorProps> = ({
  value,
  sourceMode,
  compact,
  fontSize,
  placeholder,
  autoFocus,
  onChange,
  onBlurFlush,
}) => {
  const fallback = (
    <FallbackTextarea
      value={value}
      compact={compact}
      fontSize={fontSize}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={onChange}
      onBlurFlush={onBlurFlush}
    />
  );

  return (
    <MarkdownEditorErrorBoundary fallback={fallback}>
      <React.Suspense fallback={fallback}>
        <LazyWysiwyg
          value={value}
          sourceMode={sourceMode}
          compact={compact}
          fontSize={fontSize}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={onChange}
          onBlurFlush={onBlurFlush}
        />
      </React.Suspense>
    </MarkdownEditorErrorBoundary>
  );
};
