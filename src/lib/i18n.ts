import type { AppLanguage } from '../types';

type I18nKey =
  | 'app.history'
  | 'app.searchPlaceholder'
  | 'app.newCard'
  | 'app.settings'
  | 'app.paused'
  | 'app.active'
  | 'app.type.all'
  | 'app.type.favorite'
  | 'app.type.text'
  | 'app.type.code'
  | 'app.type.link'
  | 'app.type.image'
  | 'app.type.color'
  | 'app.type.files'
  | 'settings.title'
  | 'settings.save'
  | 'settings.close'
  | 'settings.language'
  | 'settings.languageDesc'
  | 'settings.group.basic'
  | 'settings.group.auto'
  | 'settings.group.help'
  | 'settings.tab.general'
  | 'settings.tab.features'
  | 'settings.tab.overlays'
  | 'settings.tab.layout'
  | 'settings.tab.rules'
  | 'settings.tab.shortcuts'
  | 'settings.tab.privacy'
  | 'settings.tab.stats'
  | 'settings.tab.guide'
  | 'settings.sub.general'
  | 'settings.sub.features'
  | 'settings.sub.overlays'
  | 'settings.sub.layout'
  | 'settings.sub.rules'
  | 'settings.sub.shortcuts'
  | 'settings.sub.privacy'
  | 'settings.sub.stats'
  | 'settings.sub.guide'
  | 'newCard.title'
  | 'newCard.cardTitlePlaceholder'
  | 'newCard.contentPlaceholder'
  | 'newCard.pinboard'
  | 'newCard.pinboardNone'
  | 'newCard.pinAfterCreate'
  | 'newCard.create'
  | 'newCard.cancel'
  | 'pin.toCapsule'
  | 'pin.expand'
  | 'pin.topmost'
  | 'pin.normalLayer'
  | 'pin.copy'
  | 'pin.edit'
  | 'pin.done'
  | 'pin.close'
  | 'pin.liveText'
  | 'pin.nativeSize'
  | 'pin.renameCapsule'
  | 'ctx.pinCard'
  | 'ctx.pinCapsule'
  | 'ctx.paste'
  | 'ctx.pastePlain'
  | 'ctx.copyOnly'
  | 'ctx.preview'
  | 'ctx.star'
  | 'ctx.unstar'
  | 'ctx.stack'
  | 'ctx.inStack'
  | 'ctx.edit'
  | 'ctx.qr'
  | 'ctx.scratchpad'
  | 'ctx.editImage'
  | 'ctx.similarImages'
  | 'ctx.openLink'
  | 'ctx.revealFile'
  | 'ctx.textTransform'
  | 'ctx.pinboard'
  | 'ctx.sensitive'
  | 'ctx.unmask'
  | 'ctx.ignoreApp'
  | 'ctx.delete'
  | 'ql.pin'
  | 'ql.pinImage'
  | 'ql.edit'
  | 'ql.done'
  | 'ql.extract'
  | 'ql.plain'
  | 'ql.paste';

const ZH_CN: Record<I18nKey, string> = {
  'app.history': '剪贴板历史',
  'app.searchPlaceholder': '搜索历史、标题、OCR 文字...',
  'app.newCard': '新建卡片 (Ctrl+N)',
  'app.settings': '偏好设置',
  'app.paused': '已暂停监听',
  'app.active': '监听中',
  'app.type.all': '全部类型',
  'app.type.favorite': '星标置顶',
  'app.type.text': '纯文本',
  'app.type.code': '代码',
  'app.type.link': '链接',
  'app.type.image': '图片',
  'app.type.color': '颜色',
  'app.type.files': '文件',
  'settings.title': 'LikePaste · 偏好设置',
  'settings.save': '保存设置',
  'settings.close': '关闭',
  'settings.language': '界面显示语言',
  'settings.languageDesc': '切换主面板、设置、预览与桌面便签的显示语言（托盘菜单重启后生效）',
  'settings.group.basic': '基础配置',
  'settings.group.auto': '自动化与数据',
  'settings.group.help': '帮助',
  'settings.tab.general': '通用与外观',
  'settings.tab.features': '功能模块',
  'settings.tab.overlays': '悬浮窗与提醒',
  'settings.tab.layout': '窗口与尺寸',
  'settings.tab.rules': '智能规则',
  'settings.tab.shortcuts': '快捷键',
  'settings.tab.privacy': '隐私与存储',
  'settings.tab.stats': '数据统计',
  'settings.tab.guide': '使用指南',
  'settings.sub.general': '主题配色、语言、启动交互与格式回放偏好',
  'settings.sub.features': '按需开关进阶模块，保持日常极简轻量与低内存占用',
  'settings.sub.overlays': '统一配置智能动作、图片快捷浮窗与复制轻提示的位置与时长',
  'settings.sub.layout': '切换 6 种界面形态并微调面板、卡片与预览窗口尺寸',
  'settings.sub.rules': '按来源应用或关键词自动归类看板、净化链接与设置脱敏',
  'settings.sub.shortcuts': '自定义全局呼出、粘贴栈与面板操作热键',
  'settings.sub.privacy': '忽略敏感应用、自动清理策略与完整数据导出 / 导入备份',
  'settings.sub.stats': '本地离线剪贴板使用习惯与类型分布概览',
  'settings.sub.guide': '新手引导开关、核心功能亮点、快捷键速查与进阶技巧',
  'newCard.title': '新建自定义卡片',
  'newCard.cardTitlePlaceholder': '自定义标题（可选，支持直接搜索）',
  'newCard.contentPlaceholder': '输入内容，支持 Markdown 标题、待办 - [ ]、代码块或 LaTeX 公式...',
  'newCard.pinboard': '归属看板',
  'newCard.pinboardNone': '仅存历史',
  'newCard.pinAfterCreate': '创建后立即钉到桌面',
  'newCard.create': '创建卡片',
  'newCard.cancel': '取消',
  'pin.toCapsule': '转为胶囊',
  'pin.expand': '展开卡片',
  'pin.topmost': '置顶悬浮',
  'pin.normalLayer': '普通层级',
  'pin.copy': '复制内容',
  'pin.edit': '编辑',
  'pin.done': '完成',
  'pin.close': '关闭桌面卡片',
  'pin.liveText': '选字模式',
  'pin.nativeSize': '100% 原图大小',
  'pin.renameCapsule': '重命名胶囊',
  'ctx.pinCard': '钉到桌面',
  'ctx.pinCapsule': '转为胶囊',
  'ctx.paste': '立即粘贴',
  'ctx.pastePlain': '纯文本粘贴',
  'ctx.copyOnly': '仅复制',
  'ctx.preview': '预览',
  'ctx.star': '置顶',
  'ctx.unstar': '已置顶',
  'ctx.stack': '队列',
  'ctx.inStack': '已入队',
  'ctx.edit': '编辑',
  'ctx.qr': '二维码',
  'ctx.scratchpad': '摘录到收集箱',
  'ctx.editImage': '编辑图片',
  'ctx.similarImages': '查找相似图片',
  'ctx.openLink': '浏览器打开',
  'ctx.revealFile': '定位文件',
  'ctx.textTransform': '文本转换粘贴',
  'ctx.pinboard': '归类到看板',
  'ctx.sensitive': '设为敏感脱敏',
  'ctx.unmask': '取消敏感脱敏',
  'ctx.ignoreApp': '忽略来源应用',
  'ctx.delete': '删除',
  'ql.pin': '钉桌面',
  'ql.pinImage': '贴图',
  'ql.edit': '编辑',
  'ql.done': '完成',
  'ql.extract': '提字',
  'ql.plain': '纯文本',
  'ql.paste': '粘贴',
};

const EN_US: Record<I18nKey, string> = {
  'app.history': 'History',
  'app.searchPlaceholder': 'Search history, titles, OCR text...',
  'app.newCard': 'New Card (Ctrl+N)',
  'app.settings': 'Preferences',
  'app.paused': 'Paused',
  'app.active': 'Active',
  'app.type.all': 'All Types',
  'app.type.favorite': 'Starred',
  'app.type.text': 'Text',
  'app.type.code': 'Code',
  'app.type.link': 'Links',
  'app.type.image': 'Images',
  'app.type.color': 'Colors',
  'app.type.files': 'Files',
  'settings.title': 'LikePaste · Preferences',
  'settings.save': 'Save',
  'settings.close': 'Close',
  'settings.language': 'Display Language',
  'settings.languageDesc': 'Switch UI language across panels, preview, and desktop cards (tray updates on restart)',
  'settings.group.basic': 'General',
  'settings.group.auto': 'Automation & Data',
  'settings.group.help': 'Help',
  'settings.tab.general': 'General & Look',
  'settings.tab.features': 'Feature Modules',
  'settings.tab.overlays': 'Overlays & Alerts',
  'settings.tab.layout': 'Layout & Size',
  'settings.tab.rules': 'Smart Rules',
  'settings.tab.shortcuts': 'Shortcuts',
  'settings.tab.privacy': 'Privacy & Storage',
  'settings.tab.stats': 'Statistics',
  'settings.tab.guide': 'User Guide',
  'settings.sub.general': 'Theme, display language, startup behavior, and paste format preferences',
  'settings.sub.features': 'Enable advanced modules on demand to stay fast and lightweight',
  'settings.sub.overlays': 'Configure positions, durations, and quiet options for all floating overlays',
  'settings.sub.layout': 'Switch between 6 layout modes and tune panel, card, and preview dimensions',
  'settings.sub.rules': 'Auto-route clips to pinboards, strip tracking params, and protect secrets',
  'settings.sub.shortcuts': 'Customize global triggers, paste stack, and panel hotkeys',
  'settings.sub.privacy': 'Ignore sensitive apps, auto-cleanup retention, and full JSON backup',
  'settings.sub.stats': 'Local offline clipboard analytics and type breakdown',
  'settings.sub.guide': 'Novice hints toggle, key highlights, shortcuts cheat sheet, and pro tips',
  'newCard.title': 'New Custom Card',
  'newCard.cardTitlePlaceholder': 'Custom title (optional, searchable)',
  'newCard.contentPlaceholder': 'Write text, Markdown headings, tasks - [ ], code, or LaTeX math...',
  'newCard.pinboard': 'Pinboard',
  'newCard.pinboardNone': 'History only',
  'newCard.pinAfterCreate': 'Pin to desktop immediately',
  'newCard.create': 'Create Card',
  'newCard.cancel': 'Cancel',
  'pin.toCapsule': 'Collapse to Capsule',
  'pin.expand': 'Expand Card',
  'pin.topmost': 'Always on Top',
  'pin.normalLayer': 'Normal Window',
  'pin.copy': 'Copy',
  'pin.edit': 'Edit',
  'pin.done': 'Done',
  'pin.close': 'Close Desktop Card',
  'pin.liveText': 'Live Text',
  'pin.nativeSize': '100% Native Size',
  'pin.renameCapsule': 'Rename Capsule',
  'ctx.pinCard': 'Pin to Desktop',
  'ctx.pinCapsule': 'To Capsule',
  'ctx.paste': 'Paste Now',
  'ctx.pastePlain': 'Paste Plain Text',
  'ctx.copyOnly': 'Copy Only',
  'ctx.preview': 'Preview',
  'ctx.star': 'Star',
  'ctx.unstar': 'Starred',
  'ctx.stack': 'Stack',
  'ctx.inStack': 'Queued',
  'ctx.edit': 'Edit',
  'ctx.qr': 'QR',
  'ctx.scratchpad': 'Add to Inbox',
  'ctx.editImage': 'Edit Image',
  'ctx.similarImages': 'Find Similar Images',
  'ctx.openLink': 'Open in Browser',
  'ctx.revealFile': 'Reveal in Explorer',
  'ctx.textTransform': 'Transform & Paste',
  'ctx.pinboard': 'Move to Pinboard',
  'ctx.sensitive': 'Mark Sensitive',
  'ctx.unmask': 'Unmark Sensitive',
  'ctx.ignoreApp': 'Ignore Source App',
  'ctx.delete': 'Delete',
  'ql.pin': 'Pin',
  'ql.pinImage': 'Pin',
  'ql.edit': 'Edit',
  'ql.done': 'Done',
  'ql.extract': 'Extract',
  'ql.plain': 'Plain',
  'ql.paste': 'Paste',
};

export function translate(lang: AppLanguage | string | undefined, key: I18nKey): string {
  const isEn = typeof lang === 'string' && lang.toLowerCase().startsWith('en');
  return isEn ? EN_US[key] : ZH_CN[key];
}
