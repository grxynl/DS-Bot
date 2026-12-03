# 0.4.4 网站入口与返回导航交付

代码与签名安装包已发布到106，下载页、Web和更新清单已切换0.4.4。构建源码为
`81f21a1d7ba6e2757d73ecf96a9d2bfd1e5709d3`，已推送产品分支。
106在准备发布时发生短时无响应，恢复后完成发布；下方记录故障与恢复，不把初次受阻状态当作最终状态。

## 产品行为

- 项目卡片新增“打开网站”，无需先连接Bot。StockPro默认入口为
  <https://stock.grxynl.com/>；DataCenter复用既有入口
  <https://122.51.166.38:8443/>。旧记录地址为空时也使用这两个已核实入口，用户保存的自定义有效地址优先。
- Android内嵌WebView保留Cookie、DOM存储和HTTP缓存，使用`LOAD_DEFAULT`遵守站点过期/重验规则，
  不强制缓存行情或接口数据。保留最近两个网站的WebView和历史，切换标签或关闭网站视图后可继续；
  系统回收进程后重新加载，登录是否有效由网站会话期限决定。网页端继续使用浏览器标签。
- 原生网站工具栏提供返回上一页、刷新和关闭。Android系统返回依次关闭弹层/侧栏、退网页历史、
  关闭网站、取消项目编辑、退项目关联层级、回首页；仅首页弹出“返回桌面？”确认，取消继续使用。
  配对页返回取消配对；RN Modal继续通过`onRequestClose`关闭。
- 设置和任务页面保留原标签及项目，返回不再强制切到聊天。已配对首页为“对话”，未配对首页为“项目”。
  隐藏项目/网站不拦截其他页面的返回事件。
- 未修改Bot运行镜像、模型、任务、生产网站源码或隧道配置。发布前宿主故障恢复后重启cloudflared服务，恢复公网连接。

## 验证

- 移动测试299/299通过；本轮返回分派/网站默认地址定向5/5通过，TypeScript通过。
- 原生组件探针实际加载`AppBackProvider`和`BusinessBrowser`，模拟原生WebView与BackHandler：
  网页历史、侧栏、项目详情/列表、首页、重复返回不叠加确认框、取消、确认退出均通过。
  该探针不是Android系统实测。
- 真实Chrome390×844：两个项目网站弹出并加载；未配对项目详情可用，关联项目逐层返回；切标签保留项目；
  设置返回原标签，已配对任务编辑返回原项目，页面运行错误0。临时浏览器配对已撤销。
- 原生WebView14.0.1源码确认Android通过`doUpdateVisitedHistory`上报`canGoBack`，页面完成会flush Cookie。
  没有注入账号、令牌、JS桥接或绕过HTTPS证书验证。
- Expo web导出、Android arm64 release构建成功，aapt包身份和apksigner v2/v3验证成功。
- 当前无adb设备、无AVD；Android物理返回手势、安装覆盖和真实业务登录跨重启持久性未作真机通过声明。

## 已发布包

| 字段 | 值 |
| --- | --- |
| 版本 | 0.4.4 / versionCode400499 |
| 包名 | `app.datacenter.mobile` |
| APK | `mobile/android/app/build/outputs/apk/release/app-release.apk` |
| 大小 | 40,820,907 bytes |
| SHA-256 | `cffe91114bd5d2c143d4ca6a28f94e69196e23dfd4e23475e505fb83868039e9` |
| 签名SHA-256 | `fbd33fd5ae30814e2cf9e5ed0bc4746ff18eda8284f68e05815f18497a10e972` |

签名与原应用一致，支持覆盖安装。构建日志、发布元数据和本地验证脚本位于忽略目录`.local-artifacts/`。
新的带hash网页资源、index.html和latest-android.json均已发布。下载入口：
<https://api.grxynl.com/aiapp/releases/0.4.4/AI-Workbench-0.4.4-android.apk>。

## 发布时宿主故障与恢复

22:22前后（Asia/Shanghai），106可ping、TCP可建立，但SSH不发握手，Stock LAN HTTP无响应，
Cloudflare入口530。22:32恢复后读取的load为98.47/219.70/142.35，内存PSI avg300 some67.66/full61.08，
说明近期宿主承受明显资源压力；未识别到具体责任进程，不能归因于某个项目。四个AI容器仍healthy，
Stock LAN和DataCenter独立HTTPS入口恢复。cloudflared虽active却持续QUIC/DNS timeout，
通过systemctl重启该服务后重新注册多条连接，Stock和更新公网入口恢复200。

按原流程上传APK与元数据并发布，保持不可变版本文件与清单原子切换。公网真实App更新解析：
current0.4.3→available0.4.4，current0.4.4→up-to-date。发布后的390px真实网页完整流程再次通过，pageerror0。
本机直连完整下载因慢链路在180秒超时（收到8,857,063 bytes），未将其视为通过；改用用户已有本地HTTP代理，
通过同一公网HTTPS地址完整下载40,820,907 bytes，SHA-256与签名APK一致，全程保留TLS验证且不另存APK副本。
本轮没有重启业务容器或Bot团队，用户配对保留。宿主高负载原因需单独追踪，不能据本次恢复称其根因已修复。
