"""Read-only GitHub deployment preflight; never print runtime secrets.

Only public frontend configuration enters GitHub step outputs. Runtime API keys,
payment keys and secret references stay in their existing ECS task definitions.
"""
import argparse
import base64
import json
import os
from pathlib import Path
from urllib.parse import urlparse

import boto3

ACCOUNT = '537595754494'
REGION = 'us-east-1'


def target(environment):
    if environment not in {'staging', 'production'}:
        raise ValueError('Unknown deployment environment')
    staging = environment == 'staging'
    project = 'valueai-staging' if staging else 'valueai-mvp'
    return dict(project=project, app_env='staging' if staging else 'prod',
                secret='valueai/staging/runtime' if staging else 'valueai/prod/runtime',
                origin='https://staging.jouft.com' if staging else 'https://www.jouft.com',
                key_mode='test' if staging else 'live')


def validate_configuration(config, definition, values, *, frontend=True):
    if len(definition['containerDefinitions']) != 1:
        raise ValueError('Expected one application container')
    container = definition['containerDefinitions'][0]
    env = {entry['name']: entry['value'] for entry in container.get('environment', [])}
    if env.get('APP_ENV') != config['app_env']:
        raise ValueError('Task environment does not match deployment target')
    bindings = {entry['name']: entry['valueFrom'] for entry in container.get('secrets', [])}
    # Keep staging billing/postage isolated. Shared production AI references are allowed.
    fields = [('STRIPE_SECRET_KEY', 'sk_'), ('SHIPPO_API_KEY', 'shippo_')]
    if frontend:
        fields.append(('STRIPE_PUBLISHABLE_KEY', 'pk_'))
    for name, prefix in fields:
        reference = bindings.get(name, '')
        if f":secret:{config['secret']}-" not in reference or reference.split(':')[7:] != [name, '', '']:
            raise ValueError(f'{name} must use the target environment runtime secret')
        if name in env:
            raise ValueError(f'{name} has an ambiguous plaintext runtime override')
        if not values.get(name, '').startswith(prefix + config['key_mode'] + '_'):
            raise ValueError(f'{name} mode does not match the deployment environment')
    if not values.get('STRIPE_WEBHOOK_SECRET', '').startswith('whsec_'):
        raise ValueError('Stripe webhook signing secret is missing')
    webhook = bindings.get('STRIPE_WEBHOOK_SECRET', '')
    if f":secret:{config['secret']}-" not in webhook or webhook.split(':')[7:] != ['STRIPE_WEBHOOK_SECRET', '', '']:
        raise ValueError('Stripe webhook must use the target environment runtime secret')
    if not frontend:
        return {}  # Workers do not serve Clerk or frontend payment configuration.
    key = values.get('JOUFT_PRODUCTION_CLERK_PUBLISHABLE_KEY', '')
    if not key.startswith('pk_' + config['key_mode'] + '_'):
        raise ValueError('Clerk public key mode does not match the target environment')
    try:
        encoded = key.split('_', 2)[2]
        host = base64.b64decode(encoded + '=' * (-len(encoded) % 4), validate=True).decode().rstrip('$')
    except (ValueError, UnicodeError) as exc:
        raise ValueError('Invalid Clerk public key encoding') from exc
    if not host or urlparse(env.get('CLERK_ISSUER', '')).hostname != host:
        raise ValueError('Frontend Clerk key and current backend issuer do not match')
    flags = {}
    for field in ['LISTING_AGENT_ENABLED', 'ASSISTANT_CONVERSATIONS_ENABLED']:
        flag = env.get(field, 'false').lower()
        if flag not in {'true', 'false'}:
            raise ValueError(f'Invalid existing {field} value')
        flags[field] = flag
    return dict(clerk_key=key, clerk_host=host, listing_agent_enabled=flags['LISTING_AGENT_ENABLED'],
                assistant_enabled=flags['ASSISTANT_CONVERSATIONS_ENABLED'])


def preflight(session, environment):
    config = target(environment)
    if session.client('sts').get_caller_identity()['Account'] != ACCOUNT:
        raise ValueError('Unexpected AWS account')
    ecs = session.client('ecs')
    names = [config['project'] + '-api', config['project'] + '-analysis-worker']
    services = ecs.describe_services(cluster=config['project'] + '-cluster', services=names)
    if services.get('failures') or {s['serviceName'] for s in services.get('services', [])} != set(names):
        raise ValueError('Expected API and worker services are not available')
    values = json.loads(session.client('secretsmanager').get_secret_value(SecretId=config['secret'])['SecretString'])
    snapshots, build = [], None
    for service in services['services']:
        if service.get('status') != 'ACTIVE':
            raise ValueError('Deployment requires active existing services')
        definition = ecs.describe_task_definition(taskDefinition=service['taskDefinition'])['taskDefinition']
        candidate = validate_configuration(config, definition, values, frontend=service['serviceName'].endswith('-api'))
        if candidate:
            build = candidate
        snapshots.append(dict(name=service['serviceName'], task_definition=service['taskDefinition']))
    repository = session.client('ecr').describe_repositories(repositoryNames=[config['project'] + '-api'])['repositories'][0]
    expected = f"{ACCOUNT}.dkr.ecr.{REGION}.amazonaws.com/{config['project']}-api"
    if repository['repositoryUri'] != expected:
        raise ValueError('Unexpected ECR repository')
    outputs = dict(repository=expected, origin=config['origin'], **{k: v for k, v in build.items() if k != 'clerk_host'})
    report = dict(environment=environment, account=ACCOUNT, region=REGION,
                  commit=os.environ.get('GITHUB_SHA'), github_run=os.environ.get('GITHUB_RUN_ID'),
                  origin=config['origin'], clerk_host=build['clerk_host'],
                  payment_mode=config['key_mode'], shipping_mode=config['key_mode'],
                  services=snapshots, runtime_configuration_preserved=True)
    return outputs, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--environment', choices=['staging', 'production'], required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--github-output')
    args = parser.parse_args()
    outputs, report = preflight(boto3.Session(region_name=REGION), args.environment)
    Path(args.report).write_text(json.dumps(report, indent=2) + '\n')
    if args.github_output:
        with open(args.github_output, 'a') as handle:
            for key, value in outputs.items():
                if '\n' in value or '\r' in value:
                    raise ValueError('Invalid GitHub output')
                handle.write(f'{key}={value}\n')
    print(f'{args.environment}: AWS access, runtime isolation, Clerk issuer and public build settings verified.')


if __name__ == '__main__':
    main()
