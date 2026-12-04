import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('deploy_preserving_runtime', Path(__file__).parents[1] / 'scripts/deploy_preserving_runtime.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_rollout_preserves_credentials_commands_and_unrelated_runtime():
    original = {'family': 'valueai-staging-api', 'revision': 25,
                'containerDefinitions': [{'name': 'api', 'image': 'old', 'command': ['python', '-m', 'app.analysis_worker'],
                    'secrets': [{'name': 'SHIPPO_API_KEY', 'valueFrom': 'staging-secret'}],
                    'environment': [{'name': 'APP_ENV', 'value': 'staging'}, {'name': 'SHIPPING_REMINDER_ENABLED', 'value': 'false'},
                                    {'name': 'SHIPPING_REMINDER_POLL_SECONDS', 'value': '3600'}]}]}
    for worker in [True, False]:
        candidate = module.prepare(original, 'new', worker)
        assert 'revision' not in candidate
        old, new = original['containerDefinitions'][0], candidate['containerDefinitions'][0]
        assert new['secrets'] == old['secrets']
        assert new['command'] == old['command']
        env = {x['name']: x['value'] for x in new['environment']}
        assert env == {'APP_ENV': 'staging', 'SHIPPING_REMINDER_ENABLED': str(worker).lower(),
                       'SHIPPING_REMINDER_AUTO_TRACK': 'true', 'SHIPPING_REMINDER_POLL_SECONDS': '3600'}
        assert new['image'] == 'new' and old['image'] == 'old'
