import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FallbackTextarea, MarkdownEditorErrorBoundary } from './LazyMarkdownEditor';

describe('LazyMarkdownEditor', () => {
  it('renders an interactive textarea fallback with value and placeholder', () => {
    const html = renderToStaticMarkup(
      <FallbackTextarea
        value="# Draft note"
        placeholder="Type markdown..."
        compact
        fontSize={14}
        onChange={() => {}}
      />
    );
    expect(html).toContain('<textarea');
    expect(html).toContain('# Draft note');
    expect(html).toContain('placeholder="Type markdown..."');
    expect(html).toContain('font-size:14px');
  });

  it('renders children normally inside MarkdownEditorErrorBoundary', () => {
    const fallback = (
      <FallbackTextarea value="fallback" onChange={() => {}} />
    );
    const html = renderToStaticMarkup(
      <MarkdownEditorErrorBoundary fallback={fallback}>
        <div data-testid="editor-child">ready</div>
      </MarkdownEditorErrorBoundary>
    );
    expect(html).toContain('data-testid="editor-child"');
    expect(html).not.toContain('<textarea');
  });
});
