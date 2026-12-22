"""Roll out an image to staging or production, preserving credentials and configuration.

Migrations run before services change. The shipping loop is explicitly owned by the
analysis worker; API replicas do not start competing loops. On rollout or smoke
failure, services return to their previous definitions (migrations are additive).
"""
import argparse
import copy
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import boto3
import httpx

ALLOWED = {'family', 'taskRoleArn', 'executionRoleArn', 'networkMode', 'containerDefinitions',
           'volumes', 'placementConstraints', 'requiresCompatibilities', 'cpu', 'memory',
           'pidMode', 'ipcMode', 'proxyConfiguration', 'inferenceAccelerators',
           'ephemeralStorage', 'runtimePlatform', 'enableFaultInjection'}


def prepare(definition, image, worker):
    candidate = copy.deepcopy({k: v for k, v in definition.items() if k in ALLOWED})
    assert len(candidate['containerDefinitions']) == 1, 'Expected one application container'
    container = candidate['containerDefinitions'][0]
    container['image'] = image
    return candidate


def wait_stable(ecs, cluster, names, timeout=900):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        services = ecs.describe_services(cluster=cluster, services=names)['services']
        if all(len(s['deployments']) == 1 and s['runningCount'] == s['desiredCount']
               and s['pendingCount'] == 0 and s['deployments'][0].get('rolloutState') == 'COMPLETED'
               for s in services):
            return services
        if any(d.get('rolloutState') == 'FAILED' for s in services for d in s['deployments']):
            raise RuntimeError('ECS rollout failed')
        time.sleep(5)
    raise TimeoutError('ECS rollout did not stabilize')


def require_github_gate(environment):
    if (environment.get('GITHUB_ACTIONS') != 'true'
            or environment.get('GITHUB_REPOSITORY') != 'rvolluru/valueai'
            or environment.get('GITHUB_REF') != 'refs/heads/main'
            or not environment.get('GITHUB_RUN_ID')):
        raise ValueError('--github-gated is only valid in the protected main GitHub workflow')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--environment', choices=['staging', 'prod'], required=True)
    parser.add_argument('--image', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--github-gated', action='store_true',
                        help='Use the required regression jobs already completed by GitHub Actions')
    args = parser.parse_args()
    staging = args.environment == 'staging'
    project = 'valueai-staging' if staging else 'valueai-mvp'
    prefix = f'537595754494.dkr.ecr.us-east-1.amazonaws.com/{project}-api:'
    if not args.image.startswith(prefix):
        raise ValueError('Image repository does not match target environment')
    if args.github_gated:
        require_github_gate(os.environ)
    else:
        subprocess.run(
            [sys.executable, str(Path(__file__).resolve().parent / 'check_item_value_privacy.py')],
            check=True,
        )
        subprocess.run([sys.executable, str(Path(__file__).resolve().parent / 'run_regressions.py'), '--browser', '--mobile'], check=True)
    session = boto3.Session(region_name='us-east-1')
    ecs = session.client('ecs')
    cluster = project + '-cluster'
    names = [project + '-api', project + '-analysis-worker']
    previous, candidates = {}, {}
    for name in names:
        service = ecs.describe_services(cluster=cluster, services=[name])['services'][0]
        previous[name] = service['taskDefinition']
        definition = ecs.describe_task_definition(taskDefinition=service['taskDefinition'])['taskDefinition']
        candidate = prepare(definition, args.image, name.endswith('-analysis-worker'))
        old_container, new_container = definition['containerDefinitions'][0], candidate['containerDefinitions'][0]
        assert old_container.get('secrets') == new_container.get('secrets')
        old_env = {x['name']: x['value'] for x in old_container.get('environment', [])}
        new_env = {x['name']: x['value'] for x in new_container['environment']}
        assert old_env == new_env
        assert old_env.get('APP_ENV') == ('staging' if staging else 'prod')
        candidates[name] = candidate
    subprocess.run([sys.executable, str(Path(__file__).with_name('run_ecs_migrations.py')),
                    '--cluster', cluster, '--service', names[0], '--image', args.image], check=True)
    changed, deployed = [], {}
    try:
        for name in names:
            arn = ecs.register_task_definition(**candidates[name])['taskDefinition']['taskDefinitionArn']
            changed.append(name)
            ecs.update_service(cluster=cluster, service=name, taskDefinition=arn)
            deployed[name] = arn
            print('Updated ' + name + ': ' + arn.rsplit('/', 1)[-1], flush=True)
        services = wait_stable(ecs, cluster, names)
        base = 'https://staging.jouft.com' if staging else 'https://jouft.com'
        health = httpx.get(base + '/v1/health', timeout=30, follow_redirects=True)
        assert health.status_code == 200 and health.json()['status'] == 'ok'
        auth = httpx.get(base + '/v1/assistant-conversations', timeout=30, follow_redirects=True)
        assert auth.status_code == 401, 'Protected API must require authentication'
        page = httpx.get(base, timeout=30, follow_redirects=True)
        assert page.status_code == 200 and '/assets/' in page.text
        tasks = ecs.list_tasks(cluster=cluster, serviceName=names[0])['taskArns']
        digests = [c.get('imageDigest') for t in ecs.describe_tasks(cluster=cluster, tasks=tasks)['tasks'] for c in t['containers']]
        report = dict(environment=args.environment, image=args.image, previous=previous, deployed=deployed,
                      image_digests=digests, health=health.status_code, authenticated_routes_require_login=True,
                      runtime_credentials_preserved=True,
                      services=[dict(name=s['serviceName'], running=s['runningCount'], desired=s['desiredCount']) for s in services])
        Path(args.report).write_text(json.dumps(report, indent=2) + '\n')
        print(args.environment + ': stable; health and auth checks passed', flush=True)
    except BaseException:
        for name in changed:
            ecs.update_service(cluster=cluster, service=name, taskDefinition=previous[name])
        if changed:
            wait_stable(ecs, cluster, changed)
        raise


if __name__ == '__main__':
    main()
