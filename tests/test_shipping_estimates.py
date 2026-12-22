import pytest
from fastapi import HTTPException
from app.shipping_estimates import validate_parcel, default_packed_dimensions
from app.settings import Settings
from app.main import _estimated_shipping_dimensions_from_listing, _estimated_shipping_weight_oz_from_listing
from app.gpt_item_profile import GptItemProfiler


def test_analysis_normalization_retains_estimated_packed_dimensions_and_large_weights():
    profiler = GptItemProfiler.__new__(GptItemProfiler)
    result = profiler._normalize_shipping_profile({'estimated_weight_oz':320,'estimated_length_in':20,'estimated_width_in':15,'estimated_height_in':10},category='handbag',model_identification={},visual_signatures=[])
    assert result['estimated_weight_oz']==320
    assert result['estimated_length_in']==20 and result['dimensions_source']=='analysis'
    listing={'analysis':{'item_profile':{'shipping_profile':result}}}
    assert _estimated_shipping_weight_oz_from_listing(listing,Settings())==320
    parcel=validate_parcel(320,_estimated_shipping_dimensions_from_listing(listing))
    assert parcel['weight_oz']==320 and parcel['length']==20


def test_legacy_listing_uses_item_type_estimates_not_full_allowance():
    listing={'category':'shoes','title':'Leather loafers'}
    assert _estimated_shipping_dimensions_from_listing(listing)=={'length':14,'width':10,'height':5}
    assert _estimated_shipping_weight_oz_from_listing(listing,Settings())==40
    with pytest.raises(HTTPException):
        _estimated_shipping_dimensions_from_listing({'title':'Unknown','category':'unknown'})


@pytest.mark.parametrize('weight,dimensions', [(0,{'length':12,'width':10,'height':3}), (12,{'length':0,'width':10,'height':3}), (12,{'length':12,'width':None,'height':3}), (float('nan'),{'length':12,'width':10,'height':3}), (0.001,{'length':12,'width':10,'height':3})])
def test_missing_or_invalid_estimates_are_blocked(weight,dimensions):
    with pytest.raises(ValueError): validate_parcel(weight,dimensions)


def test_rotated_parcel_is_eligible():
    assert validate_parcel(24,{'length':8,'width':16,'height':12})['weight_oz']==24


@pytest.mark.parametrize('weight', [-10, 'bad', '-10 oz', float('nan'), True])
def test_invalid_weight_does_not_silently_use_default(weight):
    with pytest.raises(HTTPException):
        _estimated_shipping_weight_oz_from_listing({'analysis':{'item_profile':{'shipping_profile':{'estimated_weight_oz':weight}}}}, Settings())
