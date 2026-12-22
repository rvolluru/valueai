import pytest
from app.admin_listing_review import gemini_review, gemini_review_flags


def listing(verdict='likely_authentic', condition='New', wear='pristine', tier='pristine', confidence=.9, **extra):
    return dict(brand='Gucci',title='Bag',condition=condition,estimated_value=5000,
        analysis={'item_profile':{'_provider':'hybrid','authenticity_screen':{'verdict':verdict,'confidence':.85,'reasons':['Hardware reviewed'],'required_checks':['Inspect serial number']},
        'visual_condition_assessment':{'wear_level':wear,'pricing_tier':tier,'confidence':confidence,'evidence':['Scuffing on corners']}}},**extra)


def test_missing_ocr_and_high_value_never_create_authenticity_flag():
    from app.main import _admin_listing_auth_risk_details
    value=listing()
    assert _admin_listing_auth_risk_details(value)==[]
    value['analysis']['item_profile']['label_ocr']={'brand_text':'wrong brand'}
    assert _admin_listing_auth_risk_details(value)==[]


@pytest.mark.parametrize('verdict,severity', [('likely_counterfeit','high'),('inconclusive','medium')])
def test_gemini_verdict_and_reasons_create_review_flags(verdict,severity):
    flag=gemini_review_flags(listing(verdict=verdict))[0]
    assert flag['code']==f'authenticity_{verdict}' and flag['severity']==severity
    assert 'Hardware reviewed' in flag['evidence'] and 'serial number' in flag['evidence']


@pytest.mark.parametrize('condition,wear,tier,conflict',[
 ('NewWithTags','minimal','excellent',True),('New','visible','pre_owned',True),
 ('LikeNew','heavy','worn',True),('LikeNew','minimal','excellent',False),
 ('Like New','pristine','new_in_box',False),('New','unclear','unclear',False),
 ('NewWithTags','pristine','pristine',False)])
def test_visual_condition_compared_to_current_user_selection(condition,wear,tier,conflict):
    flags=gemini_review_flags(listing(condition=condition,wear=wear,tier=tier))
    assert any(flag['code']=='condition_discrepancy' for flag in flags)==conflict
    if conflict:
        flag=next(f for f in flags if f['code']=='condition_discrepancy')
        assert condition in flag['description'] and 'Scuffing' in flag['evidence']


def test_low_or_missing_condition_confidence_does_not_invent_conflict():
    for confidence in [None,.2,float('nan'),2,'bad']:
        assert gemini_review_flags(listing(wear='heavy',tier='worn',confidence=confidence))==[]


def test_unknown_or_non_gemini_provider_is_not_reported_as_gemini():
    for provider in ['', 'openai']:
        value=listing(verdict='likely_counterfeit',wear='heavy')
        value['analysis']['item_profile']['_provider']=provider
        assert gemini_review(value)['verdict']=='not_assessed'
        assert gemini_review_flags(value)==[]


def test_saved_gemini_identity_and_explicit_hybrid_provenance_are_supported():
    value=listing();profile=value['analysis']['item_profile'];profile.pop('_provider')
    profile['_identity_origin']='gemini'
    assert gemini_review(value)['provider']=='gemini'
    profile.pop('_identity_origin');profile['_workflow']={'hybrid':{'identification_provider':'gemini','valuation_provider':'openai'}}
    assert gemini_review(value)['provider']=='gemini'


def test_admin_context_contains_assessment_and_conditions_without_changing_listing():
    from app.main import _admin_listing_with_review_context
    value=listing(wear='visible',tier='pre_owned')
    result=_admin_listing_with_review_context(value)
    assert result['admin_ai_review']['declared_condition']=='New'
    assert 'condition_discrepancy' in result['admin_auth_flags']
    assert value['condition']=='New' and 'admin_ai_review' not in value
