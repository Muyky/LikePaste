import React from 'react';
import {
  BookOpen,
  Command,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Pin,
  ScanText,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';

const SHORTCUTS_LIST = [
  { keys: 'Alt + V', desc: '呼出 / 隐藏剪贴板主面板（支持 6 种布局与跨屏自适应）' },
  { keys: 'Space', desc: '快速预览选中卡片（支持实时编辑文本、Live Text 划选图内文字）' },
  { keys: 'Enter / 双击', desc: '立即粘贴到上一个活动窗口（Shift + Enter 强制纯文本粘贴）' },
  { keys: 'Alt + Shift + V', desc: '顺序粘贴（粘贴栈下一条，批量填表神器）' },
  { keys: 'Ctrl + 点击', desc: '多选卡片 → 底部支持自定义分隔符「一键合并粘贴」' },
  { keys: '直接打字', desc: '呼出面板后直接敲键盘即可秒搜历史与图片内 OCR 文字' },
  { keys: '↑ / ↓ / ← / →', desc: '方向键切换卡片；预览窗口同样支持左右切换上一条 / 下一条' },
];

const FEATURE_CARDS = [
  {
    icon: ScanText,
    color: 'text-blue-500 bg-blue-500/12',
    title: '预览级 Live Text & 离线 OCR',
    points: [
      '空格预览图片时，可像 macOS 预览一样在图片任意空白处起手拖选词级文字，自动处理中英空格与断行连字符。',
      '内置 Windows 离线 OCR，支持中英双语智能复验；点击「文字提取」可展开可调宽侧边栏，自由切换「还原图片排版」或「智能合并断行」。',
      '复制的图片会自动建立后台文字索引（跳过敏感图），在主面板搜索框直接输入关键词就能搜到截图里的字。',
    ],
  },
  {
    icon: ImageIcon,
    color: 'text-emerald-500 bg-emerald-500/12',
    title: '图片快捷浮窗 & 悬浮贴图',
    points: [
      '复制截图后自动在角落弹出极简图片浮窗（可自定义位置与滚轮调时长），一键预览、贴图或保存桌面，并支持按图搜相似图。',
      '悬浮贴图优先出现在快捷浮窗附近：滚轮丝滑缩放、Ctrl+滚轮调透明度、双击折叠为胶囊。',
      '贴图默认纯净拖动无干扰；需要抄字时，右键菜单或悬浮栏可一键临时开启「选字模式 (Live Text)」。',
    ],
  },
  {
    icon: Sparkles,
    color: 'text-amber-500 bg-amber-500/12',
    title: '智能动作浮窗 & 临时收集箱',
    points: [
      '复制网址、DOI / arXiv / PMID 文献编号、邮箱、时间戳、JSON、色值、本地路径或数学算式时，自动弹出低打扰智能动作胶囊。',
      '临时笔记本收集箱（Scratchpad）可在查资料时自动归集连续复制的片段，一键导出 Markdown 或整段复制。',
    ],
  },
  {
    icon: Layers,
    color: 'text-violet-500 bg-violet-500/12',
    title: '多选合并、粘贴栈 & 纯文本转换',
    points: [
      '多选多张文本卡片后，可选择换行、逗号、制表符或自定义分隔符一键合并粘贴。',
      '右键菜单内置 10 种高频纯文本转换（去空行、合并单行、JSON 美化/压缩、提取链接/邮箱、驼峰下划线互转等），以及 LaTeX → Word MathML 与 TSV → Markdown 转换。',
      '开启「Office 原始格式快照」后，在 Word / Excel / PPT 连续多次复制也能无损回放表格、公式与排版。',
    ],
  },
  {
    icon: Wand2,
    color: 'text-pink-500 bg-pink-500/12',
    title: '6 种灵动布局 & 极简新手模式',
    points: [
      '支持底部横栏、顶部横栏、左/右侧边栏、居中 Spotlight 预览与鼠标就近浮窗（可拖拽移动并自由调整宽高）。',
      '熟悉操作后可在设置中关闭「新手提示模式」，隐藏底部提示文字，界面瞬间更紧凑纯净。',
    ],
  },
  {
    icon: ShieldCheck,
    color: 'text-teal-500 bg-teal-500/12',
    title: '本地隐私、脱敏与一键备份',
    points: [
      '100% 本地离线 SQLite 存储，零云端上传；支持按进程忽略密码管理器等敏感应用。',
      '自动识别密码/Token 等敏感内容并脱敏隐藏，支持定时自动过期清理与敏感图不落库 OCR。',
      '支持一键导出完整 JSON 备份（含图片）到桌面，换机时支持合并或覆盖导入。',
    ],
  },
];

interface UserGuidePanelProps {
  noviceMode: boolean;
  onToggleNoviceMode: () => void;
}

export const UserGuidePanel: React.FC<UserGuidePanelProps> = ({
  noviceMode,
  onToggleNoviceMode,
}) => {
  return (
    <div className="space-y-4">
      {/* Novice Mode Toggle (placed right inside Help / Guide) */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-500/20 bg-blue-500/[0.04] p-3.5 dark:border-blue-400/20 dark:bg-blue-500/[0.06]">
        <div>
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            新手提示模式
          </div>
          <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            开启时显示底部快捷键与引导文字；熟悉后关闭可切换为极简图标模式（鼠标悬停时再提示）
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
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">
          <BookOpen className="h-4 w-4 text-blue-500" />
          LikePaste 快速使用指南
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
          LikePaste 是一款轻量、本地优先的 Windows 效率剪贴板工具。所有历史、图片与 OCR 识别均在本地完成，零外部依赖，开箱即用。
        </p>
      </div>

      {/* Shortcuts Quick Reference */}
      <div className="space-y-2 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <Command className="h-3.5 w-3.5 text-blue-500" />
          核心快捷键速查
        </div>
        <div className="divide-y divide-slate-900/6 dark:divide-white/8">
          {SHORTCUTS_LIST.map((item) => (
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
        {FEATURE_CARDS.map(({ icon: Icon, color, title, points }) => (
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
          实用小技巧
        </div>
        <div className="space-y-1">
          <p>• 图片卡片可直接从主面板拖拽到微信、Word、PowerPoint 或浏览器中发送。</p>
          <p>• 文本/代码预览窗口支持直接实时编辑，修改会自动保存；含 LaTeX 公式或 Markdown 的文本可一键切换渲染视图。</p>
          <p>• 在「智能规则」中可配置自动去除链接追踪参数、自动归类到指定看板或为特定软件设置过期时间。</p>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 pb-1 text-[10.5px] text-slate-400">
        <FileCode2 className="h-3 w-3" />
        本地离线运行 · 轻快无打扰 · 持续演进
      </div>
    </div>
  );
};
