import pytest
from app.settings import Settings
from app.notification_policy import email_recipient,push_allowed
from app.notification_email import send_group
from app import main


@pytest.mark.parametrize('env',['prod','local'])
def test_normal_customer_delivery_unchanged(env):
    s=Settings(app_env=env)
    assert email_recipient(s,'customer@example.com')=='customer@example.com'
    assert push_allowed(s,'copied-production-owner')


def test_staging_defaults_to_simulator_and_no_cloned_device_pushes():
    s=Settings(app_env='staging')
    assert email_recipient(s,'customer@example.com')=='success@simulator.amazonses.com'
    assert not push_allowed(s,'copied-production-owner')
    assert email_recipient(s,None)==''


@pytest.mark.parametrize('target',['','not an email','one@example.com,two@example.com','a@example.com\nBcc:customer@example.com'])
def test_staging_bad_override_never_falls_back_to_customer(target):
    assert email_recipient(Settings(app_env='staging',staging_notification_email=target),'customer@example.com')==''


def test_staging_explicit_qa_delivery_is_scoped():
    s=Settings(app_env='staging',staging_notification_email='qa@example.com',staging_push_allowed_subjects='qa-owner, second-qa')
    assert email_recipient(s,'customer@example.com')=='qa@example.com'
    assert push_allowed(s,'qa-owner') and push_allowed(s,'second-qa')
    assert not push_allowed(s,'copied-production-owner')


def test_shipping_sender_actually_routes_staging_envelope(monkeypatch):
    from app import notification_email as email
    calls=[]
    class Client:
        def send_email(self,**kw):calls.append(kw)
    monkeypatch.setattr(email,'ses_client',lambda *a:Client())
    monkeypatch.setattr(email.boto3.session,'Session',lambda **kw:object())
    result=send_group(settings=Settings(app_env='staging',email_provider='ses'),to_email='customer@example.com',customer_name='Customer',status_category='ready_to_ship',items=[dict(offer_id='trade',item_title='Item')])
    assert result=='sent_ses' and len(calls)==1
    assert calls[0]['Destination']=={'ToAddresses':['success@simulator.amazonses.com']}
    assert calls[0]['Message']['Subject']['Data'].startswith('[STAGING] ')


def test_staging_push_does_not_even_read_cloned_tokens():
    class DB:
        def list_user_push_tokens(self,*a):pytest.fail('Must not read or send copied device tokens')
    assert main._send_expo_push_notification(db=DB(),settings=Settings(app_env='staging'),notification={'owner_subject':'copied-production-owner'})=='skipped_staging_push'


def test_staging_smtp_shipping_envelope_is_also_isolated(monkeypatch):
    from app import notification_email as email
    messages=[]
    class SMTP:
        def __init__(self,*a,**kw):pass
        def __enter__(self):return self
        def __exit__(self,*a):pass
        def send_message(self,message):messages.append(message)
    monkeypatch.setattr(email.smtplib,'SMTP',SMTP)
    result=send_group(settings=Settings(app_env='staging',email_provider='smtp',smtp_host='test',smtp_use_tls=False),to_email='customer@example.com',customer_name='Customer',status_category='ready_to_ship',items=[dict(offer_id='trade')])
    assert result=='sent_smtp' and messages[0]['To']=='success@simulator.amazonses.com'


@pytest.mark.parametrize('name,extra',[
    ('_send_label_email_if_configured',{'offer_id':'trade','label_url':'https://label'}),
    ('_send_shipping_reminder_email_if_configured',{'offer_id':'trade','label_url':'https://label'}),
    ('_send_tracking_update_email_if_configured',{'offer_id':'trade','status_label':'Delivered','tracking_number':'TRACK','carrier':'USPS','service_level':'Priority'}),
])
def test_legacy_shipping_ses_paths_cannot_bypass_staging_route(monkeypatch,name,extra):
    calls=[]
    class SES:
        def send_email(self,**kw):calls.append(kw)
        def send_templated_email(self,**kw):calls.append(kw)
    monkeypatch.setattr(main,'ses_client',lambda *a:SES())
    monkeypatch.setattr(main.boto3.session,'Session',lambda **kw:object())
    result=getattr(main,name)(settings=Settings(app_env='staging',email_provider='ses'),to_email='customer@example.com',customer_name='Customer',**extra)
    assert result.startswith('sent') and calls[0]['Destination']['ToAddresses']==['success@simulator.amazonses.com']


@pytest.mark.parametrize('kind',['billing','listing','support'])
def test_other_customer_email_senders_are_isolated(monkeypatch,kind):
    calls=[]
    class SES:
        def send_email(self,**kw):calls.append(kw)
    class DB:
        def get_user_profile_quiz(self,*a):return {'email':'customer@example.com','first_name':'Member'}
        def get_listing_by_id(self,*a):return {'title':'Item'}
    monkeypatch.setattr(main,'ses_client',lambda *a:SES())
    monkeypatch.setattr(main.boto3.session,'Session',lambda **kw:object())
    monkeypatch.setattr(main,'Database',lambda *a:DB())
    s=Settings(app_env='staging',email_provider='ses')
    if kind=='billing':result=main._send_subscription_billing_email_if_configured(settings=s,db=DB(),owner_subject='owner',kind='payment_failed')
    elif kind=='listing':result=main._send_listing_published_email_if_configured(settings=s,owner_subject='owner',listing_id='listing',title='Item')
    else:result=main._send_support_email(settings=s,recipient='customer@example.com',customer_name='Member',subject='Support',heading='Support',message='Reply',thread_id='thread',listing_id='listing')
    assert result.startswith('sent') and calls[0]['Destination']['ToAddresses']==['success@simulator.amazonses.com']


def test_staging_raw_admin_email_envelope_and_header(monkeypatch):
    from app import access_requests as access
    from email import message_from_bytes
    calls=[]
    class SES:
        def send_raw_email(self,**kw):calls.append(kw);return {'MessageId':'test'}
    monkeypatch.setattr(access,'ses_client',lambda *a:SES())
    monkeypatch.setattr(main.boto3.session,'Session',lambda **kw:object())
    assert access.notify_admin(Settings(app_env='staging',email_provider='ses'),{},'now')=='sent'
    assert calls[0]['Destinations']==['success@simulator.amazonses.com']
    assert message_from_bytes(calls[0]['RawMessage']['Data'])['To']=='success@simulator.amazonses.com'


def test_staging_match_digest_envelope_and_header(monkeypatch):
    from app import match_feed
    from email.message import EmailMessage
    from email import message_from_bytes
    from botocore.exceptions import ClientError
    calls=[]
    class V2:
        def get_suppressed_destination(self,**kw):raise ClientError({'Error':{'Code':'NotFoundException'}},'GetSuppressedDestination')
    class Session:
        def __init__(self,**kw):pass
        def client(self,*a,**kw):return V2()
    class SES:
        def send_raw_email(self,**kw):calls.append(kw);return {'MessageId':'test'}
    monkeypatch.setattr(main.boto3.session,'Session',Session)
    monkeypatch.setattr(match_feed,'ses_client',lambda *a:SES())
    message=EmailMessage();message['From']='notifications@jouft.com';message['To']='customer@example.com';message['Subject']='Matches';message.set_content('Matches')
    assert match_feed.send_ses(Settings(app_env='staging'),message)=='sent'
    assert calls[0]['Destinations']==['success@simulator.amazonses.com']
    wire=message_from_bytes(calls[0]['RawMessage']['Data'])
    assert wire['To']=='success@simulator.amazonses.com' and wire['Subject']=='[STAGING] Matches'


def test_explicit_staging_push_test_is_labeled(monkeypatch):
    requests=[]
    class DB:
        def get_user_client_state(self,*a):return {}
        def list_user_push_tokens(self,*a):return ['ExponentPushToken[test]']
    class Client:
        def __init__(self,**kw):pass
        def __enter__(self):return self
        def __exit__(self,*a):pass
        def post(self,*a,**kw):
            requests.append(kw['json'])
            class Reply:
                status_code=200
                def json(self):return {'data':[{'status':'ok','id':'test'}]}
            return Reply()
    monkeypatch.setattr(main.httpx,'Client',Client)
    result=main._send_expo_push_notification(db=DB(),settings=Settings(app_env='staging',staging_push_allowed_subjects='qa'),notification={'owner_subject':'qa','title':'Shipment delivered','body':'Item delivered'})
    assert result=='sent_push' and requests[0][0]['title']=='[STAGING] Shipment delivered'


def test_staging_live_health_probe_never_sends_copied_token(monkeypatch):
    monkeypatch.setattr(main.httpx,'Client',lambda **kw:pytest.fail('Staging health must not send device pushes'))
    result=main._check_push_notification_health(Settings(app_env='staging',expo_push_health_token='ExponentPushToken[copied]'))
    assert result.status=='not_configured'
