import base64
import copy
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / (name + '.py'))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


preflight = module('github_deployment')
bootstrap = module('configure_github_deployment')
rollout = module('deploy_preserving_runtime')


def fixture(environment='staging'):
    config = preflight.target(environment)
    mode = config['key_mode']
    base = f"arn:aws:secretsmanager:us-east-1:537595754494:secret:{config['secret']}-example"
    host = 'test.clerk.accounts.dev' if mode == 'test' else 'clerk.example.com'
    values = {'STRIPE_SECRET_KEY': f'sk_{mode}_fixture', 'STRIPE_PUBLISHABLE_KEY': f'pk_{mode}_fixture',
              'STRIPE_WEBHOOK_SECRET': 'whsec_fixture', 'SHIPPO_API_KEY': f'shippo_{mode}_fixture',
              'JOUFT_PRODUCTION_CLERK_PUBLISHABLE_KEY': f'pk_{mode}_' + base64.b64encode((host + '$').encode()).decode().rstrip('=')}
    definition = {'family': config['project'] + '-api', 'revision': 8, 'taskRoleArn': 'original-role',
                  'containerDefinitions': [{'name': 'api', 'image': 'old-image',
                      'environment': [{'name': 'APP_ENV', 'value': config['app_env']},
                                      {'name': 'CLERK_ISSUER', 'value': 'https://' + host},
                                      {'name': 'LISTING_AGENT_ENABLED', 'value': 'true'},
                                      {'name': 'SHIPPING_REMINDER_ENABLED', 'value': 'false'}],
                      'secrets': [{'name': name, 'valueFrom': f'{base}:{name}::'} for name in values if not name.startswith('JOUFT_')]}]}
    return config, definition, values


@pytest.mark.parametrize('environment', ['staging', 'production'])
def test_public_build_configuration_matches_current_runtime(environment):
    config, definition, values = fixture(environment)
    original = copy.deepcopy(definition)
    public = preflight.validate_configuration(config, definition, values)
    assert public['clerk_key'] == values['JOUFT_PRODUCTION_CLERK_PUBLISHABLE_KEY']
    assert public['listing_agent_enabled'] == 'true'
    assert public['assistant_enabled'] == 'false'
    assert not set(public) & {'STRIPE_SECRET_KEY', 'SHIPPO_API_KEY', 'STRIPE_WEBHOOK_SECRET'}
    assert definition == original


@pytest.mark.parametrize('name', ['STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'SHIPPO_API_KEY'])
def test_staging_refuses_live_payment_or_postage_keys(name):
    config, definition, values = fixture()
    values[name] = values[name].replace('_test_', '_live_')
    with pytest.raises(ValueError, match='mode'):
        preflight.validate_configuration(config, definition, values)


def test_staging_refuses_production_payment_bindings():
    config, definition, values = fixture()
    definition['containerDefinitions'][0]['secrets'][0]['valueFrom'] = 'arn:aws:secretsmanager:us-east-1:537595754494:secret:valueai/prod/runtime-example:STRIPE_SECRET_KEY::'
    with pytest.raises(ValueError, match='target environment'):
        preflight.validate_configuration(config, definition, values)


def test_frontend_key_must_match_current_backend_issuer():
    config, definition, values = fixture()
    definition['containerDefinitions'][0]['environment'][1]['value'] = 'https://other.clerk.accounts.dev'
    with pytest.raises(ValueError, match='issuer'):
        preflight.validate_configuration(config, definition, values)


def test_worker_keeps_existing_unused_public_auth_settings():
    config, definition, values = fixture('production')
    definition['containerDefinitions'][0]['secrets'] = [b for b in definition['containerDefinitions'][0]['secrets'] if b['name'] != 'STRIPE_PUBLISHABLE_KEY']
    definition['containerDefinitions'][0]['environment'][1]['value'] = 'https://old.clerk.accounts.dev'
    assert preflight.validate_configuration(config, definition, values, frontend=False) == {}
    values['STRIPE_SECRET_KEY'] = 'sk_test_wrong'
    with pytest.raises(ValueError, match='mode'):
        preflight.validate_configuration(config, definition, values, frontend=False)


def test_application_rollout_changes_only_image_and_strips_ecs_readonly_metadata():
    _, definition, _ = fixture()
    original = copy.deepcopy(definition)
    candidate = rollout.prepare(definition, 'new-image', worker=False)
    expected = copy.deepcopy(definition)
    expected.pop('revision')
    expected['containerDefinitions'][0]['image'] = 'new-image'
    assert candidate == expected
    assert definition == original


@pytest.mark.parametrize('field,value', [('GITHUB_ACTIONS', 'false'), ('GITHUB_REPOSITORY', 'other/repo'),
                                         ('GITHUB_REF', 'refs/heads/feature'), ('GITHUB_RUN_ID', '')])
def test_reusing_github_checks_requires_main_workflow(field, value):
    env = dict(GITHUB_ACTIONS='true', GITHUB_REPOSITORY='rvolluru/valueai', GITHUB_REF='refs/heads/main', GITHUB_RUN_ID='123')
    rollout.require_github_gate(env)
    env[field] = value
    with pytest.raises(ValueError):
        rollout.require_github_gate(env)


@pytest.mark.parametrize('environment', ['staging', 'production'])
def test_oidc_identity_and_mutation_permissions_are_environment_scoped(environment):
    config = preflight.target(environment)
    secret = f"arn:aws:secretsmanager:us-east-1:537595754494:secret:{config['secret']}-example"
    trust = bootstrap.trust_policy(environment)['Statement'][0]
    assert trust['Condition']['StringEquals']['token.actions.githubusercontent.com:sub'] == f'repo:rvolluru/valueai:environment:{environment}'
    statements = {s['Sid']: s for s in bootstrap.deployment_policy(environment, secret)['Statement']}
    assert statements['ReadRuntimeBuildSettings']['Resource'] == secret
    assert statements['TargetRepository']['Resource'].endswith('/' + config['project'] + '-api')
    assert all(config['project'] in arn for arn in statements['TargetServices']['Resource'])
    assert statements['RunOnlyMigrations']['Resource'].endswith(config['project'] + '-api-migrations:*')
    assert statements['RunOnlyMigrations']['Condition']['ArnEquals']['ecs:cluster'].endswith(config['project'] + '-cluster')
    assert statements['PassExistingRuntimeRoles']['Condition']['StringEquals']['iam:PassedToService'] == 'ecs-tasks.amazonaws.com'


def test_workflow_requires_regressions_and_oidc_and_has_read_only_validation_path():
    source = (ROOT / '.github/workflows/deploy-prod.yml').read_text()
    assert 'needs: [plan, privacy, regression]' in source
    assert 'id-token: write' in source
    assert 'AWS_ACCESS_KEY_ID' not in source and 'TFVARS_PROD_B64' not in source
    assert 'test "$GITHUB_REF" = refs/heads/main' in source
    assert 'group: deploy-${{ matrix.environment }}' in source
    assert 'if: inputs.validate_only == false' in source
    assert 'terraform apply' not in source


def test_failed_browser_smoke_restores_both_exact_previous_task_definitions(monkeypatch):
    rollback = module('rollback_github_deployment')
    project = 'valueai-staging'
    names = [project + '-api', project + '-analysis-worker']
    prefix = 'arn:aws:ecs:us-east-1:537595754494:task-definition/'
    report = {'environment': 'staging', 'previous': {n: prefix + n + ':1' for n in names},
              'deployed': {n: prefix + n + ':2' for n in names}}
    calls = []
    class ECS:
        def describe_services(self, **kwargs):
            return {'services': [{'serviceName': n, 'taskDefinition': report['deployed'][n]} for n in names]}
        def update_service(self, **kwargs):
            calls.append(kwargs)
    monkeypatch.setattr(rollback.rollout, 'wait_stable', lambda *args: None)
    rollback.restore(ECS(), report)
    assert [r['taskDefinition'] for r in calls] == list(report['previous'].values())
    assert all(r['cluster'] == project + '-cluster' for r in calls)


def test_browser_rollback_refuses_to_overwrite_a_newer_deployment():
    rollback = module('rollback_github_deployment')
    names = ['valueai-staging-api', 'valueai-staging-analysis-worker']
    prefix = 'arn:aws:ecs:us-east-1:537595754494:task-definition/'
    report = {'environment': 'staging', 'previous': {n: prefix + n + ':1' for n in names},
              'deployed': {n: prefix + n + ':2' for n in names}}
    class ECS:
        def describe_services(self, **kwargs):
            return {'services': [{'serviceName': n, 'taskDefinition': prefix + n + ':3'} for n in names]}
        def update_service(self, **kwargs):
            pytest.fail('A newer deployment must not be rolled back')
    with pytest.raises(ValueError, match='newer rollout'):
        rollback.restore(ECS(), report)
