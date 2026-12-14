export function hasLatexMath(text: string): boolean {
  const t = text.trim();
  if (t.length < 4) return false;
  if (/\$\$[\s\S]+?\$\$/.test(t)) return true;
  if (/\\\[[\s\S]+?\\\]/.test(t)) return true;
  if (/\\\(.+?\\\)/.test(t)) return true;
  if (/\\begin\{(equation|align|aligned|gather|matrix|pmatrix|bmatrix|vmatrix|cases)\*?\}/.test(t)) {
    return true;
  }
  // Inline $...$ containing clear LaTeX syntax (commands, superscript/subscript, or operators)
  if (/\$(?!\s)(?:[^$\n]*?(?:\\[a-zA-Z]+|[_^]\{?[^}\s]+\}?))[^$\n]*?(?<!\s)\$/.test(t)) {
    return true;
  }
  return false;
}

/**
 * Converts a LaTeX math string into a standard W3C MathML HTML fragment that
 * Microsoft Word natively converts into an editable Word Equation.
 * Dynamically imports `katex` so the main shelf bundle stays KaTeX-free.
 */
export async function latexToWordMathML(raw: string): Promise<string | null> {
  const t = raw.trim();
  if (!t) return null;
  let expr = t;
  const blockDollar = /^\$\$([\s\S]+?)\$\$$/.exec(t);
  const blockBracket = /^\\\[([\s\S]+?)\\\]$/.exec(t);
  const inlineParen = /^\\\(([\s\S]+?)\\\)$/.exec(t);
  const inlineDollar = /^\$([^$\n]+)\$$/.exec(t);

  if (blockDollar) {
    expr = blockDollar[1].trim();
  } else if (blockBracket) {
    expr = blockBracket[1].trim();
  } else if (inlineParen) {
    expr = inlineParen[1].trim();
  } else if (inlineDollar) {
    expr = inlineDollar[1].trim();
  } else {
    const firstBlock =
      /\$\$([\s\S]+?)\$\$/.exec(t) ||
      /\\\[([\s\S]+?)\\\]/.exec(t) ||
      /\\\(([\s\S]+?)\\\)/.exec(t) ||
      /\$(?!\s)([^$\n]*?(?:\\[a-zA-Z]+|[_^]\{?[^}\s]+\}?)[^$\n]*?)(?<!\s)\$/.exec(t);
    if (firstBlock) {
      expr = firstBlock[1].trim();
    }
  }

  try {
    const { default: katex } = await import('katex');
    const rendered = katex.renderToString(expr, {
      displayMode: true,
      output: 'mathml',
      throwOnError: false,
      strict: false,
      trust: false,
    });
    const m = /<math[\s\S]*?<\/math>/i.exec(rendered);
    return m ? m[0] : null;
  } catch {
    return null;
  }
}
