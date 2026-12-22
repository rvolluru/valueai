"""Loopback-only assembled API for browser contracts; no real identity/provider calls."""
import ast
import os
import socket
import sys
import tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
for path in ('tests','apps/api','packages/brand/src','packages/condition/src','packages/valuation/src'):
    sys.path.insert(0,str(ROOT/path))
for node in ast.walk(ast.parse((ROOT/'apps/api/app/settings.py').read_text())):
    if isinstance(node,ast.AnnAssign) and isinstance(node.target,ast.Name):
        if any(x in node.target.id for x in ('api_key','secret','password','access_key','session_token','health_token')):
            os.environ[node.target.id.upper()]=''
os.environ.update(APP_ENV='local',AWS_EC2_METADATA_DISABLED='true',NOTIFICATION_FROM_EMAIL='',
    DAILY_MATCH_FEED_ENABLED='false',PAYMENT_METHOD_MAINTENANCE_ENABLED='false',SQS_ANALYSIS_QUEUE_URL='')
from test_api_integration import _build_client
client=_build_client()
from app import auth
from app.main import app
from app.deps import get_db
from fastapi import HTTPException

def claims(token,settings):
    if token not in {'qa-owner','qa-other','qa-admin'}:raise HTTPException(401,'Invalid regression identity')
    return {'sub':token,**({'role':'admin'} if token=='qa-admin' else {})}
auth._verify_clerk_token=claims
for subject in ('qa-owner','qa-other','qa-admin'):
    headers={'Authorization':f'Bearer {subject}'}
    response=client.put('/v1/me/profile-quiz',headers=headers,json=dict(first_name='Regression',last_name='Member',
        username=subject.replace('-','_'),email=f'{subject}@example.invalid',gender='female',birthday='1990-01-15',
        tops_size='M',dresses_size='6',shoes_size='8',category_preferences=['clothes','shoes','handbag','accessories'],
        style_descriptors=['Classic'],jouft_goals=['Refresh My Closet'],subscription_plan='free',subscription_status='free',
        shipping_addresses=[dict(address_id=subject,label='Home',full_name='Regression Member',address_line1='1 Main St',
            city='Austin',state='TX',postal_code='78701',country='US',is_default=True)]))
    assert response.status_code==200,response.text
# Persist real fixture media/listings so browser flows exercise API hydration.
from test_api_integration import _make_image
photo=client.post('/v1/uploads/images',headers={'X-API-Key':'test-key'},data={'item_id':'browser-fixture'},
    files=[('images',('fixture.jpg',_make_image('QA'), 'image/jpeg'))])
assert photo.status_code==200,photo.text
image=photo.json()['uploaded_images'][0]['image_url']
listings={}
for subject,title in [('qa-owner','Regression jacket'),('qa-other','Regression blouse'),
                      ('qa-owner','Regression trade coat'),('qa-other','Regression trade pants')]:
    result=client.post('/v1/listings',headers={'X-API-Key':'test-key'},json=dict(title=title,category='clothes',
        brand='Gucci',condition='New',size='M',estimated_value=98765,status='Active',
        image=image,images=[image],description='A classic garment with original details.',
        analysis={'item_profile':{'color':'red','gender':'female'},'valuation':{'estimated_value':98765}}))
    assert result.status_code==200,result.text
    row=result.json();listings[title]=row['listing_id']
    get_db().execute('UPDATE listings SET owner_subject=? WHERE listing_id=?',(subject,row['listing_id']))
    get_db().commit()
get_db().create_trade_offer(offer_id='browser-trade',target_listing_id=listings['Regression trade coat'],
    offered_listing_id=listings['Regression trade pants'],offered_listing_ids=[listings['Regression trade pants']],
    from_subject='qa-other',to_subject='qa-owner',status='accepted',message='Fixture trade')

# Deny provider connections even if a future endpoint is accidentally called.
original=socket.socket.connect
original_dns=socket.getaddrinfo

def connect(sock,address):
    if isinstance(address,tuple) and str(address[0]) not in {'127.0.0.1','::1','localhost'}:raise RuntimeError('Provider access forbidden by regression server')
    return original(sock,address)
def dns(host,*args,**kwargs):
    if str(host) not in {'127.0.0.1','::1','localhost'}:raise RuntimeError('Provider DNS forbidden by regression server')
    return original_dns(host,*args,**kwargs)
socket.socket.connect=connect;socket.getaddrinfo=dns
if __name__=='__main__':
    import uvicorn
    uvicorn.run(app,host='127.0.0.1',port=9041,log_level='warning')
