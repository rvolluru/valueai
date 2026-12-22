import importlib.util
from pathlib import Path
import pytest
spec=importlib.util.spec_from_file_location('staging_stripe',Path(__file__).parents[1]/'scripts/configure_staging_stripe.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
ARN='arn:aws:secretsmanager:us-east-1:123:secret:valueai/staging/runtime-example'

def definition():return {'family':'valueai-staging-api','revision':2,'containerDefinitions':[{'name':'api','image':'image:existing','command':['server'],
 'environment':[{'name':'APP_ENV','value':'staging'},{'name':'DATABASE_URL','value':'postgresql://host@valueai-staging-postgres.local/db'},
                {'name':'MODEL','value':'preserved'},{'name':'STRIPE_SECRET_KEY','value':''}],
 'secrets':[{'name':'SHIPPO_API_KEY','valueFrom':'existing-reference'}]}]}

def test_binding_only_changes_stripe_and_preserves_original_definition():
    original=definition();candidate=module.prepare(original,ARN);old=original['containerDefinitions'][0];new=candidate['containerDefinitions'][0]
    assert 'revision' not in candidate
    assert new['image']==old['image'] and new['command']==old['command']
    assert new['secrets'][0]==old['secrets'][0]
    assert {r['name'] for r in new['secrets']}=={'SHIPPO_API_KEY',*module.FIELDS}
    assert all(r['name'] not in module.FIELDS for r in new['environment'])
    assert old['secrets']==[{'name':'SHIPPO_API_KEY','valueFrom':'existing-reference'}]

@pytest.mark.parametrize('field,value',[('STRIPE_SECRET_KEY','sk_live_fake'),('STRIPE_PUBLISHABLE_KEY','pk_live_fake'),('STRIPE_WEBHOOK_SECRET','')])
def test_configuration_refuses_live_or_missing_credentials(field,value):
    values=dict(STRIPE_SECRET_KEY='sk_test_fake',STRIPE_PUBLISHABLE_KEY='pk_test_fake',STRIPE_WEBHOOK_SECRET='whsec_fake')
    values[field]=value
    with pytest.raises(ValueError):module.validate(values)

def test_configuration_refuses_production_family_or_secret():
    with pytest.raises(ValueError):module.prepare({**definition(),'family':'valueai-mvp-api'},ARN)
    with pytest.raises(ValueError):module.prepare(definition(),ARN.replace('/staging/','/prod/'))


def test_terraform_keeps_staging_publishable_key_in_runtime_secret():
    source=(Path(__file__).parents[1]/'infra/terraform/main.tf').read_text()
    assert 'var.app_env == "staging" && var.runtime_secret_arn != "" ? [] : [' in source
    assert 'valueFrom = "${var.runtime_secret_arn}:STRIPE_PUBLISHABLE_KEY::"' in source
