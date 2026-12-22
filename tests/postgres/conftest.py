"""Never use a shared/RDS database: only an explicitly named loopback test server."""
import os
import uuid
from urllib.parse import urlsplit
import psycopg
from psycopg import sql
import pytest
from app.db import Database

@pytest.fixture
def pg_url():
    url=os.environ.get('REGRESSION_POSTGRES_URL','')
    parsed=urlsplit(url)
    assert parsed.hostname in {'localhost','127.0.0.1','::1'}, 'Set a disposable loopback REGRESSION_POSTGRES_URL'
    assert parsed.path.lstrip('/').startswith('jouft_regression'), 'Only regression databases are permitted'
    name='jouft_regression_'+uuid.uuid4().hex
    with psycopg.connect(url,autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    test_url=parsed._replace(path='/'+name).geturl()
    try:yield test_url
    finally:
        with psycopg.connect(url,autocommit=True) as admin:
            admin.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))

@pytest.fixture
def pg(pg_url):
    db=Database(pg_url);db.initialize()
    try:yield db
    finally:db.close()
