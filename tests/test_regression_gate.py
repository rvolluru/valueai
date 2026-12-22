"""Configuration contracts: release entry points must not bypass regression jobs."""
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def test_production_workflow_requires_all_regression_layers():
    workflow=(ROOT/'.github/workflows/deploy-prod.yml').read_text()
    assert 'uses: ./.github/workflows/regression.yml' in workflow
    assert 'needs: [plan, privacy, regression]' in workflow
    assert 'scripts/github_deployment.py' in workflow
    assert 'role-to-assume:' in workflow
    assert 'aws-access-key-id:' not in workflow
    assert '"model": "gpt-5-nano"' not in workflow
    suite=(ROOT/'.github/workflows/regression.yml').read_text()
    for name in ('host:','postgres:','browser:','native-components:'):
        assert '\n  '+name in suite
    assert 'continue-on-error: true' not in suite
    assert "python: ['3.11', '3.14']" in suite


def test_runtime_preserving_rollout_runs_browser_and_native_before_aws_calls():
    source=(ROOT/'scripts/deploy_preserving_runtime.py').read_text()
    guard=source.index("'run_regressions.py'")
    assert source.index("session = boto3.Session",guard)>guard
    assert "'--browser', '--mobile'" in source[guard:guard+140]


def test_host_runner_discovers_all_helper_tests_and_excludes_provider_acceptance():
    source=(ROOT/'scripts/run_regressions.py').read_text()
    assert "'packages/app-client/src','apps/web/src/lib','apps/mobile/src/lib'" in source
    for folder in ('devicefarm','postgres','acceptance'):
        assert '--ignore=tests/'+folder in source
    assert "'build_analysis_guide.py'" in source or 'scripts/build_analysis_guide.py' in source


def test_provider_acceptance_refuses_live_keys_before_connecting(monkeypatch):
    import importlib.util
    import pytest
    spec=importlib.util.spec_from_file_location('provider_acceptance',ROOT/'tests/acceptance/test_provider_sandbox.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    monkeypatch.setattr(module.httpx,'Client',lambda **kwargs:pytest.fail('Provider connection must not be attempted'))
    monkeypatch.setenv('JOUFT_ACCEPTANCE_STRIPE_KEY','sk_live_do_not_use')
    with pytest.raises(pytest.fail.Exception) as stripe:
        next(module.stripe.__wrapped__())
    assert 'sk_live_do_not_use' not in str(stripe.value)
    monkeypatch.setenv('JOUFT_ACCEPTANCE_SHIPPO_KEY','shippo_live_do_not_use')
    with pytest.raises(pytest.fail.Exception) as shippo:
        module.test_shippo_test_mode_returns_rates_for_estimated_parcel()
    assert 'shippo_live_do_not_use' not in str(shippo.value)


def test_expanded_workflow_preserves_required_aggregate_gate():
    suite=(ROOT/'.github/workflows/regression.yml').read_text()
    assert 'name: Regression gate' in suite
    assert 'needs: [host, postgres, browser, native-components, privacy]' in suite
    assert "job['result'] != 'success'" in suite
    assert 'fetch-depth: 0' in suite
    assert 'Appium-Python-Client>=4,<6' in suite
