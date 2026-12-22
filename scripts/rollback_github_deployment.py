"""Restore the exact prior ECS task definitions after a failed deployment smoke."""
import argparse
import importlib.util
import json
import os
from pathlib import Path

import boto3

spec = importlib.util.spec_from_file_location('runtime_rollout', Path(__file__).with_name('deploy_preserving_runtime.py'))
rollout = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rollout)


def restore(ecs, report):
    environment = report['environment']
    if environment not in {'staging', 'prod'}:
        raise ValueError('Unknown rollback environment')
    project = 'valueai-staging' if environment == 'staging' else 'valueai-mvp'
    names = [project + '-api', project + '-analysis-worker']
    if set(report['previous']) != set(names) or set(report['deployed']) != set(names):
        raise ValueError('Rollback report does not match target services')
    for name in names:
        prefix = f'arn:aws:ecs:us-east-1:537595754494:task-definition/{name}:'
        if any(not report[key][name].startswith(prefix) for key in ['previous', 'deployed']):
            raise ValueError('Rollback definition does not match service')
    cluster = project + '-cluster'
    services = ecs.describe_services(cluster=cluster, services=names)
    if services.get('failures') or {s['serviceName'] for s in services.get('services', [])} != set(names):
        raise ValueError('Rollback services unavailable')
    if any(s['taskDefinition'] != report['deployed'][s['serviceName']] for s in services['services']):
        raise ValueError('Service changed after this deployment; refusing to overwrite a newer rollout')
    for name in names:
        ecs.update_service(cluster=cluster, service=name, taskDefinition=report['previous'][name])
    rollout.wait_stable(ecs, cluster, names)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', required=True)
    args = parser.parse_args()
    rollout.require_github_gate(os.environ)
    report = json.loads(Path(args.report).read_text())
    restore(boto3.Session(region_name='us-east-1').client('ecs'), report)
    report['rolled_back_after_browser_failure'] = True
    Path(args.report).write_text(json.dumps(report, indent=2) + '\n')
    print('Previous API and worker task definitions restored; deployment remains failed.')


if __name__ == '__main__':
    main()
