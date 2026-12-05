#!/usr/bin/env python3
"""用Magpie官方导出更新独立团队模型目录；不更改Bot选型或导入业务凭据。"""
import argparse
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile

import yaml


GATEWAY = 'http://127.0.0.1:3425/v1'
KEY_REF = 'WORKBENCH_MAGPIE_LOCAL_KEY'
PROVIDER_FIELDS = {
    'displayName', 'apiKeyEnv', 'api', 'baseURL', 'models', 'streamIdleTimeoutMs',
    'defaultContextWindow', 'defaultMaxTokens', 'defaultInput', 'compat',
}
MODEL_FIELDS = {'id', 'name', 'contextWindow', 'maxTokens', 'input', 'reasoningEfforts', 'compat'}


def parse_export(text):
    """只接收指定回环网关的模型定义，异常或空目录不覆盖现有配置。"""
    try:
        document = json.loads(text)
        if document.get('agent') != 'dsh':
            raise ValueError('Unexpected exported agent')
        files = [item for item in document['files'] if item.get('path') == '.dsh/settings.yaml']
        if len(files) != 1:
            raise ValueError('Expected one DSH settings export')
        settings = yaml.safe_load(files[0]['content'])
        providers = settings['llm-pi-ai']['providers']
        if not isinstance(providers, dict) or not providers or 'magpie' not in providers:
            raise ValueError('Magpie model catalog is empty')
        for provider, profile in providers.items():
            if provider not in {'magpie', 'magpie-responses'} or not isinstance(profile, dict):
                raise ValueError('Unexpected Magpie route')
            if set(profile) - PROVIDER_FIELDS:
                raise ValueError('Unsupported provider fields')
            if profile.get('baseURL') != GATEWAY or profile.get('apiKeyEnv') != KEY_REF:
                raise ValueError('Gateway or credential reference changed')
            if profile.get('api') not in {'openai-completions', 'openai-responses'}:
                raise ValueError('Unsupported model protocol')
            models = profile.get('models')
            if not isinstance(models, list) or not 1 <= len(models) <= 500:
                raise ValueError('Invalid model catalog size')
            ids = []
            for model in models:
                if not isinstance(model, dict) or set(model) - MODEL_FIELDS:
                    raise ValueError('Unsupported model fields')
                identity = model.get('id')
                if not isinstance(identity, str) or not identity.strip():
                    raise ValueError('A model has no identity')
                ids.append(identity)
            if len(ids) != len(set(ids)):
                raise ValueError('Duplicate model identities')
        return providers
    except (KeyError, TypeError, yaml.YAMLError) as error:
        raise ValueError('Malformed Magpie export') from error


def model_operations(current, desired):
    """只修改本同步器管理的模型字段，保留其他供应商、重试设置与Bot选择。"""
    operations = []
    for provider in {'magpie', 'magpie-responses'} - set(desired):
        if provider in current:
            operations.append({'op': 'unset', 'path': ['providers', provider]})
    for provider, profile in desired.items():
        previous = current.get(provider, {})
        for field, value in profile.items():
            if previous.get(field) != value:
                operations.append({'op': 'set', 'path': ['providers', provider, field], 'value': value})
    return operations


def update_profile(text, desired):
    """只重写llm-pi-ai配置行，其他行的注释和!!js表达式逐字保留且不执行。"""
    tree = yaml.compose(text)
    if tree is not None and not isinstance(tree, yaml.SequenceNode):
        raise ValueError('DSH profile must be a patch list')
    rows = tree.value if tree is not None else []
    if tree is not None and tree.flow_style and rows:
        raise ValueError('Use block-style DSH profile entries')
    matches = []
    for index, row in enumerate(rows):
        if not isinstance(row, yaml.MappingNode):
            raise ValueError('Unexpected DSH profile entry')
        ids = [value.value for key, value in row.value if key.value == 'id']
        if ids == ['llm-pi-ai']:
            matches.append((index, row))
    if len(matches) > 1:
        raise ValueError('Duplicate model settings entries')
    if matches:
        index, row = matches[0]
        entry = yaml.safe_load(yaml.serialize(row))
        lines = text.splitlines(keepends=True)
        start = sum(len(line) for line in lines[:row.start_mark.line])
        end_line = rows[index + 1].start_mark.line if index + 1 < len(rows) else len(lines)
        while end_line > row.start_mark.line + 1 and (
                not lines[end_line - 1].strip() or lines[end_line - 1].startswith('#')):
            end_line -= 1
        end = sum(len(line) for line in lines[:end_line])
    else:
        entry = {'id': 'llm-pi-ai', 'config': {'providers': {}}}
        if tree is not None and not rows:
            start, end = tree.start_mark.index, tree.end_mark.index
        else:
            start = end = len(text)
    config = entry.setdefault('config', {})
    current = config.setdefault('providers', {})
    if not isinstance(current, dict):
        raise ValueError('Unexpected provider settings')
    operations = model_operations(current, desired)
    if not operations:
        return text, 0
    for operation in operations:
        path = operation['path']
        if operation['op'] == 'unset':
            current.pop(path[1], None)
        else:
            current.setdefault(path[1], {})[path[2]] = operation['value']
    replacement = yaml.safe_dump([entry], allow_unicode=True, sort_keys=False)
    prefix = text[:start]
    if prefix and not prefix.endswith('\n'):
        prefix += '\n'
    return prefix + replacement + text[end:], len(operations)


def synchronize(magpie, profile_path, check_only=False):
    """更新公开的profile配置文件；DSH的HMR负责热加载，不依赖管理登录凭据。"""
    exported = subprocess.run([magpie, 'agent', 'config', 'dsh',
        '--gateway', GATEWAY.removesuffix('/v1'), '--key-env', KEY_REF,
        '--model', 'group/group', '--version', '0.2.2-rc.5', '--json'],
        capture_output=True, text=True, check=True, timeout=20)
    desired = parse_export(exported.stdout)
    path = Path(profile_path)
    original = path.read_text(encoding='utf-8')
    updated, changed = update_profile(original, desired)
    if changed and not check_only:
        descriptor, temporary = tempfile.mkstemp(prefix='.models-', suffix='.tmp', dir=path.parent)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8', newline='\n') as output:
                output.write(updated)
            # 界面在导出期间修改设置时保留其结果，下一轮重新读取；不盲目覆盖。
            if path.read_text(encoding='utf-8') != original:
                raise ValueError('Profile changed during model sync')
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    pending = changed if check_only else 0
    result = {'status': 'pending' if pending else 'synchronized',
              'changedFields': 0 if check_only else changed, 'pendingFields': pending,
              'models': {provider: len(profile['models']) for provider, profile in desired.items()}}
    print(json.dumps(result, ensure_ascii=False))
    if pending:
        raise ValueError('Profile model catalog does not match Magpie')


def synchronize_codex(magpie, codex_home, check_only=False):
    """同步官方 Codex 模型目录，只补目录引用，不覆盖用户模型、权限或登录配置。"""
    exported = subprocess.run([magpie, 'agent', 'config', 'codex', '--gateway',
        GATEWAY.removesuffix('/v1'), '--key-env', KEY_REF, '--model', 'group/group',
        '--version', '0.173.0', '--json'], capture_output=True, text=True, check=True, timeout=30)
    document = json.loads(exported.stdout)
    catalogs = [item for item in document.get('files', []) if item.get('path') == '.codex/magpie-models.json']
    if document.get('agent') != 'codex' or len(catalogs) != 1:
        raise ValueError('Invalid Codex catalog export')
    catalog = catalogs[0]['content']
    models = json.loads(catalog).get('models', [])
    if not models or any(not model.get('slug') for model in models):
        raise ValueError('Empty Codex catalog')
    folder = Path(codex_home)
    config_path = folder / 'config.toml'
    original = config_path.read_text(encoding='utf-8')
    if not re.search(r'^model_provider\s*=\s*"magpie"\s*$', original, re.M):
        raise ValueError('Codex provider is not Magpie')
    # 路径相对于 CODEX_HOME 解析，容器无需宿主机绝对路径。
    updated = original if re.search(r'^model_catalog_json\s*=', original, re.M) else 'model_catalog_json = "magpie-models.json"\n' + original
    if re.search(r'^model_catalog_json\s*=\s*"magpie-models.json"\s*$', updated, re.M) is None:
        raise ValueError('Codex uses another catalog; preserve it')
    changed = 0
    for path, content in [(folder / 'magpie-models.json', catalog), (config_path, updated)]:
        if path.exists() and path.read_text(encoding='utf-8') == content:
            continue
        changed += 1
        if not check_only:
            descriptor, temporary = tempfile.mkstemp(prefix='.models-', suffix='.tmp', dir=folder)
            try:
                with os.fdopen(descriptor, 'w', encoding='utf-8', newline='\n') as output:
                    output.write(content)
                os.chmod(temporary, path.stat().st_mode if path.exists() else 0o644)
                os.replace(temporary, path)
            finally:
                if os.path.exists(temporary): os.unlink(temporary)
    print(json.dumps({'codexModels': len(models), 'changedFiles': 0 if check_only else changed, 'pendingFiles': changed if check_only else 0}))
    if check_only and changed:
        raise ValueError('Codex catalog is not synchronized')


def main():
    """单次同步供部署命令和systemd timer调用；失败只输出脱敏错误类别。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--magpie', default='/home/grx/.local/bin/magpie')
    parser.add_argument('--profile', default='/home/grx/deploy/ai-workbench/team-data/profiles/web/cordis.patch.yml')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--codex-home', default='/home/grx/deploy/ai-workbench/team-data/codex')
    args = parser.parse_args()
    try:
        synchronize(args.magpie, args.profile, args.check)
        synchronize_codex(args.magpie, args.codex_home, args.check)
    except Exception as error:
        print(json.dumps({'status': 'failed', 'errorType': type(error).__name__}), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
