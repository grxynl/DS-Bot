export const RELEASE_NOTES = [{
  version: '0.4.4',
  date: '2026-12-03',
  notes: {
    zh: { items: ['项目卡片可直接打开 StockPro 和 DataCenter 网站，保留登录、缓存与当前页面。', 'Android 返回先退网页和子页面，回到首页后确认才能退出。', '从设置或任务返回时恢复原标签和项目页面。'] },
    en: { items: ['Open StockPro and DataCenter from project cards with persistent site storage and cached pages.', 'Android Back returns through pages and asks before leaving the home screen.', 'Return from settings and tasks to the original tab and project.'] },
  },
}, {
  version: '0.4.3',
  date: '2026-12-03',
  notes: {
    zh: { items: ['设备备注与固定标识，跨设备查看报告并切换会话。', '动态只收录指定开头的报告和重要事项，通知规则可配置。', '逐层选择项目目录、保存提示词草稿、原位编辑定时任务。', '新增会话归档与恢复入口。'] },
    en: { items: ['Device aliases and identities with reports across paired computers.', 'Configurable report markers for activity and notifications.', 'Folder browsing, saved prompt drafts, schedule editing and conversation archives.'] },
  },
}, {
  version: '0.4.2',
  date: '2026-12-03',
  notes: {
    zh: { items: ['下载和应用更新统一迁至 api.grxynl.com/aiapp/。', '使用同签名安装包覆盖升级，更新入口无需配对电脑。'] },
    en: { items: ['Downloads and app updates now use api.grxynl.com/aiapp/.', 'Signed in-place upgrades remain accessible before pairing a computer.'] },
  },
}, {
  version: '0.4.1',
  date: '2026-12-03',
  notes: {
    zh: { items: ['新增 app.grxynl.com 下载与更新服务。', '应用自动检查新版本，下载经 SHA-256 校验后交由系统确认安装。', '未配对电脑时也可从“我的 → 应用更新”检查版本。'] },
    en: { items: ['Download and update distribution through app.grxynl.com.', 'Automatic version checks and SHA-256 verified downloads before Android installation.', 'App updates are accessible before pairing a computer.'] },
  },
}, {
  version: '0.4.0',
  date: '2026-12-03',
  notes: {
    zh: { items: ['原生 AI 对话、可配置项目、执行动态与个人设置。', 'StockPro 与 DataCenter 项目入口、只读自检和每日数据订阅。', '基于 DS Bot v0.4.5，保留电脑配对与团队协作。'] },
    en: { items: ['Native AI conversations, configurable projects, activity and settings.', 'StockPro and DataCenter projects, read-only inspections and daily data subscriptions.', 'Built on DS Bot v0.4.5, preserving encrypted pairing and team collaboration.'] },
  },
}]
