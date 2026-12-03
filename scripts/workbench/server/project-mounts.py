"""生成明确的项目源码挂载，不开放部署凭据、数据或数据库目录。"""
import json
from pathlib import Path

ROOT = Path('/home/grx/deploy/ai-workbench')
DIRECTORIES = ('src', 'scripts', 'docs', 'tests', 'web', 'console', 'context', 'migrations', 'integrations')
FILES = ('README.md', 'AGENTS.md', 'llms.txt', 'pyproject.toml', 'uv.lock', 'package.json')


def main():
    mounts = []
    index = ['# 106 项目目录', '', '设备：ai-workbench-106（192.168.0.106）。',
             '开发目录由用户选择只读、工作区读写或管理员权限。发布源码只读。',
             '此映射只开放列明的源码和说明文件；数据、部署凭据、数据库、Docker socket 不在容器内。',
             '开发目录包含已有未提交改动，修改前先检查，禁止重置或覆盖。', '',
             '项目执行权限在 App → 项目详情配置；目录存在不代表业务 API 或生产运维权限已授权。', '']
    for name, checkout in [('StockPro', 'A00_stockPro'), ('DataCenter', 'dataCenter')]:
        for kind, source, readonly in [
            ('dev', Path('/home/grx/projects/dev') / checkout, False),
            ('published', Path('/home/grx/deploy') / ('current-stockpro' if name == 'StockPro' else 'current-datacenter'), True),
        ]:
            source = source.resolve(strict=True)
            local = ROOT / 'workspace' / 'projects' / kind / name
            local.mkdir(parents=True, exist_ok=True)
            target = '/workspace/projects/' + kind + '/' + name
            index.append(f'- {name} {kind}：`{target}` ← `{source}`（{"只读" if readonly else "可按权限读写"}）')
            for child in (*DIRECTORIES, *FILES):
                path = source / child
                if not path.exists():
                    continue
                # 仅绑定源根内的显式路径；拒绝顶层符号链接越界。
                resolved = path.resolve(strict=True)
                if not resolved.is_relative_to(source):
                    raise ValueError(f'Project mount escapes source: {child}')
                mounts.append({'type': 'bind', 'source': str(path), 'target': target + '/' + child, 'read_only': readonly})
    (ROOT / 'workspace' / 'PROJECTS.md').write_text('\n'.join(index) + '\n', encoding='utf-8')
    (ROOT / 'workspace' / 'AGENTS.md').write_text('# 工作区入口\n\n先读 PROJECTS.md 获取本设备的实际项目路径。\n不要在 /home/grx 下猜测路径；项目在 /workspace/projects/dev 与 /workspace/projects/published。\n未挂载的数据与凭据不代表业务服务异常，应报告尚无访问权限。\n', encoding='utf-8')
    (ROOT / 'projects-compose.json').write_text(json.dumps({'services': {'team': {'volumes': mounts}}}, indent=2) + '\n')
    print(json.dumps({'projectRoots': 4, 'mounts': len(mounts), 'codeCopied': False}))


if __name__ == '__main__':
    main()
