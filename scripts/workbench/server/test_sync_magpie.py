"""验证模型目录同步的边界：保留路由元数据，异常时不覆盖有效配置。"""
import copy
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from types import SimpleNamespace

import yaml

from sync_magpie import model_operations, parse_export, update_profile, synchronize_codex


def export_document():
    """构造两种接口模型与无关Web配置的官方导出结构。"""
    return {
        'agent': 'dsh',
        'files': [{'path': '.dsh/settings.yaml', 'content': yaml.safe_dump({
            'llm-pi-ai': {'providers': {
                'magpie': {
                    'displayName': 'Magpie', 'apiKeyEnv': 'WORKBENCH_MAGPIE_LOCAL_KEY',
                    'api': 'openai-completions', 'baseURL': 'http://127.0.0.1:3425/v1',
                    'models': [{'id': 'group/free', 'name': '免费组', 'contextWindow': 512000,
                                'maxTokens': 131072, 'input': ['text', 'image'],
                                'reasoningEfforts': {'high': 'high', 'max': 'max'}}],
                    'streamIdleTimeoutMs': 600000,
                },
                'magpie-responses': {
                    'displayName': 'Magpie · Responses', 'apiKeyEnv': 'WORKBENCH_MAGPIE_LOCAL_KEY',
                    'api': 'openai-responses', 'baseURL': 'http://127.0.0.1:3425/v1',
                    'models': [{'id': 'vendor/gpt', 'compat': {'supportsStrictMode': True}}],
                },
            }},
            'web': {'searchProvider': 'unrelated'},
        })}],
    }


class MagpieSyncTests(unittest.TestCase):
    def test_codex_catalog_sync_keeps_model_permissions_and_rejects_other_catalog(self):
        document = {'agent': 'codex', 'files': [{'path': '.codex/magpie-models.json',
            'content': json.dumps({'models': [{'slug': 'group/group'}]})}]}
        with TemporaryDirectory() as folder, patch('sync_magpie.subprocess.run', return_value=SimpleNamespace(stdout=json.dumps(document))):
            config = Path(folder) / 'config.toml'
            original = 'model_provider = "magpie"\nmodel = "custom/model"\nsandbox_mode = "read-only"\n'
            config.write_text(original, encoding='utf-8')
            synchronize_codex('magpie', folder)
            self.assertTrue(config.read_text(encoding='utf-8').endswith(original))
            self.assertEqual(json.loads((Path(folder) / 'magpie-models.json').read_text())['models'][0]['slug'], 'group/group')
            synchronize_codex('magpie', folder, check_only=True)
            config.write_text('model_catalog_json = "custom.json"\n' + original, encoding='utf-8')
            before = config.read_text(encoding='utf-8')
            with self.assertRaises(ValueError): synchronize_codex('magpie', folder)
            self.assertEqual(config.read_text(encoding='utf-8'), before)

    def test_official_routes_keep_capabilities_without_importing_other_settings(self):
        result = parse_export(json.dumps(export_document()))
        self.assertEqual(set(result), {'magpie', 'magpie-responses'})
        self.assertEqual(result['magpie']['models'][0]['reasoningEfforts'], {'high': 'high', 'max': 'max'})
        self.assertTrue(result['magpie-responses']['models'][0]['compat']['supportsStrictMode'])

    def test_empty_or_broken_catalog_stops_before_writing(self):
        for content in ['', 'not: [yaml', 'llm-pi-ai: {providers: {}}']:
            doc = export_document()
            doc['files'][0]['content'] = content
            with self.assertRaises(ValueError):
                parse_export(json.dumps(doc))

    def test_export_cannot_change_gateway_or_copy_credentials(self):
        for patch in [{'baseURL': 'https://other.invalid/v1'}, {'apiKey': 'never-copy'},
                      {'apiKeyEnv': 'OTHER_SECRET'}, {'models': []}]:
            doc = export_document()
            settings = yaml.safe_load(doc['files'][0]['content'])
            settings['llm-pi-ai']['providers']['magpie'].update(patch)
            doc['files'][0]['content'] = yaml.safe_dump(settings)
            with self.assertRaises(ValueError):
                parse_export(json.dumps(doc))

    def test_updates_only_owned_fields_and_preserves_unrelated_provider(self):
        wanted = parse_export(json.dumps(export_document()))
        current = {'other': {'models': [{'id': 'keep'}]}, 'magpie': {
            'models': [{'id': 'old'}], 'retryPolicy': {'mode': 'normal', 'maxRetries': 1}}}
        before = copy.deepcopy(current)
        ops = model_operations(current, wanted)
        self.assertTrue(ops)
        self.assertTrue(all(op['path'][1] in wanted for op in ops))
        self.assertFalse(any('retryPolicy' in op['path'] for op in ops))
        self.assertEqual(current, before)

    def test_unchanged_catalog_has_no_write_even_with_runtime_defaults(self):
        wanted = parse_export(json.dumps(export_document()))
        current = copy.deepcopy(wanted)
        current['magpie']['compat'] = {'supportsDeveloperRole': False}
        current['magpie']['retryPolicy'] = {'mode': 'normal'}
        self.assertEqual(model_operations(current, wanted), [])

    def test_profile_preserves_default_model_js_and_other_plugin_rows(self):
        before = '# user settings\n- id: agent-default-model\n  config:\n    provider: magpie\n    model: !!js "process.env.MODEL"\n'
        after, changed = update_profile(before, parse_export(json.dumps(export_document())))
        self.assertTrue(after.startswith(before))
        self.assertGreater(changed, 0)
        repeated, changed = update_profile(after, parse_export(json.dumps(export_document())))
        self.assertEqual(repeated, after)
        self.assertEqual(changed, 0)

    def test_profile_changes_model_row_and_keeps_other_provider_and_retry(self):
        original = '- id: llm-pi-ai\n  config:\n    providers:\n      magpie:\n        models: [{id: old}]\n        retryPolicy: {mode: normal}\n      other:\n        models: [{id: keep}]\n- id: other-plugin\n  config: {enabled: false}\n'
        updated, _ = update_profile(original, parse_export(json.dumps(export_document())))
        parsed = yaml.safe_load(updated)
        providers = parsed[0]['config']['providers']
        self.assertEqual(providers['other']['models'], [{'id': 'keep'}])
        self.assertEqual(providers['magpie']['retryPolicy'], {'mode': 'normal'})
        self.assertTrue(updated.endswith('- id: other-plugin\n  config: {enabled: false}\n'))

    def test_empty_list_can_be_initialized_and_next_row_comment_is_preserved(self):
        desired = parse_export(json.dumps(export_document()))
        created, _ = update_profile('[]\n', desired)
        self.assertEqual(yaml.safe_load(created)[0]['id'], 'llm-pi-ai')
        text = '- id: llm-pi-ai\n  config: {providers: {}}\n# next plugin comment\n- id: other\n  config: {enabled: true}\n'
        updated, _ = update_profile(text, desired)
        self.assertTrue(updated.endswith('# next plugin comment\n- id: other\n  config: {enabled: true}\n'))


if __name__ == '__main__':
    unittest.main()
