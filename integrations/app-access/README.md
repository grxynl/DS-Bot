# App 登录与设备目录

此服务是个人部署的统一入口：App 密钥登录后获取已登记电脑。每个 App 安装保留自己的
X25519 身份和独立会话；不把所有手机伪装成同一个客户端。目录中没有接入密钥；首次连接
未配对电脑时，App 才向 `/connect` 领取对应 phone/browser 凭据，通过原有 Noise 通道配对。

106 使用 `scripts/workbench/server/compose.yaml` 中的 `access` 服务，监听
`127.0.0.1:18886`。网关提供 `https://api.grxynl.com/aiapp/access/`；所有客户端请求为 POST
JSON，固定 HTTPS 地址，禁用重定向和缓存。浏览器只接受同源 Origin，不能领取手机权限。
密码计算使用 scrypt，错误登录按地址 5 次 / 15 分钟限制，最多同时计算 2 个密码。

私有目录 `access-data`（0700）保存 `seal.key` 和 `access.json`（0600）。密码保存加盐摘要，
会话只保存 SHA-256 摘要，主机接入信息使用 AES-256-GCM 封存。`access-code` 挂载代码和
现有生成的 `ds-bot/link.js`，无额外 npm 依赖。凭据不能进入源码、日志、发布物和 Git。

## 管理配置

停止 access 服务后，以 uid1000 调用 `configure.mjs`，通过 stdin 传入 JSON：
`password` 可选，`hosts` 为 `{ label, phoneKey, browserKey }` 数组。
实际内容应由内存中的管理脚本或密码输入构造；不要把秘密直接写入命令参数或临时文件。
主机凭据由该主机已有认证管理 API `phone-key-create` 返回。此操作会轮换该主机的可复用
接入密钥，但不移除已有配对。每个主机只有一个目录项；添加新电脑属于管理员安装动作。
App 无公开主机注册接口，不代理任意地址。

配置完成后重新启动 access 服务。提供 `password` 会使所有 App 登录会话失效；仅更新
`hosts` 保留会话。会话有效期 90 天，同一安装重新登录替换自己的旧会话，其他手机不受影响。
登录会话注销或密码轮换不撤销主机侧已经建立的配对。丢失手机时，还需在每台电脑的设备管理
移除对应身份；主机撤销清单阻止原身份再次使用可复用密钥连接。

App 退出会清除本安装的会话和目录管理设备。手动配对仍保留。离线电脑保留在目录里；
设备列表中的“未连接”表示当前 App 未选中该电脑，不是全局在线探测。已有目录在登录服务
不可达时仍可用于已配对电脑连接。服务器不保存项目聊天，项目配置也不由目录同步。

## 本机后台服务

Windows 使用 `scripts/workbench/start-background.ps1` 启动独立 profile，数据在
`.ds-bot-local/data`，loopback18789。`background-host.mjs` 调用 App 的公开启动入口，
不修改 DSH 内部包；不会转发或保存引擎原始启动日志，认证 URL 只通过 IPC 传给进程内管理脚本。
后台团队与 Electron 前台不能同时运行同一数据目录，避免双重调度和中转互踢。
本次已注册用户登录触发的 `AI Workbench Windows Host` 任务；电脑关机或断网时无法执行任务。

验证：`node --test integrations/app-access/access.test.mjs`；移动端对应测试
`mobile/src/workbench/app-access.test.ts`，另用真实客户端身份验证公网 HTTPS 和 Noise RPC。
