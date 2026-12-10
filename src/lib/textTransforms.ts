export type TextTransformKind =
  | 'single-line'
  | 'remove-empty-lines'
  | 'trim-lines'
  | 'json-pretty'
  | 'json-minify'
  | 'camel-snake'
  | 'extract-urls'
  | 'extract-emails'
  | 'uppercase'
  | 'lowercase';

export interface TextTransformOption {
  id: TextTransformKind;
  label: string;
  desc: string;
}

export const TEXT_TRANSFORM_OPTIONS: TextTransformOption[] = [
  { id: 'single-line', label: '去换行合并', desc: '合并为单行并整理空白' },
  { id: 'remove-empty-lines', label: '去除多余空行', desc: '删掉连续空白行' },
  { id: 'trim-lines', label: '清理行首尾空白', desc: '去除每行前后空格与缩进' },
  { id: 'json-pretty', label: 'JSON 格式化', desc: '2 空格美化缩进' },
  { id: 'json-minify', label: 'JSON 压缩单行', desc: '移除空白压缩为一行' },
  { id: 'camel-snake', label: '驼峰 ↔ 下划线', desc: '自动识别并互转命名风格' },
  { id: 'extract-urls', label: '提取全部链接', desc: '抽取文本中所有 URL 并去重' },
  { id: 'extract-emails', label: '提取全部邮箱', desc: '抽取文本中所有邮箱并去重' },
  { id: 'uppercase', label: '全转大写', desc: 'ALL UPPERCASE' },
  { id: 'lowercase', label: '全转小写', desc: 'all lowercase' },
];

export type TransformResult =
  | { ok: true; text: string; message: string }
  | { ok: false; error: string };

function toggleCamelSnakeToken(token: string): string {
  if (token.includes('_')) {
    return token.replace(/_+([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
  }
  if (/[a-z0-9][A-Z]/.test(token)) {
    return token
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
      .toLowerCase();
  }
  return token;
}

export function applyTextTransform(raw: string, kind: TextTransformKind): TransformResult {
  switch (kind) {
    case 'single-line': {
      const text = raw
        .replace(/\r\n/g, '\n')
        .replace(/\s*\n+\s*/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      return { ok: true, text, message: '已去换行合并为单行' };
    }
    case 'remove-empty-lines': {
      const text = raw
        .replace(/\r\n/g, '\n')
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .join('\n');
      return { ok: true, text, message: '已去除全部空行' };
    }
    case 'trim-lines': {
      const text = raw
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .trim();
      return { ok: true, text, message: '已清理每行首尾空白' };
    }
    case 'json-pretty': {
      try {
        const text = JSON.stringify(JSON.parse(raw), null, 2);
        return { ok: true, text, message: '已完成 JSON 格式化' };
      } catch {
        return { ok: false, error: '当前文本不是合法 JSON' };
      }
    }
    case 'json-minify': {
      try {
        const text = JSON.stringify(JSON.parse(raw));
        return { ok: true, text, message: '已完成 JSON 压缩' };
      } catch {
        return { ok: false, error: '当前文本不是合法 JSON' };
      }
    }
    case 'camel-snake': {
      const text = raw.replace(/[A-Za-z][A-Za-z0-9_]*/g, (tok) => toggleCamelSnakeToken(tok));
      return { ok: true, text, message: '已完成驼峰/下划线互转' };
    }
    case 'extract-urls': {
      const matches = raw.match(/https?:\/\/[^\s<>"'`)\]}]+/gi) || [];
      const unique = Array.from(new Set(matches.map((u) => u.replace(/[.,;:!?]+$/, ''))));
      if (unique.length === 0) {
        return { ok: false, error: '未在文本中检测到 URL 链接' };
      }
      return { ok: true, text: unique.join('\n'), message: `已提取 ${unique.length} 条链接` };
    }
    case 'extract-emails': {
      const matches = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      const unique = Array.from(new Set(matches));
      if (unique.length === 0) {
        return { ok: false, error: '未在文本中检测到邮箱地址' };
      }
      return { ok: true, text: unique.join('\n'), message: `已提取 ${unique.length} 个邮箱` };
    }
    case 'uppercase':
      return { ok: true, text: raw.toUpperCase(), message: '已全部转为大写' };
    case 'lowercase':
      return { ok: true, text: raw.toLowerCase(), message: '已全部转为小写' };
  }
}

export const MERGE_SEPARATOR_PRESETS = [
  { id: 'newline', label: '换行 (\\n)', value: '\n' },
  { id: 'blank-line', label: '空行 (\\n\\n)', value: '\n\n' },
  { id: 'space', label: '空格', value: ' ' },
  { id: 'comma', label: '逗号 (, )', value: ', ' },
  { id: 'semicolon', label: '分号 (; )', value: '; ' },
  { id: 'tab', label: '制表符 (\\t)', value: '\t' },
  { id: 'none', label: '无分隔', value: '' },
] as const;

export function decodeEscapeSequences(input: string): string {
  return input.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\r/g, '\r');
}
