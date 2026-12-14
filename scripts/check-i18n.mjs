import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CJK_RE = /[\u4e00-\u9fff]/;
const errors = [];

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function unescapeJsString(s) {
  return s.replace(/\\([ntr\\'"`])/g, (_, ch) => {
    if (ch === 'n') return '\n';
    if (ch === 't') return '\t';
    if (ch === 'r') return '\r';
    return ch;
  });
}

// 1. Check GitHub Pages (docs/index.html + docs/assets/js/site.js)
{
  const html = readUtf8('docs/index.html');
  const js = readUtf8('docs/assets/js/site.js');

  const htmlKeys = new Set([...html.matchAll(/data-i="([^"]+)"/g)].map((m) => m[1]));
  const zhBlock = js.split('zh: {')[1]?.split('en: {')[0] ?? '';
  const enBlock = js.split('en: {')[1]?.split('};')[0] ?? '';
  const zhKeys = new Set([...zhBlock.matchAll(/'([^']+)':/g)].map((m) => m[1]));
  const enKeys = new Set([...enBlock.matchAll(/'([^']+)':/g)].map((m) => m[1]));

  for (const k of htmlKeys) {
    if (!zhKeys.has(k)) errors.push(`[pages] Missing key in dict.zh: "${k}"`);
    if (!enKeys.has(k)) errors.push(`[pages] Missing key in dict.en: "${k}"`);
  }

  const htmlNoZhBtn = html.replace('>中文</button>', '></button>');
  const cjkInHtml = htmlNoZhBtn.match(/[\u4e00-\u9fff]+/g);
  if (cjkInHtml) {
    errors.push(`[pages] CJK characters found in raw docs/index.html: ${cjkInHtml.slice(0, 5).join(', ')}`);
  }

  const cjkInEn = enBlock.match(/[\u4e00-\u9fff]+/g);
  if (cjkInEn) {
    errors.push(`[pages] CJK characters found in dict.en: ${cjkInEn.slice(0, 5).join(', ')}`);
  }
}

// 2. Check i18nDomBridge.ts for duplicate keys & extract coverage rules
const exactKeys = new Set();
const patterns = [];
{
  const bridge = readUtf8('src/lib/i18nDomBridge.ts');
  const exactBlock = bridge.split('const ZH_TO_EN_EXACT')[1]?.split('const ZH_TO_EN_PATTERNS')[0] ?? '';
  const ALLOW_SAME_EXACT = new Set(['简体中文']);
  for (const m of exactBlock.matchAll(/^\s*'((?:\\'|[^'])+)'\s*:\s*'((?:\\'|[^'])*)'/gm)) {
    const key = unescapeJsString(m[1]).trim();
    const val = unescapeJsString(m[2]).trim();
    if (exactKeys.has(key)) {
      errors.push(`[app] Duplicate key in ZH_TO_EN_EXACT: "${key}"`);
    }
    if (!ALLOW_SAME_EXACT.has(key) && (CJK_RE.test(val) || val === key)) {
      errors.push(`[app] Invalid EN value in ZH_TO_EN_EXACT for "${key}": "${val}"`);
    }
    exactKeys.add(key);
  }

  const patBlock = bridge.split('const ZH_TO_EN_PATTERNS')[1]?.split('const CJK_RE')[0] ?? '';
  for (const m of patBlock.matchAll(/\[\s*\/((?:\\\/|[^/])+)\//g)) {
    patterns.push(new RegExp(m[1]));
  }
}

function isCovered(raw) {
  const t = raw.trim();
  if (!CJK_RE.test(t)) return true;
  if (exactKeys.has(t)) return true;
  if (patterns.some((re) => re.test(t))) return true;
  if (t.includes(' · ')) {
    const parts = t.split(' · ');
    if (parts.every((p) => isCovered(p))) return true;
  }
  return false;
}

// 3. Check App.tsx showToast(...) Chinese literals
function extractTemplateAndStringLiterals(expr) {
  const literals = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let val = '';
      i++;
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          val += '\\' + expr[i + 1];
          i += 2;
        } else {
          val += expr[i++];
        }
      }
      i++;
      literals.push(unescapeJsString(val));
    } else if (ch === '`') {
      let val = '';
      i++;
      while (i < expr.length && expr[i] !== '`') {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          val += '\\' + expr[i + 1];
          i += 2;
        } else if (expr[i] === '$' && expr[i + 1] === '{') {
          i += 2;
          let depth = 1;
          while (i < expr.length && depth > 0) {
            if (expr[i] === '{') depth++;
            else if (expr[i] === '}') depth--;
            i++;
          }
          val += '123';
        } else {
          val += expr[i++];
        }
      }
      i++;
      literals.push(unescapeJsString(val));
    } else {
      i++;
    }
  }
  return literals;
}

{
  const app = readUtf8('src/App.tsx');
  for (const m of app.matchAll(/showToast\(([^;]+?)\);/gs)) {
    const lits = extractTemplateAndStringLiterals(m[1]);
    for (const lit of lits) {
      if (!isCovered(lit)) {
        errors.push(`[app] Untranslated showToast in src/App.tsx: "${lit.trim()}"`);
      }
    }
  }
}

// 4. Full-codebase scan over src/**/*.{ts,tsx}
const ALLOWLIST_UI = new Set([
  '界面渲染异常 / View Error',
  '重新加载 / Reload',
  'LikePaste-笔记-123.md',
  '> 来源：**123**\\n\\n123\\n',
]);

const SKIP_FULL_LITERAL_FILES = new Set([
  'src/lib/i18n.ts',
  'src/components/OnboardingModal.tsx',
  'src/components/ShortcutCheatsheetModal.tsx',
]);

function walkSrc(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkSrc(p, out);
    else if (
      /\.(tsx|ts)$/.test(e.name) &&
      !/\.test\.(tsx|ts)$/.test(e.name) &&
      !e.name.endsWith('i18nDomBridge.ts') &&
      !e.name.endsWith('mockData.ts')
    ) {
      out.push(p);
    }
  }
  return out;
}

for (const absPath of walkSrc(path.join(ROOT, 'src'))) {
  const rel = path.relative(ROOT, absPath).replace(/\\/g, '/');
  const raw = fs.readFileSync(absPath, 'utf8');
  const clean = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  // 4a. JSX attributes (single-line and multi-line)
  for (const m of clean.matchAll(/\b(title|placeholder|aria-label|alt)=(?:"([^"]+)"|'([^']+)'|\{)/g)) {
    const attr = m[1];
    let vals = [];
    if (m[2] !== undefined || m[3] !== undefined) {
      vals = [m[2] ?? m[3]];
    } else {
      let i = m.index + m[0].length;
      let depth = 1;
      let buf = '';
      while (i < clean.length && depth > 0) {
        const ch = clean[i++];
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        if (depth > 0) buf += ch;
      }
      vals = extractTemplateAndStringLiterals(buf);
    }
    for (const v of vals) {
      const t = v.trim();
      if (CJK_RE.test(t) && !ALLOWLIST_UI.has(t) && !isCovered(t)) {
        errors.push(`[app] Untranslated ${attr} in ${rel}: "${t}"`);
      }
    }
  }

  // 4b. JSX text nodes (>...<, including interpolated fragments like >{n} 条<)
  for (const m of clean.matchAll(/>([^<>]*[\u4e00-\u9fff][^<>]*)</g)) {
    const rawSeg = m[1];
    if (
      /[;=]|=>|`|\?[^:]+:|\b(?:const|let|var|return|if|else|await|async)\b|\b(isEn|en)\s*\?|language\s*===\s*'en-US'/.test(rawSeg) ||
      /^\s*\)/.test(rawSeg)
    ) {
      continue;
    }
    const t = rawSeg
      .replace(/\$\{[^}]*\}/g, '123')
      .replace(/\{[^}]*\}/g, '123')
      .replace(/\s+/g, ' ')
      .trim();
    const tNoPh = t.replace(/123/g, '').trim();
    if (CJK_RE.test(t) && !ALLOWLIST_UI.has(t) && !isCovered(t) && !(tNoPh && isCovered(tNoPh))) {
      errors.push(`[app] Untranslated JSX text in ${rel}: "${t}"`);
    }
  }

  // 4c. UI object properties
  for (const m of clean.matchAll(/\b(label|hint|desc|tooltip|subtitle|heading|badge|shortLabel|group|text|name)\s*:\s*(?:'([^']+)'|"([^"]+)")/g)) {
    const prop = m[1];
    const t = unescapeJsString(m[2] ?? m[3] ?? '').trim();
    if (CJK_RE.test(t) && !ALLOWLIST_UI.has(t) && !isCovered(t)) {
      errors.push(`[app] Untranslated .${prop} in ${rel}: "${t}"`);
    }
  }

  // 4d. Full-literal sweep over all remaining Chinese string/template literals
  if (!SKIP_FULL_LITERAL_FILES.has(rel)) {
    const lines = clean.split('\n');
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (
        /\b(isEn|en)\s*\?/.test(line) ||
        /language\s*===\s*'en-US'/.test(line) ||
        /\bkeywords\s*:/.test(line) ||
        (rel === 'src/components/SettingsWindow.tsx' && /\b(general|overlay|layout|shortcut|rule|privacy|stats|guide)\b/.test(line))
      ) {
        continue;
      }
      for (const m of line.matchAll(/'((?:\\'|[^'])+)'|"((?:\\"|[^"])+)"|`((?:\\`|[^`])+)`/g)) {
        const prefix = line.slice(Math.max(0, m.index - 14), m.index);
        if (/\b(?:title|placeholder|aria-label|alt)=$/.test(prefix)) continue;
        let s = m[1] ?? m[2] ?? m[3] ?? '';
        if (m[3] !== undefined) s = s.replace(/\$\{[^}]+\}/g, '123');
        else s = unescapeJsString(s);
        const t = s.trim();
        if (CJK_RE.test(t) && !ALLOWLIST_UI.has(t) && !isCovered(t)) {
          errors.push(`[app] Untranslated literal in ${rel}:${li + 1}: "${t}"`);
        }
      }
    }
  }
}

// 5. Scan Rust smart_detect.rs UI strings
{
  const sd = readUtf8('src-tauri/src/smart_detect.rs');
  for (const m of sd.matchAll(/\b(?:badge|title|subtitle|label)\s*:\s*(?:format!\()?"([^"]+)"/g)) {
    const t = unescapeJsString(m[1]).replace(/\{\}/g, '123').trim();
    if (CJK_RE.test(t) && !isCovered(t)) {
      errors.push(`[rust] Untranslated smart_detect string: "${t}"`);
    }
  }
}

if (errors.length > 0) {
  console.error(`\n[i18n-gate] FAILED (${errors.length} issue(s)):\n` + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`[i18n-gate] PASS (${exactKeys.size} exact + ${patterns.length} pattern rules, 0 leaks)`);
