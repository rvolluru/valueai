import json
from pathlib import Path
from types import SimpleNamespace
from app.auth import _canonical_subject, get_request_principal, require_clerk_user
import app.auth as auth


def test_imported_subjects_preserve_existing_ownership():
    mapping = auth._SUBJECT_MAPPING
    settings = SimpleNamespace(clerk_issuer=mapping['issuer'])
    for new, old in mapping['subjects'].items():
        assert _canonical_subject({'sub': new, 'userId': 'attacker'}, settings) == old
        assert _canonical_subject({'sub': new}, SimpleNamespace(clerk_issuer='https://firm-mink-35.clerk.accounts.dev')) == new
    assert _canonical_subject({'sub': 'new-user', 'external_id': 'victim'}, settings) == 'new-user'


def test_both_auth_dependencies_map_only_verified_subject(monkeypatch):
    mapping = auth._SUBJECT_MAPPING
    new, old = next(iter(mapping['subjects'].items()))
    settings = SimpleNamespace(clerk_issuer=mapping['issuer'], api_key='test')
    monkeypatch.setattr(auth, '_verify_clerk_token', lambda *_: {'sub': new})
    assert get_request_principal(None, 'Bearer test', settings).subject == old
    assert require_clerk_user('Bearer test', settings).subject == old
