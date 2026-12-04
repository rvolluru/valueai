"""Shared, category-scoped listing subcategory vocabulary."""
import json
import re
from .listing_registry import load_registry

SUBCATEGORIES = load_registry('listingSubcategories.json')
ALL_SUBCATEGORIES = sorted({value for values in SUBCATEGORIES.values() for value in values})


def normalize_subcategory(category, value):
    if value is None or value == '':
        return None
    token = re.sub(r'[\s-]+', '_', str(value).strip().lower())
    return token if token in SUBCATEGORIES.get(category, ()) else None


def validate_subcategory(category, value):
    normalized = normalize_subcategory(category, value)
    if value not in (None, '') and normalized is None:
        raise ValueError(f'Invalid subcategory for {category}')
    return normalized


def analysis_subcategory(category, analysis):
    if not isinstance(analysis, dict):
        return None
    profile = analysis.get('item_profile') or analysis
    if not isinstance(profile, dict):
        return None
    value = normalize_subcategory(category, profile.get('subcategory'))
    if value:
        return value
    # Legacy profiles: accept only a recognizable item type, not guesses from owner data.
    shipping = profile.get('shipping_profile')
    raw = str(shipping.get('item_type') or '').lower() if isinstance(shipping, dict) else ''
    aliases = {'clothes': {'dresses':'dress','tops':'top','trousers':'pants','outerwear_leather_jacket':'jacket','outerwear_fleece_jacket':'jacket'},
               'shoes': {'sneaker':'sneakers','boot':'boots','heel':'heels','sandal':'sandals'},
               'handbag': {'tote bag':'tote'}, 'accessories': {'glasses':'sunglasses','card holder':'cardholder'}}
    return normalize_subcategory(category, aliases.get(category, {}).get(raw, raw))
