"""Bind verified sandbox Stripe credentials to staging's existing application images.

Default is a read-only plan. No production service, key or webhook is changed.
"""
import argparse
import copy
import json
import time
from urllib.parse import urlsplit
import boto3

CLUSTER='valueai-staging-cluster'
SERVICES=('valueai-staging-api','valueai-staging-analysis-worker')
FIELDS=('STRIPE_SECRET_KEY','STRIPE_PUBLISHABLE_KEY','STRIPE_WEBHOOK_SECRET')
ALLOWED={'family','taskRoleArn','executionRoleArn','networkMode','containerDefinitions','volumes',
 'placementConstraints','requiresCompatibilities','cpu','memory','pidMode','ipcMode',
 'proxyConfiguration','inferenceAccelerators','ephemeralStorage','runtimePlatform','enableFaultInjection'}


def validate(values):
    if not str(values.get('STRIPE_SECRET_KEY') or '').startswith('sk_test_'):
        raise ValueError('Staging requires a Stripe test server key')
    if not str(values.get('STRIPE_PUBLISHABLE_KEY') or '').startswith('pk_test_'):
        raise ValueError('Staging requires a Stripe test publishable key')
    if not str(values.get('STRIPE_WEBHOOK_SECRET') or '').startswith('whsec_'):
        raise ValueError('Staging webhook signing secret is missing')


def prepare(definition,secret_arn):
    if definition['family'] not in SERVICES:raise ValueError('Only the two staging task families are supported')
    if ':secret:valueai/staging/runtime-' not in secret_arn or ':us-east-1:' not in secret_arn:
        raise ValueError('Only the staging runtime secret in us-east-1 is supported')
    candidate=copy.deepcopy({k:v for k,v in definition.items() if k in ALLOWED})
    if len(candidate['containerDefinitions'])!=1:raise ValueError('Expected one application container')
    container=candidate['containerDefinitions'][0]
    env={row['name']:row['value'] for row in container.get('environment',[])}
    if env.get('APP_ENV')!='staging' or 'staging' not in (urlsplit(env.get('DATABASE_URL','')).hostname or ''):
        raise ValueError('Staging environment/database isolation is required')
    container['environment']=[row for row in container.get('environment',[]) if row['name'] not in FIELDS]
    container['secrets']=[row for row in container.get('secrets',[]) if row['name'] not in FIELDS]+[
        {'name':name,'valueFrom':secret_arn+':'+name+'::'} for name in FIELDS]
    return candidate


def wait(ecs,names,timeout=600):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        services=ecs.describe_services(cluster=CLUSTER,services=names)['services']
        if any(d.get('rolloutState')=='FAILED' for s in services for d in s['deployments']):
            raise RuntimeError('Staging credential rollout failed')
        if all(len(s['deployments'])==1 and s['runningCount']==s['desiredCount'] and not s['pendingCount']
               and s['deployments'][0].get('rolloutState')=='COMPLETED' for s in services):return
        time.sleep(5)
    raise TimeoutError('Staging credential rollout did not stabilize')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--profile',default='rajesh_volluru')
    parser.add_argument('--report',required=True)
    args=parser.parse_args()
    session=boto3.Session(profile_name=args.profile,region_name='us-east-1')
    sm=session.client('secretsmanager');ecs=session.client('ecs')
    secret=sm.get_secret_value(SecretId='valueai/staging/runtime')
    values=json.loads(secret['SecretString']);validate(values)
    services=ecs.describe_services(cluster=CLUSTER,services=list(SERVICES))['services']
    if {s['serviceName'] for s in services}!=set(SERVICES):raise RuntimeError('Expected both staging services')
    previous={s['serviceName']:s['taskDefinition'] for s in services};candidates={}
    for service in services:
        name=service['serviceName'];definition=ecs.describe_task_definition(taskDefinition=service['taskDefinition'])['taskDefinition']
        candidate=prepare(definition,secret['ARN'])
        # Pin the exact currently running image; never pull a changed mutable tag.
        arns=ecs.list_tasks(cluster=CLUSTER,serviceName=name,desiredStatus='RUNNING')['taskArns']
        tasks=ecs.describe_tasks(cluster=CLUSTER,tasks=arns)['tasks'] if arns else []
        digests={c.get('imageDigest') for t in tasks for c in t['containers'] if c['name']==candidate['containerDefinitions'][0]['name']}
        if len(digests)!=1 or None in digests:raise RuntimeError('Running staging image must have one known digest')
        image=candidate['containerDefinitions'][0]['image']
        repository=image.split('@')[0].rsplit(':',1)[0] if '@' not in image else image.split('@')[0]
        candidate['containerDefinitions'][0]['image']=repository+'@'+next(iter(digests))
        candidates[name]=candidate
    report={'environment':'staging','applied':args.apply,'secret_version':secret['VersionId'],
            'fields':list(FIELDS),'previous_task_definitions':previous,'images_pinned_to_running_digest':True}
    from pathlib import Path
    report_path=Path(args.report);report_path.parent.mkdir(parents=True,exist_ok=True)
    report_path.write_text(json.dumps(report,indent=2)+'\n')
    if args.apply:
        registered={name:ecs.register_task_definition(**candidate)['taskDefinition']['taskDefinitionArn'] for name,candidate in candidates.items()}
        try:
            for name,arn in registered.items():ecs.update_service(cluster=CLUSTER,service=name,taskDefinition=arn)
            wait(ecs,list(SERVICES))
        except BaseException:
            for name,arn in previous.items():ecs.update_service(cluster=CLUSTER,service=name,taskDefinition=arn)
            report['rollback_requested']=True;report_path.write_text(json.dumps(report,indent=2)+'\n')
            raise
        report['task_definitions']=registered;report['stable']=True
    from pathlib import Path
    Path(args.report).parent.mkdir(parents=True,exist_ok=True)
    Path(args.report).write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({'environment':'staging','applied':args.apply,'fields':list(FIELDS),'stable':report.get('stable')}))

if __name__=='__main__':main()
