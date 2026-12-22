"""Roll out staging with production analysis behavior and isolated staging data."""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from urllib.parse import urlparse

CLUSTER = 'valueai-staging-cluster'
SERVICES = ('valueai-staging-api', 'valueai-staging-analysis-worker')
AI_SECRET_ARN = 'arn:aws:secretsmanager:us-east-1:537595754494:secret:valueai/prod/runtime-KrphYs'
MODEL_SETTINGS_KEYS = {'GPT_ITEM_PROFILE_MODEL', 'GPT_ITEM_PROFILE_GEMINI_MODEL',
                       'GPT_NEW_LISTING_PRICING_MODEL', 'GPT_PRICING_MODEL_ROUTING_ENABLED',
                       'GPT_ITEM_PROFILE_VERTEX_SEARCH_MODEL'}
# Behavioral analysis settings only; infrastructure, credentials and data-source IDs stay isolated.
ANALYSIS_SETTINGS_KEYS = {
    'BRAND_ACCEPT_SCORE',
    'BRAND_ACCEPT_SCORE_LOW',
    'BRAND_DEBUG',
    'BRAND_DETECTOR_WEIGHTS_PATH',
    'BRAND_ENABLE_GPT_VISION',
    'BRAND_ENABLE_LOGO_CLASSIFIER',
    'BRAND_FORCE_LOGO_CLASSIFIER',
    'BRAND_GAP_MIN',
    'BRAND_GPT_VISION_MODEL',
    'BRAND_GPT_VISION_TIMEOUT_S',
    'BRAND_LOGO_CLASSIFIER_WEIGHTS_PATH',
    'BRAND_LOGO_MODEL_TYPE',
    'BRAND_LOGO_YOLO_CONFIDENCE',
    'BRAND_LOGO_YOLO_WEIGHTS_PATH',
    'CONDITION_CATEGORY_WEIGHTS_PATH',
    'CONDITION_FORCE_CATEGORY_CLASSIFIER',
    'CONDITION_FORCE_EFFICIENTNET',
    'CONDITION_GRADE_WEIGHTS_PATH',
    'CONDITION_REMBG_ENABLED',
    'GPT_CONTROLLED_RESEARCH_ENABLED',
    'GPT_CONTROLLED_RESEARCH_TTL_S',
    'GPT_ITEM_PROFILE_ENABLED',
    'GPT_ITEM_PROFILE_GEMINI_MODEL',
    'GPT_ITEM_PROFILE_IMAGE_DETAIL',
    'GPT_ITEM_PROFILE_MAX_IMAGES',
    'GPT_ITEM_PROFILE_MODEL',
    'GPT_ITEM_PROFILE_PROVIDER_ORDER',
    'GPT_ITEM_PROFILE_REASONING_EFFORT',
    'GPT_ITEM_PROFILE_TIMEOUT_S',
    'GPT_ITEM_PROFILE_VERTEX_SEARCH_ENABLED',
    'GPT_ITEM_PROFILE_VERTEX_SEARCH_LOCATION',
    'GPT_ITEM_PROFILE_VERTEX_SEARCH_MAX_RESULTS',
    'GPT_ITEM_PROFILE_VERTEX_SEARCH_MODEL',
    'GPT_NEW_LISTING_PRICING_MODEL',
    'GPT_PRICING_MODEL_ROUTING_ENABLED',
    'IMAGE_STAGING_ENABLED',
    'IMAGE_STAGING_GEMINI_ENABLED',
    'IMAGE_STAGING_GEMINI_MODEL',
    'IMAGE_STAGING_GEMINI_TIMEOUT_S',
    'IMAGE_STAGING_IMAGEN_MODEL',
    'IMAGE_STAGING_PHOTOROOM_ENABLED',
    'IMAGE_STAGING_PHOTOROOM_FALLBACK_ENABLED',
    'IMAGE_STAGING_VERTEXAI_ENABLED',
    'LISTING_ANALYSIS_ATTEMPT_TIMEOUT_S',
    'LISTING_MANNEQUIN_TIMEOUT_S',
    'LISTING_STAGING_TIMEOUT_S',
    'MANNEQUIN_IMAGE_GENERATION_ENABLED',
    'MANNEQUIN_IMAGE_GENERATION_MODEL',
    'MANNEQUIN_IMAGE_GENERATION_TIMEOUT_S',
    'MAX_IMAGES_PER_REQUEST',
    'PHOTOROOM_ACCOUNT_URL',
    'PHOTOROOM_BACKGROUND_COLOR',
    'PHOTOROOM_OUTPUT_FORMAT',
    'PHOTOROOM_OUTPUT_SIZE',
    'PHOTOROOM_SEGMENT_URL',
    'PHOTOROOM_TIMEOUT_S',
    'VALUATION_COMPS_ENABLED',
    'VALUATION_CURRENCY',
    'VALUATION_ENABLED',
    'VALUATION_MAX_COMPS',
    'VALUATION_MIN_COMPS',
    'VALUATION_PROVIDERS',
}
AI_SECRET_KEYS = {'OPENAI_API_KEY', 'GEMINI_API_KEY', 'PHOTOROOM_API_KEY', 'FIRECRAWL_API_KEY'}
ALLOWED = {'family', 'taskRoleArn', 'executionRoleArn', 'networkMode', 'containerDefinitions',
           'volumes', 'placementConstraints', 'requiresCompatibilities', 'cpu', 'memory',
           'pidMode', 'ipcMode', 'proxyConfiguration', 'inferenceAccelerators',
           'ephemeralStorage', 'runtimePlatform', 'enableFaultInjection'}


def aws(*args, payload=None):
    with tempfile.NamedTemporaryFile(mode='w+', suffix='.json') as file:
        command = ['aws', 'ecs', *args, '--output', 'json']
        if payload is not None:
            json.dump(payload, file)
            file.flush()
            command += ['--cli-input-json', 'file://' + file.name]
        result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f'ECS {args[0]} failed; task definition values are intentionally not printed')
    return json.loads(result.stdout) if result.stdout.strip() else {}


def prepare(definition, image, production_analysis=None):
    if not definition['family'].startswith('valueai-staging-'):
        raise RuntimeError('Not a staging task family')
    result = {key: value for key, value in definition.items() if key in ALLOWED}
    result = json.loads(json.dumps(result))
    for container in result['containerDefinitions']:
        env = {entry['name']: entry['value'] for entry in container.get('environment', [])}
        if (env.get('APP_ENV') != 'staging'
                or not (urlparse(env.get('DATABASE_URL', '')).hostname or '').startswith('valueai-staging-postgres.')
                or not env.get('S3_BUCKET', '').startswith('valueai-staging-uploads-')
                or 'valueai-staging-analysis' not in env.get('SQS_ANALYSIS_QUEUE_URL', '')):
            raise RuntimeError('Staging data-isolation checks failed')
        if any(str(env.get(key, '')).startswith(('sk_live_', 'pk_live_', 'shippo_live_'))
               for key in ('STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'SHIPPO_API_KEY')):
            raise RuntimeError('Live payment/shipping credentials are not allowed in staging')
        for entry in container.get('secrets', []):
            name = entry['name']
            shared_ai = name in AI_SECRET_KEYS and entry['valueFrom'] == f'{AI_SECRET_ARN}:{name}::'
            staging_runtime = (entry['valueFrom'].startswith('arn:aws:secretsmanager:us-east-1:537595754494:secret:valueai/staging/runtime-')
                               and entry['valueFrom'].endswith(f':{name}::'))
            if not shared_ai and not staging_runtime:
                raise RuntimeError('Only approved shared AI-provider or isolated staging runtime secret references are allowed in staging')
            if name in env:
                raise RuntimeError('A credential cannot be both an environment value and a secret reference')
        if production_analysis is not None:
            if not set(production_analysis) <= ANALYSIS_SETTINGS_KEYS:
                raise RuntimeError('Unapproved production analysis settings')
            env = {key: value for key, value in env.items() if key not in ANALYSIS_SETTINGS_KEYS}
            env.update(production_analysis)
        env.update(LISTING_AGENT_ENABLED='true', ASSISTANT_CONVERSATIONS_ENABLED='true',
                   DAILY_MATCH_FEED_ENABLED='true', DAILY_MATCH_FEED_UTC_HOUR='14',
                   SES_REGION='us-east-1', SES_FROM_EMAIL='notifications@jouft.com',
                   NOTIFICATION_FROM_EMAIL='notifications@jouft.com')
        container['environment'] = [{'name': key, 'value': value} for key, value in env.items()]
        container['image'] = image
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--image', required=True)
    args = parser.parse_args()
    if not args.image.startswith('537595754494.dkr.ecr.us-east-1.amazonaws.com/valueai-staging-api:'):
        raise RuntimeError('Expected a versioned image in the staging ECR repository')
    previous, candidates = {}, {}
    for service in SERVICES:
        details = aws('describe-services', '--cluster', CLUSTER, '--services', service)['services'][0]
        previous[service] = details['taskDefinition']
        definition = aws('describe-task-definition', '--task-definition', details['taskDefinition'])['taskDefinition']
        production_service = service.replace('valueai-staging-', 'valueai-mvp-', 1)
        production = aws('describe-services', '--cluster', 'valueai-mvp-cluster',
                         '--services', production_service)['services'][0]
        production_definition = aws('describe-task-definition', '--task-definition',
                                    production['taskDefinition'])['taskDefinition']
        production_env = {entry['name']: entry['value']
                          for entry in production_definition['containerDefinitions'][0].get('environment', [])}
        analysis_settings = {key: value for key, value in production_env.items() if key in ANALYSIS_SETTINGS_KEYS}
        candidates[service] = prepare(definition, args.image, analysis_settings)
    subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'run_ecs_migrations.py'),
        '--cluster', CLUSTER, '--service', SERVICES[0], '--image', args.image], check=True)
    changed = []
    try:
        for service in SERVICES:
            task = aws('register-task-definition', payload=candidates[service])['taskDefinition']['taskDefinitionArn']
            changed.append(service)
            aws('update-service', '--cluster', CLUSTER, '--service', service, '--task-definition', task)
            print(f'Updated {service}: {task}', flush=True)
        aws('wait', 'services-stable', '--cluster', CLUSTER, '--services', *SERVICES)
        from urllib.request import urlopen
        from urllib.error import HTTPError
        with urlopen('https://staging.jouft.com/v1/health', timeout=20) as response:
            if json.load(response).get('status') != 'ok':
                raise RuntimeError('Staging health check failed')
        try:
            urlopen('https://staging.jouft.com/v1/assistant-conversations', timeout=20)
        except HTTPError as exc:
            if exc.code != 401:
                raise RuntimeError('Staging assistant must require sign-in, not return 404/500') from exc
        else:
            raise RuntimeError('Unauthenticated assistant access must be rejected')
    except BaseException:
        for service in changed:
            aws('update-service', '--cluster', CLUSTER, '--service', service, '--task-definition', previous[service])
        if changed:
            aws('wait', 'services-stable', '--cluster', CLUSTER, '--services', *changed)
        raise
    print('Staging API and worker stable. Production was not targeted.', flush=True)


if __name__ == '__main__':
    main()
