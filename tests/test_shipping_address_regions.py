import pytest
from fastapi import HTTPException
from app.auth import AuthPrincipal
from app.db import Database
from app.schemas import UserProfileQuizUpdateRequest


@pytest.fixture
def profile_db(tmp_path):
    db=Database('sqlite:///'+str(tmp_path/'profiles.db'));db.initialize()
    yield db
    db.close()


def save(db, **extra):
    from app.main import put_profile_quiz
    return put_profile_quiz(UserProfileQuizUpdateRequest(first_name='Test',last_name='Member',email='test@example.com',birthday='1990-01-01',**extra),AuthPrincipal('clerk','test-member',{}),db)


@pytest.mark.parametrize('state,country',[('HI','US'),('AK','US'),('PR','US'),('AE','US'),('TX','CA')])
@pytest.mark.parametrize('legacy',[False,True])
def test_rejects_noncontiguous_address_before_save(profile_db,state,country,legacy):
    fields={'shipping_state':state,'shipping_country':country,'shipping_address_line1':'123 Main'} if legacy else {'shipping_addresses':[{'state':state,'country':country,'address_line1':'123 Main'}]}
    with pytest.raises(HTTPException) as exc:save(profile_db,**fields)
    assert exc.value.status_code==400 and 'contiguous' in exc.value.detail
    assert profile_db.get_user_profile_quiz('test-member') is None


def test_every_saved_address_is_checked(profile_db):
    with pytest.raises(HTTPException):save(profile_db,shipping_addresses=[{'state':'TX','address_line1':'123 Main'},{'state':'HI','address_line1':'Other'}])


@pytest.mark.parametrize('state',['TX','DC',' ca '])
def test_valid_states_normalized(profile_db,state):
    result=save(profile_db,shipping_addresses=[{'state':state,'country':'us','address_line1':'123 Main'}])
    assert result.shipping_addresses[0].state==state.strip().upper()
    assert result.shipping_addresses[0].country=='US'


def test_blank_optional_address_allowed(profile_db):
    save(profile_db,shipping_addresses=[{'country':'US'}])
