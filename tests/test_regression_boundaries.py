"""Category matrix and representative assembled-app read load; no paid providers."""
import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from time import monotonic
import pytest
from test_application_contracts import application

SUBCATEGORIES=json.loads(Path('packages/app-client/src/listingSubcategories.json').read_text())
CASES=[(category,subcategory) for category,values in SUBCATEGORIES.items() for subcategory in values]

@pytest.mark.parametrize('category,subcategory',CASES)
def test_mannequin_prompt_contract_covers_every_supported_subcategory(category,subcategory):
    from app.main import _mannequin_generation_prompt
    from app.mannequin_fidelity import clothing_attempts
    kind,prompt=_mannequin_generation_prompt(category=category,title=subcategory.replace('_',' '),description='')
    assert kind and prompt
    attempts=clothing_attempts(prompt,kind)
    assert attempts
    for _,_,text in attempts:
        assert 'PRODUCT-FIRST CLOSE-UP FRAMING' in text
        assert 'Do not crop the product' in text
    if category=='accessories':
        assert kind=='mannequin_accessory'
        assert 'Never show a full-body mannequin' in prompt
    elif category=='shoes':assert kind=='mannequin_shoes'


def test_representative_concurrent_closet_reads_keep_payloads_private(application):
    from test_invitation_trials import insert_trial_listing
    client,db,_=application
    for index in range(1000):insert_trial_listing(db,'load-'+str(index),subject='owner')
    def read(_):
        start=monotonic()
        response=client.get('/v1/listings?mine=true&limit=50',headers={'Authorization':'Bearer owner'})
        assert response.status_code==200,response.text
        assert len(response.json()['items'])==50
        assert all('estimated_value' not in row for row in response.json()['items'])
        return monotonic()-start
    with ThreadPoolExecutor(4) as pool:durations=sorted(pool.map(read,range(24)))
    assert durations[int(len(durations)*.95)]<5, 'Fixture closet p95 exceeds five-second CI budget'
