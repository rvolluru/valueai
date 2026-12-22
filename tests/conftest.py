"""Hermetic host tests: no workstation secrets or accidental provider requests.

Device Farm has its own isolated runner and deliberately does not use this fixture.
"""
import ast
import os
import socket
from pathlib import Path
import pytest


@pytest.fixture(autouse=True)
def isolated_host_environment(request, monkeypatch, tmp_path):
    if any(part in request.node.path.parts for part in ('devicefarm','acceptance')):
        yield
        return
    original_environment = os.environ.copy()
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'apps/api/app/settings.py').read_text())
    for node in ast.walk(tree):
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            key = node.target.id
            if any(part in key for part in ('api_key', 'secret', 'password', 'access_key', 'session_token', 'health_token')):
                monkeypatch.setenv(key.upper(), '')
    defaults = dict(APP_ENV='local', DATABASE_URL=f'sqlite:///{tmp_path}/host.db',
        STORAGE_BACKEND='local', LOCAL_STORAGE_DIR=str(tmp_path / 'storage'),
        AWS_ACCESS_KEY_ID='testing', AWS_SECRET_ACCESS_KEY='testing',
        AWS_DEFAULT_REGION='us-east-1', AWS_EC2_METADATA_DISABLED='true',
        CLERK_ENABLED='false', CLERK_ISSUER='', CLERK_JWKS_URL='',
        NOTIFICATION_FROM_EMAIL='notifications@example.invalid', SES_FROM_EMAIL='',
        SMTP_HOST='', SMTP_FROM_EMAIL='', SQS_ANALYSIS_QUEUE_URL='',
        DAILY_MATCH_FEED_ENABLED='false', PAYMENT_METHOD_MAINTENANCE_ENABLED='false')
    for key, value in defaults.items():
        monkeypatch.setenv(key, value)
    from app import settings
    settings.get_settings.cache_clear()
    attempts = []
    original_connect = socket.socket.connect
    original_dns = socket.getaddrinfo
    def allowed(host):
        return str(host) in {'127.0.0.1', '::1', 'localhost', 'None'}
    def connect(sock, address):
        if isinstance(address, tuple) and not allowed(address[0]):
            attempts.append(str(address[0]))
            raise RuntimeError('Host regression tests forbid external network connections')
        return original_connect(sock, address)
    def resolve(host, *args, **kwargs):
        if not allowed(host):
            attempts.append(str(host))
            raise RuntimeError('Host regression tests forbid external DNS requests')
        return original_dns(host, *args, **kwargs)
    monkeypatch.setattr(socket.socket, 'connect', connect)
    monkeypatch.setattr(socket, 'getaddrinfo', resolve)
    try:
        yield
        assert not attempts, 'Unmocked external provider access: ' + ', '.join(sorted(set(attempts)))
    finally:
        # A few legacy tests write os.environ directly; restore those too.
        os.environ.clear()
        os.environ.update(original_environment)
        settings.get_settings.cache_clear()
        from app.main import app
        app.dependency_overrides.clear()
