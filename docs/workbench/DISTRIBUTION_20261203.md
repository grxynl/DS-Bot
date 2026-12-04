# 外网下载与应用更新（2026-12-03）

## 已上线入口

- 下载页：<https://api.grxynl.com/aiapp/>
- 安装包：<https://api.grxynl.com/aiapp/releases/0.4.6/AI-Workbench-0.4.6-android.apk>
- 更新清单：<https://api.grxynl.com/aiapp/latest-android.json>
- 校验文件：<https://api.grxynl.com/aiapp/releases/0.4.6/SHA256SUMS.txt>

版本0.4.6 / code400699，包名 `app.datacenter.mobile`。APK 40,849,874 bytes，
SHA-256 `e1618ab66296cb29f2fbc272e9872f2ffedae9bcfe19da151647847c44c6ebed`。
原正式证书SHA-256仍为 `fbd33fd5ae30814e2cf9e5ed0bc4746ff18eda8284f68e05815f18497a10e972`。
APK构建源码提交 `9fe2bdea0b7f4f30c9e16889009c2bc2e4c2b347`。

0.4.6统一App密钥登录已发布，公网完整APK大小与SHA-256验证通过，0.4.5能识别0.4.6，
0.4.6报告最新。版本身份与多设备验证见[0.4.6回执](RELEASE_0.4.6_20261204.md)。
0.4.4发布时的短时SSH/隧道故障已恢复，历史记录见[0.4.4回执](RELEASE_0.4.4_20261203.md)。

## 服务器与域名

部署主机 `grx@192.168.0.106`，独立根目录 `/home/grx/deploy/ai-workbench`：

- `compose.yaml`：固定镜像/运行参数，容器 `ai-workbench-download`，重启策略unless-stopped。
- `config/nginx.conf` 与 `config/publish.py`：静态服务和发布器。
- `public/releases/<version>`：不可变APK、SHA256SUMS.txt和release.json。
- `public/latest-android.json`：最后原子切换的当前版本清单，HTTP `no-store`。
- 下载源站监听 `127.0.0.1:18880`；现有Cloudflare Tunnel使用 `api.grxynl.com` 的
  `^/aiapp(/.*)?$` 路径规则交给独立网关 `127.0.0.1:18882`，网关保留下载路径转发。
- `public/web/` 托管浏览器客户端，公网路径 `/aiapp/web/`，构建时明确配置同一资源前缀。
  AI团队、受保护管理页和私有中转见 [106部署回执](SERVER_20261203.md)。

未改根域名占位页和stock.grxynl.com路由。Tunnel系统与用户配置都已同步，配置验证通过，
服务active；原Stock网页外网200。下载容器只读挂载发布目录、uid1000、无额外能力，health为healthy。
复用服务器已有、核验为nginx1.26.3的固定镜像ID。默认Docker地址池已满，独立容器使用bridge，
仅映射loopback端口；不创建新子网，不修改业务容器。

旧 `app.grxynl.com` 入口已从Tunnel移除，返回404；API根路径与 `/aiapp-test/` 也返回404，
下载服务不会吞掉其他API路径。`/aiapp` 跳转到 `/aiapp/`，后者内部转到明确的HTML文件位置，
避免Nginx对目录URL的文件alias追加index而返回500。跳转使用相对Location，保留公网HTTPS与端口，
不暴露Tunnel后的内部HTTP端口。

## 更新行为

0.4.2默认启用 `https://api.grxynl.com/aiapp` 更新源。启动和回到前台时自动检查，成功结果4小时节流；
“我的 → 应用更新”始终支持手动检查，未配对AI电脑也可打开。
更新清单必须匹配包名、合法大小、SHA-256和同源HTTPS下载地址；错误清单/网络故障明确报错，
不会降级到GitHub或误称最新。下载时流式验证SHA-256，交由Android系统确认安装，系统继续校验签名。

0.4.0首版关闭了更新通道，0.4.1内置旧域名；已安装这两个版本的设备需手动覆盖安装一次0.4.3。
之后从App内检查并下载安装；不能静默绕过Android授权或安装确认。保留原签名和包名，
不需要卸载现有应用。

0.4.3将HTTP状态、网络失败和无效清单区分显示，并给出实际请求的清单地址。支持误填完整
`latest-android.json`地址时自动归一，提供“恢复默认更新地址并重试”。用户手机此前报错的具体网络原因
没有真机证据，不能把有效清单检查当成其手机已恢复。

## 0.4.3验证与下载截断修复

- 签名验证v2/v3通过，aapt确认包名、versionName0.4.3和versionCode400399，正式签名与旧版一致。
- 清单200且无缓存；实际App更新解析逻辑请求线上清单：current0.4.2→available0.4.3，current0.4.3→up-to-date。
- 本机完整下载连续两次在约4.3MB被截断。网关日志有`pwritev()`短写，原因是慢客户端令代理临时缓冲超过
  网关`/tmp`的16MB配额。`scripts/workbench/server/nginx.conf`下载路由改为`proxy_buffering off`；
  通过`nginx -t`和reload后，经同一公网HTTPS链路完整下载40,814,004 bytes，SHA-256与已签名APK一致。
  下载流直接计算hash，不生成额外安装包副本；TLS完整验证，DNS按下述已确认公网IP解析。
- 网页已发布相同版本，真实公网配对及管理交互通过；原手机配对保留。
- 无Android真机连接，系统安装确认、手机DNS/网络、锁屏通知和OEM保活没有真机通过结论。

## 0.4.2迁移验证（历史）

- 0.4.1发布前移动完整测试293/293；本次0.4.2地址变更TypeScript及更新/存储/发布/打包相关测试29/29、发布器2/2通过。
- 实际release APK构建、包名/versionCode/versionName检查、签名校验通过，APK内Expo配置同为0.4.2；
  编译后的JS包含新更新源且不含旧域名。
- 从服务器经公网HTTPS流式下载完整40,775,589 bytes，耗时47.8秒，不另存代码或安装包副本；
  SHA-256与本地一致。本机同项首次校验因慢速链路在180秒超时，没有将不完整下载判为通过。
- APK HEAD200、Range206，版本文件不可变缓存，latest无缓存。
- App实际更新解析代码使用新更新源请求线上清单：current0.4.1→available0.4.2；current0.4.2→up-to-date。
  此项验证版本识别逻辑，不表示内置旧域名的0.4.1能自行发现新地址。
- Chrome390px检查公网下载页及全部链接，下载/校验/清单均位于 `/aiapp/`；未配对App的更新入口
  可打开，显示v0.4.2及新更新源。
- 无Android真机连接；系统确认安装与厂商设备行为未作真机通过声明。

本机网卡默认DNS包含185.222.223.107，返回27.124.*并引发证书错误。
1.1.1.1与223.5.5.5均解析104.21.30.165/172.67.173.62；迁移时服务器默认解析也有短时失败。
本轮外网验证显式使用公共DNS给出的地址并保留完整TLS校验；没有关闭证书验证或改系统DNS。

## 后续发布

1. 更新fork版本/发布说明，按原签名生成clean APK，并用apksigner与aapt2核验。
2. 生成元数据：version、versionCode、packageName、size、sha256、signerSha256、sourceCommit、notes。
3. 通过SSH/SFTP上传APK和元数据到该服务的incoming目录（不放密码或签名私钥）。
4. 运行 `python3 config/publish.py --root public --apk incoming/<apk> --metadata incoming/<json>`。
   发布器拒绝版本回退、同版本改内容、错包名/签名身份或上传hash错误；清单最后切换。
5. 回读外网清单、完整APK hash，运行旧版/当前版更新检查。仅发布内容不需要重启业务服务。

## GitHub Fork状态

此前调用Fork接口返回403 `Resource not accessible by personal access token`。
2026-12-03用户已创建 <https://github.com/grxynl/DS-Bot>，已验证远端并设置为origin，官方upstream保留。
用户随后完成GitHub授权，产品分支 `codex/ai-project-workbench` 已成功推送。
下载与更新服务不依赖Git推送认证。
