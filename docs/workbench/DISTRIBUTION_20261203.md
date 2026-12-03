# 外网下载与应用更新（2026-12-03）

## 已上线入口

- 下载页：<https://app.grxynl.com/>
- 安装包：<https://app.grxynl.com/releases/0.4.1/AI-Workbench-0.4.1-android.apk>
- 更新清单：<https://app.grxynl.com/latest-android.json>
- 校验文件：<https://app.grxynl.com/releases/0.4.1/SHA256SUMS.txt>

版本0.4.1 / code400199，包名 `app.datacenter.mobile`。APK 40,775,158 bytes，
SHA-256 `82b06581502cad7e7b2f5316f1cac27972da722f666c1dddc2bdc142d0c1aad0`。
原正式证书SHA-256仍为 `fbd33fd5ae30814e2cf9e5ed0bc4746ff18eda8284f68e05815f18497a10e972`。
构建源码提交 `ac353b631a39f90177420a1414a79a32f620a0cb`，本机工作树clean。

## 服务器与域名

部署主机 `grx@192.168.0.106`，独立根目录 `/home/grx/deploy/ai-workbench`：

- `compose.yaml`：固定镜像/运行参数，容器 `ai-workbench-download`，重启策略unless-stopped。
- `config/nginx.conf` 与 `config/publish.py`：静态服务和发布器。
- `public/releases/<version>`：不可变APK、SHA256SUMS.txt和release.json。
- `public/latest-android.json`：最后原子切换的当前版本清单，HTTP `no-store`。
- 监听 `127.0.0.1:18880`；现有Cloudflare Tunnel新增app.grxynl.com入口。

未改根域名占位页和stock.grxynl.com路由。Tunnel系统与用户配置都已同步，配置验证通过，
服务active；原Stock网页外网200。下载容器只读挂载发布目录、uid1000、无额外能力，health为healthy。
复用服务器已有、核验为nginx1.26.3的固定镜像ID。默认Docker地址池已满，独立容器使用bridge，
仅映射loopback端口；不创建新子网，不修改业务容器。

## 更新行为

0.4.1默认启用专属更新源。启动和回到前台时自动检查，成功结果4小时节流；
“我的 → 应用更新”始终支持手动检查，未配对AI电脑也可打开。
更新清单必须匹配包名、合法大小、SHA-256和同源HTTPS下载地址；错误清单/网络故障明确报错，
不会降级到GitHub或误称最新。下载时流式验证SHA-256，交由Android系统确认安装，系统继续校验签名。

0.4.0首版关闭了更新通道，因此已经安装0.4.0的设备需手动安装一次0.4.1。
以后从App内检查并下载安装；不能静默绕过Android授权或安装确认。

## 验证

- TypeScript通过；移动完整测试293/293；发布器2/2。
- 实际release APK构建、包名/versionCode/versionName检查、签名校验通过，APK内Expo配置同为0.4.1。
- 从公网HTTPS流式下载完整40,775,158 bytes，不另存代码或安装包副本；SHA-256与本地一致。
- APK HEAD200、Range206，版本文件不可变缓存，latest无缓存。
- App实际更新解析代码请求线上清单：current0.4.0→available0.4.1；current0.4.1→up-to-date。
- Chrome390px检查公网下载页及下载链接，未配对App的更新入口可打开、页面无运行错误。
- 无Android真机连接；系统确认安装与厂商设备行为未作真机通过声明。

本机网卡默认DNS包含185.222.223.107，返回27.124.*并引发证书错误。
1.1.1.1与223.5.5.5均解析104.21.30.165/172.67.173.62；服务器正常解析。
本机外网验证使用此正确解析并保留完整TLS校验；没有关闭证书验证或改系统DNS。

## 后续发布

1. 更新fork版本/发布说明，按原签名生成clean APK，并用apksigner与aapt2核验。
2. 生成元数据：version、versionCode、packageName、size、sha256、signerSha256、sourceCommit、notes。
3. 通过SSH/SFTP上传APK和元数据到该服务的incoming目录（不放密码或签名私钥）。
4. 运行 `python3 config/publish.py --root public --apk incoming/<apk> --metadata incoming/<json>`。
   发布器拒绝版本回退、同版本改内容、错包名/签名身份或上传hash错误；清单最后切换。
5. 回读外网清单、完整APK hash，运行旧版/当前版更新检查。仅发布内容不需要重启业务服务。

## GitHub Fork状态

本轮再次调用官方Fork接口仍返回403 `Resource not accessible by personal access token`。
账户grxynl下未搜索到DS-Bot Fork。官方历史和upstream已保留；origin仍未设置，未谎报远端Fork成功。
需要连接器获得目标仓库Fork权限，或用户创建Fork后提供地址；下载与更新服务不依赖该权限。
