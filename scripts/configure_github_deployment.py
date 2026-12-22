"""Bootstrap environment-scoped GitHub OIDC roles. Requires explicit --apply.

Uses the operator's existing AWS profile and gh login; never reads or copies
AWS credentials into GitHub. Application runtimes and secret values are untouched.
"""
import argparse
import json
import subprocess
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

ACCOUNT = '537595754494'
REGION = 'us-east-1'
REPO = 'rvolluru/valueai'
MANAGER = 'JouftGitHubDeployment'


def trust_policy(environment):
    return {'Version': '2012-10-17', 'Statement': [{
        'Effect': 'Allow', 'Principal': {'Federated': f'arn:aws:iam::{ACCOUNT}:oidc-provider/token.actions.githubusercontent.com'},
        'Action': 'sts:AssumeRoleWithWebIdentity', 'Condition': {'StringEquals': {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub': f'repo:{REPO}:environment:{environment}'}}}]}


def deployment_policy(environment, secret_arn):
    if environment not in {'staging', 'production'}:
        raise ValueError('Unknown environment')
    project = 'valueai-staging' if environment == 'staging' else 'valueai-mvp'
    if f":secret:valueai/{'staging' if environment == 'staging' else 'prod'}/runtime-" not in secret_arn:
        raise ValueError('Secret does not match environment')
    ecs = f'arn:aws:ecs:{REGION}:{ACCOUNT}'
    cluster = f'{ecs}:cluster/{project}-cluster'
    return {'Version': '2012-10-17', 'Statement': [
        {'Sid': 'RegistryLogin', 'Effect': 'Allow', 'Action': ['ecr:GetAuthorizationToken'], 'Resource': '*'},
        {'Sid': 'TargetRepository', 'Effect': 'Allow', 'Action': [
            'ecr:BatchCheckLayerAvailability', 'ecr:BatchGetImage', 'ecr:CompleteLayerUpload',
            'ecr:DescribeImages', 'ecr:DescribeRepositories', 'ecr:GetDownloadUrlForLayer',
            'ecr:InitiateLayerUpload', 'ecr:PutImage', 'ecr:UploadLayerPart'],
         'Resource': f'arn:aws:ecr:{REGION}:{ACCOUNT}:repository/{project}-api'},
        {'Sid': 'ReadRuntimeBuildSettings', 'Effect': 'Allow',
         'Action': ['secretsmanager:GetSecretValue', 'secretsmanager:DescribeSecret'], 'Resource': secret_arn},
        {'Sid': 'TargetServices', 'Effect': 'Allow', 'Action': ['ecs:DescribeServices', 'ecs:UpdateService'],
         'Resource': [f'{ecs}:service/{project}-cluster/{project}-api',
                      f'{ecs}:service/{project}-cluster/{project}-analysis-worker']},
        # ECS task-definition inspection and task listing require wildcard resources.
        {'Sid': 'ReadTaskDefinitions', 'Effect': 'Allow', 'Action': ['ecs:DescribeTaskDefinition'], 'Resource': '*'},
        {'Sid': 'RegisterVersionedDefinitions', 'Effect': 'Allow', 'Action': ['ecs:RegisterTaskDefinition'], 'Resource': '*'},
        {'Sid': 'ListTasks', 'Effect': 'Allow', 'Action': ['ecs:ListTasks'], 'Resource': '*'},
        {'Sid': 'InspectAndStopMigrationTasks', 'Effect': 'Allow', 'Action': ['ecs:DescribeTasks', 'ecs:StopTask'],
         'Resource': f'{ecs}:task/{project}-cluster/*'},
        {'Sid': 'RunOnlyMigrations', 'Effect': 'Allow', 'Action': ['ecs:RunTask'],
         'Resource': f'{ecs}:task-definition/{project}-api-migrations:*',
         'Condition': {'ArnEquals': {'ecs:cluster': cluster}}},
        {'Sid': 'PassExistingRuntimeRoles', 'Effect': 'Allow', 'Action': ['iam:PassRole'],
         'Resource': [f'arn:aws:iam::{ACCOUNT}:role/{project}-task-role',
                      f'arn:aws:iam::{ACCOUNT}:role/{project}-task-execution-role'],
         'Condition': {'StringEquals': {'iam:PassedToService': 'ecs-tasks.amazonaws.com'}}},
    ]}


def github(endpoint, method='GET', payload=None, optional=False):
    command = ['gh', 'api', '--method', method, 'repos/' + REPO + '/' + endpoint]
    if payload is not None:
        command += ['--input', '-']
    result = subprocess.run(command, input=json.dumps(payload) if payload is not None else None,
                            text=True, capture_output=True)
    if optional and result.returncode and '(HTTP 404)' in result.stderr:
        return None
    if result.returncode:
        raise RuntimeError(f'GitHub {method} {endpoint} failed (exit {result.returncode})')
    return json.loads(result.stdout) if result.stdout.strip() else {}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', required=True)
    parser.add_argument('--report', required=True)
    args = parser.parse_args()
    session = boto3.Session(region_name=REGION)
    if session.client('sts').get_caller_identity()['Account'] != ACCOUNT:
        raise ValueError('Unexpected AWS account')
    iam = session.client('iam')
    provider = f'arn:aws:iam::{ACCOUNT}:oidc-provider/token.actions.githubusercontent.com'
    try:
        current = iam.get_open_id_connect_provider(OpenIDConnectProviderArn=provider)
        if 'sts.amazonaws.com' not in current['ClientIDList']:
            iam.add_client_id_to_open_id_connect_provider(OpenIDConnectProviderArn=provider, ClientID='sts.amazonaws.com')
    except ClientError as exc:
        if exc.response['Error']['Code'] != 'NoSuchEntity':
            raise
        iam.create_open_id_connect_provider(Url='https://token.actions.githubusercontent.com',
                                            ClientIDList=['sts.amazonaws.com'], Tags=[{'Key': 'ManagedBy', 'Value': MANAGER}])
    report = {'repository': REPO, 'region': REGION, 'oidc_provider': provider, 'environments': []}
    for environment in ['staging', 'production']:
        endpoint = 'environments/' + environment
        existing = github(endpoint, optional=True)
        if existing is None:
            github(endpoint, 'PUT', {'deployment_branch_policy': {'protected_branches': False, 'custom_branch_policies': True}})
        else:
            policy = existing.get('deployment_branch_policy') or {}
            if policy != {'protected_branches': False, 'custom_branch_policies': True}:
                raise ValueError('Existing GitHub environment has an unexpected branch policy; preserve it for review')
        branches = github(endpoint + '/deployment-branch-policies')['branch_policies']
        if any(b['name'] != 'main' or b.get('type', 'branch') != 'branch' for b in branches):
            raise ValueError('GitHub deployment environment must allow only the main branch')
        if not branches:
            github(endpoint + '/deployment-branch-policies', 'POST', {'name': 'main', 'type': 'branch'})
        secret_name = 'valueai/staging/runtime' if environment == 'staging' else 'valueai/prod/runtime'
        secret_arn = session.client('secretsmanager').describe_secret(SecretId=secret_name)['ARN']
        role_name = 'jouft-github-deploy-' + environment
        try:
            role = iam.get_role(RoleName=role_name)['Role']
            if {'Key': 'ManagedBy', 'Value': MANAGER} not in role.get('Tags', []):
                raise ValueError('Refusing to overwrite an unmanaged IAM role')
            iam.update_assume_role_policy(RoleName=role_name, PolicyDocument=json.dumps(trust_policy(environment)))
        except ClientError as exc:
            if exc.response['Error']['Code'] != 'NoSuchEntity':
                raise
            role = iam.create_role(RoleName=role_name, AssumeRolePolicyDocument=json.dumps(trust_policy(environment)),
                                   Description=f'GitHub main deployment for Jouft {environment}',
                                   Tags=[{'Key': 'ManagedBy', 'Value': MANAGER}])['Role']
        iam.put_role_policy(RoleName=role_name, PolicyName='JouftEnvironmentDeployment',
                            PolicyDocument=json.dumps(deployment_policy(environment, secret_arn)))
        variable = endpoint + '/variables/AWS_DEPLOY_ROLE_ARN'
        if github(variable, optional=True) is None:
            github(endpoint + '/variables', 'POST', {'name': 'AWS_DEPLOY_ROLE_ARN', 'value': role['Arn']})
        else:
            github(variable, 'PATCH', {'name': 'AWS_DEPLOY_ROLE_ARN', 'value': role['Arn']})
        report['environments'].append({'environment': environment, 'role': role['Arn'], 'allowed_branch': 'main',
                                       'runtime_secret': secret_name})
    Path(args.report).write_text(json.dumps(report, indent=2) + '\n')
    print('GitHub deployment environments and scoped OIDC roles configured. Application services were not changed.')


if __name__ == '__main__':
    main()
