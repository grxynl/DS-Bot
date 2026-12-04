"""发布已签名APK到独立下载目录；不可变文件先落地，版本清单最后切换。"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

EXPECTED_SIGNER = "fbd33fd5ae30814e2cf9e5ed0bc4746ff18eda8284f68e05815f18497a10e972"
PACKAGE = "app.datacenter.mobile"


def publish(root: Path, apk: Path, metadata: dict, origin: str) -> dict:
    """核对固定包身份和哈希，将版本目录作为只读文件集合发布。"""
    version = metadata.get("version", "")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Invalid version")
    if metadata.get("packageName") != PACKAGE or metadata.get("signerSha256") != EXPECTED_SIGNER:
        raise ValueError("Unrecognized package or signing identity")
    if origin != "https://api.grxynl.com/aiapp":
        raise ValueError("Unexpected distribution origin")
    size = apk.stat().st_size
    if not 0 < size <= 256 * 1024 * 1024:
        raise ValueError("APK size outside publishing bounds")
    with apk.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != metadata.get("sha256") or size != metadata.get("size"):
        raise ValueError("Uploaded APK identity mismatch")
    root.mkdir(parents=True, exist_ok=True)
    manifest_path = root / "latest-android.json"
    old = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
    version_tuple = lambda value: tuple(int(part) for part in value.split("."))
    if old and version_tuple(old["version"]) > version_tuple(version):
        raise ValueError("Refusing to downgrade current release")
    if old and old["version"] == version and old["sha256"] != digest:
        raise ValueError("A published version cannot change its content")
    name = f"AI-Workbench-{version}-android.apk"
    release = root / "releases" / version
    release.mkdir(parents=True, exist_ok=True)
    final_apk = release / name
    if final_apk.exists():
        with final_apk.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("Immutable release already contains another APK")
    else:
        os.replace(apk, final_apk)
    manifest = {
        **metadata,
        "apkName": name,
        "apkUrl": f"{origin}/releases/{version}/{name}",
        "releasePageUrl": origin + "/",
        "publishedAt": old["publishedAt"] if old and old["version"] == version else datetime.now(timezone.utc).isoformat(),
    }
    (release / "SHA256SUMS.txt").write_text(f"{digest}  {name}\n", encoding="utf-8")
    (release / "release.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    page = landing(manifest)
    page_tmp = root / ".index.pending"
    page_tmp.write_text(page, encoding="utf-8")
    os.replace(page_tmp, root / "index.html")
    staged = root / ".latest.pending"
    with staged.open("w", encoding="utf-8") as stream:
        json.dump(manifest, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(staged, manifest_path)
    return manifest


def landing(manifest: dict) -> str:
    """生成不依赖外部脚本或字体的手机友好下载页。"""
    version = html.escape(manifest["version"])
    url = html.escape(manifest["apkUrl"], quote=True)
    digest = html.escape(manifest["sha256"])
    size = manifest["size"] / 1024 / 1024
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f4f5f0"><title>AI Workbench · 下载</title>
<style>*{{box-sizing:border-box}}body{{margin:0;background:#f4f5f0;color:#17231e;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}}main{{max-width:980px;margin:auto;padding:34px 24px 60px}}nav{{display:flex;justify-content:space-between;align-items:center;padding-bottom:64px}}.brand{{font-weight:650;letter-spacing:-.4px}}.pill{{font-size:12px;border:1px solid #bac9bd;padding:7px 12px;border-radius:20px;color:#365943}}.eyebrow{{font-size:12px;letter-spacing:3px;color:#617466}}h1{{font-size:clamp(42px,8vw,76px);font-weight:600;letter-spacing:-3px;line-height:1.12;max-width:680px;margin:22px 0}}.intro{{font-size:18px;line-height:1.8;max-width:620px;color:#59675d}}.download{{display:inline-flex;text-decoration:none;gap:24px;align-items:center;background:#183f2b;color:white;padding:18px 24px;border-radius:12px;font-weight:600;margin:22px 0 12px}}.meta{{font-size:13px;color:#67756b}}.features{{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin:60px 0 40px;border-top:1px solid #d4dcd3;padding-top:28px}}.features strong{{display:block;font-size:17px;margin:10px 0}}.features p{{font-size:14px;color:#617063;line-height:1.8}}.num{{font-family:monospace;font-size:12px;color:#7b8d7e}}details{{border:1px solid #d4dcd3;border-radius:10px;padding:16px;font-size:13px;line-height:1.8}}summary{{cursor:pointer;font-weight:600}}code{{word-break:break-all;font-size:12px}}a{{color:#235538}}footer{{color:#768477;font-size:12px;margin-top:32px}}@media(max-width:620px){{nav{{padding-bottom:40px}}h1{{letter-spacing:-2px}}.features{{grid-template-columns:1fr;gap:4px;margin-top:40px}}.intro{{font-size:16px}}}}</style></head><body><main>
<nav><span class="brand">AI Workbench</span><span class="pill">Android · v{version}</span></nav>
<div class="eyebrow">YOUR AI, YOUR PROJECTS</div><h1>让 AI 工作，<br>让进展看得见。</h1>
<p class="intro">与 AI 对话、查看项目、跟进任务。把 StockPro、DataCenter 和更多项目，放进同一个工作台。</p>
<a class="download" href="{url}">下载 Android 安装包 <span>↓</span></a>
<div class="meta">v{version} · {size:.1f} MB · Android 7+ · arm64</div>
<section class="features"><article><span class="num">01 / CONVERSATION</span><strong>对话与协作</strong><p>连接电脑上的 Bot 团队，随时查看进度、回复问题、处理审批。</p></article><article><span class="num">02 / PROJECTS</span><strong>项目与自检</strong><p>按项目配置数据入口和 AI 会话，手动巡检或安排每日任务。</p></article><article><span class="num">03 / UPDATES</span><strong>持续更新</strong><p>App 自动检查新版本。进入“我的 → 应用更新”，下载并确认安装。</p></article></section>
<details><summary>安装、登录与校验</summary><p>首次安装请按 Android 提示允许此来源安装。旧版用户使用同签名包覆盖安装。打开“我的 → App 密钥登录”，输入 App 密钥，自动同步电脑与 AI 团队；换设备或重装后使用同一个密钥即可。</p><p>APK SHA-256：<br><code>{digest}</code></p><a href="/aiapp/releases/{version}/SHA256SUMS.txt">下载校验文件</a> · <a href="/aiapp/latest-android.json">版本清单</a><p>AI 执行和定时任务需要对应电脑在线；通知送达取决于系统权限与后台设置。</p></details>
<footer>AI Workbench · Based on DS Bot / Apache-2.0 · grxynl.com</footer></main></body></html>'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--apk", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--origin", default="https://api.grxynl.com/aiapp")
    args = parser.parse_args()
    result = publish(args.root, args.apk, json.loads(args.metadata.read_text(encoding="utf-8-sig")), args.origin)
    print(json.dumps({key: result[key] for key in ["version", "sha256", "size", "apkUrl"]}, ensure_ascii=False))
