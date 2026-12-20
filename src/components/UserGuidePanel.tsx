import React, { useState } from 'react';
import pkg from '../../package.json';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Command,
  Download,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pin,
  RefreshCw,
  ScanText,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  checkGitHubReleaseUpdate,
  GITHUB_REPO_SLUG,
  GITHUB_REPO_URL,
  openExternalUrl,
  type UpdateCheckResult,
} from '../lib/api';
import type { AppLanguage, AppSettings } from '../types';

function buildShortcuts(isEn: boolean, settings?: AppSettings) {
  const summon = settings?.shortcut || 'Alt+V';
  const plain = settings?.plainTextShortcut || 'Shift+Enter';
  const quickLook = settings?.quickLookShortcut || 'Space';
  const pasteNext = settings?.pasteNextShortcut || 'Alt+Shift+V';
  return isEn
    ? [
        { keys: summon, desc: 'Show / hide LikePaste panel (6 layouts, multi-DPI aware)' },
        { keys: 'Ctrl + /', desc: 'Open one-page shortcuts & gestures cheatsheet' },
        { keys: 'Ctrl + F', desc: 'Focus search bar in panel; in-page find inside QuickLook' },
        { keys: 'Ctrl + N', desc: 'Open standalone New Card window (Markdown / Tasks / Code / Link)' },
        { keys: quickLook, desc: 'QuickLook preview (image zoom/pan, word-level Live Text, syntax highlight)' },
        { keys: 'Enter / 2x Click', desc: `Paste to previous window (${plain} pastes plain text)` },
        { keys: pasteNext, desc: 'Paste next item from Paste Stack sequentially' },
        { keys: 'F2', desc: 'Set custom searchable title for the selected card' },
      ]
    : [
        { keys: summon, desc: '呼出 / 隐藏剪贴板主面板（支持 6 种布局与跨屏自适应）' },
        { keys: 'Ctrl + /', desc: '打开一页式快捷键与手势速查卡' },
        { keys: 'Ctrl + F', desc: '主面板内一键直达搜索框；预览窗口内页内查找' },
        { keys: 'Ctrl + N', desc: '打开独立「新建卡片」窗口（Markdown / 待办 / 代码 / 链接）' },
        { keys: quickLook, desc: '快速预览选中卡片（缩放看图、词级 Live Text 选字、代码高亮）' },
        { keys: 'Enter / 双击', desc: `立即粘贴到上一个活动窗口（${plain} 强制纯文本粘贴）` },
        { keys: pasteNext, desc: '顺序粘贴（粘贴栈下一条，批量填表神器）' },
        { keys: 'F2', desc: '为当前选中卡片设置自定义标题（可直接搜索）' },
      ];
}

const FEATURES_ZH = [
  {
    icon: ScanText,
    color: 'text-blue-500 bg-blue-500/12',
    title: '预览级 Live Text & 离线双语 OCR',
    points: [
      '空格预览图片时，可滚轮锚点缩放（最高 800%）、双击切换 100% 实际像素，并在图片任意空白处起手划选词级文字。',
      '内置 Windows 离线 OCR 支持中英双语智能复验；右侧「文字提取」抽屉可自由拖宽，切换「还原图片排版」或「智能合并断行」。',
      '后台自动为非敏感截图建立文字索引，搜索框直接搜到图内文字。',
    ],
  },
  {
    icon: ImageIcon,
    color: 'text-emerald-500 bg-emerald-500/12',
    title: '全类型桌面便签、胶囊与屏幕边条',
    points: [
      '任意卡片（图片 / Markdown / 文本 / 代码 / 链接 / 颜色 / 文件）均可右键一键「钉到桌面」或「转为胶囊」，重启自动恢复。',
      '胶囊拖近屏幕左/右边缘自动吸附为 18px 极简边条，悬停滑出 peek、离开自动收起；看视频或全屏游戏时自动隐藏不遮挡。',
      '贴图默认纯净拖动，右键可按需开启「选字模式」；便签支持 6 种低饱和底色、四角拖拽改大小及 Ctrl+± 调字号。',
    ],
  },
  {
    icon: Sparkles,
    color: 'text-amber-500 bg-amber-500/12',
    title: '智能动作浮窗、新建卡片 & 临时收集箱',
    points: [
      '复制链接、DOI / arXiv / PMID、邮箱、时间戳、JSON、色值、路径或算式时自动弹出低打扰智能动作胶囊。',
      '支持独立窗口主动新建 Markdown（含任务清单与 LaTeX 公式）、代码、链接卡片，并可直接钉到桌面。',
    ],
  },
  {
    icon: Layers,
    color: 'text-violet-500 bg-violet-500/12',
    title: '多选合并、纯文本转换 & Office 无损快照',
    points: [
      'Ctrl 多选卡片支持自定义分隔符一键合并粘贴；右键内置 10 种高频纯文本转换及 LaTeX → Word MathML、TSV → Markdown 转换。',
      '开启「Office 原始格式快照」后，Word / Excel / PPT 连续复制也能无损回放表格、公式与排版。',
    ],
  },
  {
    icon: Wand2,
    color: 'text-pink-500 bg-pink-500/12',
    title: '6 种灵动布局 & 可折叠图标分类',
    points: [
      '支持底部/顶部横栏、左/右侧边栏、居中 Spotlight、鼠标就近浮窗；横向卡片支持 Ctrl+滚轮调宽及一键锁定。',
      '顶栏分类支持纯图标折叠，图片快捷浮窗支持自定义静默保存目录（不弹文件夹）。',
    ],
  },
  {
    icon: ShieldCheck,
    color: 'text-teal-500 bg-teal-500/12',
    title: '本地隐私、脱敏与一键全量备份',
    points: [
      '100% 本地离线 SQLite 存储，零云端上传；覆盖升级安装不丢失任何设置与数据。',
      '支持进程屏蔽、敏感内容脱敏自毁，以及一键导出含历史/看板/图片/设置的完整 JSON 备份。',
    ],
  },
];

const FEATURES_EN = [
  {
    icon: ScanText,
    color: 'text-blue-500 bg-blue-500/12',
    title: 'Preview-Grade Live Text & Offline Bilingual OCR',
    points: [
      'Press Space to inspect images with cursor-anchored zoom (up to 800%), double-click 100% toggle, and macOS-style word-level text selection.',
      'Built-in Windows offline OCR with automatic Chinese/English re-verification and a resizable side text-extraction drawer.',
      'Background OCR indexes non-sensitive screenshots so you can search text inside images instantly.',
    ],
  },
  {
    icon: ImageIcon,
    color: 'text-emerald-500 bg-emerald-500/12',
    title: 'Persistent Desktop Cards, Capsules & Edge Strips',
    points: [
      'Pin any card type (Image, Markdown, Text, Code, Link, Color, Files) to desktop or collapse into a sleek capsule—restored automatically on restart.',
      'Drag capsules near the left/right screen edge to auto-dock into an 18px strip that peeks on hover; auto-hides during fullscreen video or games.',
      'Sticky notes support 6 soft themes, 4-corner frameless resizing, Ctrl+± font zoom, and on-demand Live Text for pinned images.',
    ],
  },
  {
    icon: Sparkles,
    color: 'text-amber-500 bg-amber-500/12',
    title: 'Smart Action Pill, Standalone New Card & Inbox',
    points: [
      'Detects URLs, DOI/arXiv/PMID, emails, timestamps, JSON, colors, paths, and math with quiet floating quick actions.',
      'Press Ctrl+N to author custom Markdown (with checklists & LaTeX), code, or link cards in an independent window.',
    ],
  },
  {
    icon: Layers,
    color: 'text-violet-500 bg-violet-500/12',
    title: 'Multi-Select Merge, Text Transforms & Office Replay',
    points: [
      'Ctrl-select cards to merge-paste with custom separators; 10 built-in text transforms plus LaTeX → Word MathML and TSV → Markdown.',
      'Optional Office Raw Binary Snapshot preserves native tables, equations, and styles across repeated Word/Excel/PowerPoint copies.',
    ],
  },
  {
    icon: Wand2,
    color: 'text-pink-500 bg-pink-500/12',
    title: '6 Flexible Layouts & Collapsible Icon Filters',
    points: [
      'Switch between Bottom/Top bars, Left/Right drawers, Center Spotlight, and Cursor Popover; Ctrl+Scroll adjusts horizontal card width (lockable).',
      'Collapsible icon category bar and silent custom-folder saving from the Image Quick Access overlay.',
    ],
  },
  {
    icon: ShieldCheck,
    color: 'text-teal-500 bg-teal-500/12',
    title: '100% Local Privacy & Full JSON Backup',
    points: [
      'Stored locally in SQLite with zero cloud sync; upgrading to newer versions preserves all settings and history.',
      'App ignore list, automatic secret masking/TTL, and one-click full JSON backup/restore including images and preferences.',
    ],
  },
];

interface UserGuidePanelProps {
  language?: AppLanguage;
  settings?: AppSettings;
  noviceMode: boolean;
  updateNotifyEnabled?: boolean;
  onToggleNoviceMode: () => void;
  onToggleUpdateNotify?: () => void;
  onReplayOnboarding?: () => void;
}

export const UserGuidePanel: React.FC<UserGuidePanelProps> = ({
  language = 'zh-CN',
  settings,
  noviceMode,
  updateNotifyEnabled = true,
  onToggleNoviceMode,
  onToggleUpdateNotify,
  onReplayOnboarding,
}) => {
  const isEn = language.startsWith('en');
  const shortcuts = buildShortcuts(isEn, settings);
  const features = isEn ? FEATURES_EN : FEATURES_ZH;
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [replayedHint, setReplayedHint] = useState(false);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await checkGitHubReleaseUpdate(pkg.version);
      setUpdateResult(res);
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Version & Manual GitHub Update Check */}
      <div className="space-y-2.5 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                LikePaste v{pkg.version}
              </span>
              <button
                type="button"
                onClick={() => void openExternalUrl(GITHUB_REPO_URL)}
                className="inline-flex items-center gap-0.5 rounded-md bg-slate-900/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 hover:bg-slate-900/10 hover:text-slate-800 dark:bg-white/8 dark:text-slate-400 dark:hover:text-white"
              >
                {GITHUB_REPO_SLUG}
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Only connects to GitHub Releases when checking for updates — daily use stays 100% offline.'
                : '仅手动检查或开启更新提醒时查询 GitHub Releases，日常运行 100% 离线'}
            </div>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-500 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600 disabled:opacity-60"
          >
            {checkingUpdate ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {checkingUpdate
              ? isEn
                ? 'Checking...'
                : '检查中...'
              : isEn
                ? 'Check for Updates'
                : '检查更新'}
          </button>
        </div>

        {onToggleUpdateNotify && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-900/6 pt-2.5 dark:border-white/8">
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                {isEn ? 'Update Notifications' : '新版本更新提醒'}
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Silently check GitHub Releases at most once per day and show a subtle top banner (no auto-download).'
                  : '每日最多静默检查一次 GitHub Releases，发现新版本时在主面板顶部轻提示（不自动下载）'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={updateNotifyEnabled !== false}
              onClick={onToggleUpdateNotify}
              className={[
                'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                updateNotifyEnabled !== false ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
              ].join(' ')}
            >
              <span
                className={[
                  'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                  updateNotifyEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5',
                ].join(' ')}
              />
            </button>
          </div>
        )}

        {updateResult && (
          <div className="rounded-xl border border-slate-900/8 bg-white/75 p-2.5 text-[11px] dark:border-white/10 dark:bg-zinc-900/60">
            {updateResult.status === 'update-available' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {isEn
                      ? `New version available: v${updateResult.latestVersion}`
                      : `发现新版本：v${updateResult.latestVersion}`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void openExternalUrl(
                        updateResult.releaseUrl || `${GITHUB_REPO_URL}/releases`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-500 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-blue-600"
                  >
                    <Download className="h-3 w-3" />
                    {isEn ? 'Download on GitHub' : '前往 GitHub 下载'}
                  </button>
                </div>
                {updateResult.releaseNotes && (
                  <pre className="max-h-28 overflow-y-auto rounded-lg bg-slate-900/[0.03] p-2 font-sans text-[10.5px] whitespace-pre-wrap text-slate-600 dark:bg-white/[0.04] dark:text-slate-300">
                    {updateResult.releaseNotes}
                  </pre>
                )}
              </div>
            ) : updateResult.status === 'up-to-date' ? (
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isEn
                    ? `You are on the latest version (v${updateResult.currentVersion}).`
                    : `当前已是最新版本 (v${updateResult.currentVersion})`}
                </span>
              </div>
            ) : updateResult.status === 'no-release' ? (
              <div className="text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'No public GitHub Release published yet.'
                  : 'GitHub 仓库暂未发布公开 Release，请稍后再试'}
              </div>
            ) : (
              <div className="text-amber-600 dark:text-amber-400">
                {isEn
                  ? `Update check failed: ${updateResult.errorMessage || 'Network unavailable'}`
                  : `检查更新失败：${updateResult.errorMessage || '网络不可用'}`}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Novice Mode Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-500/20 bg-blue-500/[0.04] p-3.5 dark:border-blue-400/20 dark:bg-blue-500/[0.06]">
        <div>
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            {isEn ? 'Novice Hint Mode' : '新手提示模式'}
          </div>
          <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Shows shortcut hints and button labels. Turn off for an ultra-minimal icon-only interface.'
              : '开启时显示底部快捷键与引导文字；熟悉后关闭可切换为极简图标模式（鼠标悬停时再提示）'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={noviceMode}
          onClick={onToggleNoviceMode}
          className={[
            'relative h-6 w-11 shrink-0 rounded-full transition-colors',
            noviceMode ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
          ].join(' ')}
        >
          <span
            className={[
              'block h-5 w-5 rounded-full bg-white shadow transition-transform',
              noviceMode ? 'translate-x-5.5' : 'translate-x-0.5',
            ].join(' ')}
          />
        </button>
      </div>

      {/* Hero Banner */}
      <div className="rounded-2xl border border-blue-500/20 bg-gradient-to-br from-blue-500/[0.08] via-violet-500/[0.05] to-transparent p-4 dark:border-blue-400/20">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">
            <BookOpen className="h-4 w-4 text-blue-500" />
            {isEn ? 'LikePaste Quick Guide' : 'LikePaste 快速使用指南'}
          </div>
          {onReplayOnboarding && (
            <button
              type="button"
              onClick={() => {
                onReplayOnboarding();
                setReplayedHint(true);
              }}
              className="rounded-lg border border-blue-500/25 bg-white/75 px-2.5 py-1 text-[10.5px] font-medium text-blue-600 transition-colors hover:bg-blue-500 hover:text-white dark:border-blue-400/25 dark:bg-zinc-900/70 dark:text-blue-400 dark:hover:bg-blue-500 dark:hover:text-white"
            >
              {isEn ? 'Replay Welcome Guide' : '重新查看首次引导'}
            </button>
          )}
        </div>
        {replayedHint && (
          <div className="mt-1.5 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
            {isEn
              ? `Reset! Press ${settings?.shortcut || 'Alt+V'} to open the main panel and view the 3-step welcome guide.`
              : `已重置引导！按 ${settings?.shortcut || 'Alt+V'} 呼出主面板即可查看 3 步引导。`}
          </div>
        )}
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
          {isEn
            ? 'LikePaste is a lightweight, local-first clipboard & desktop sticky card workspace for Windows. All history, images, and OCR run 100% offline.'
            : 'LikePaste 是一款轻量、本地优先的 Windows 效率剪贴板与桌面便签工具。所有历史、图片与 OCR 识别均在本地完成，零外部依赖，开箱即用。'}
        </p>
      </div>

      {/* Shortcuts Quick Reference */}
      <div className="space-y-2 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <Command className="h-3.5 w-3.5 text-blue-500" />
          {isEn ? 'Key Shortcuts' : '核心快捷键速查'}
        </div>
        <div className="divide-y divide-slate-900/6 dark:divide-white/8">
          {shortcuts.map((item) => (
            <div key={item.keys} className="flex items-center justify-between gap-3 py-1.5">
              <kbd className="shrink-0 rounded-md border border-slate-900/12 bg-white px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 shadow-2xs dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">
                {item.keys}
              </kbd>
              <span className="text-right text-[11px] text-slate-600 dark:text-slate-300">
                {item.desc}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Feature Highlights */}
      <div className="grid grid-cols-1 gap-3">
        {features.map(({ icon: Icon, color, title, points }) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="mb-2 flex items-center gap-2">
              <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${color}`}>
                <Icon className="h-3.5 w-3.5" />
              </div>
              <span className="font-semibold text-slate-800 dark:text-slate-100">{title}</span>
            </div>
            <ul className="space-y-1.5 pl-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              {points.map((pt) => (
                <li key={pt} className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Pro Tips */}
      <div className="rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
        <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <Pin className="h-3.5 w-3.5 text-amber-500" />
          {isEn ? 'Pro Tips' : '实用小技巧'}
        </div>
        <div className="space-y-1">
          {isEn ? (
            <>
              <p>• Drag image cards directly out of LikePaste into WeChat, Word, PowerPoint, or browsers.</p>
              <p>• Double-click any text/code in QuickLook to edit inline; press Esc to save and return to read-only mode.</p>
              <p>• Drag desktop capsules near the left/right screen edge to dock them as sleek auto-peeking strips.</p>
            </>
          ) : (
            <>
              <p>• 图片卡片可直接从主面板拖拽到微信、Word、PowerPoint 或浏览器中发送。</p>
              <p>• 预览窗口中双击文本或代码即可进入实时编辑，按 Esc 自动保存并退回只读模式。</p>
              <p>• 将桌面胶囊拖近屏幕左/右边缘即可自动吸附为极简边条，悬停滑出查看。</p>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 pb-1 text-[10.5px] text-slate-400">
        <FileCode2 className="h-3 w-3" />
        {isEn ? '100% Local Offline · Fast & Quiet' : '本地离线运行 · 轻快无打扰 · 持续演进'}
      </div>
    </div>
  );
};
