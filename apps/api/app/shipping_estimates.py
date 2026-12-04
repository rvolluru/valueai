"""Packed parcel estimates; category defaults are estimates, not measurements."""
import math


def positive_number(value):
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return round(number, 2) if math.isfinite(number) and number > 0 else None


def default_packed_dimensions(*parts):
    text = ' '.join(str(part or '') for part in parts).lower()
    rules = [
        (('belt', 'buckle', 'watch', 'jewelry', 'jewellery', 'sunglass', 'wallet', 'cardholder', 'card holder', 'bracelet', 'necklace', 'earring', 'ring'), (8, 8, 3)),
        (('boot',), (16, 12, 7)),
        (('sneaker', 'runner'), (16, 12, 8)),
        (('shoe', 'heel', 'mule', 'loafer', 'slingback', 'sandal'), (14, 10, 5)),
        (('flanerie', 'batignolles', 'onthego', 'large tote'), (20, 16, 8)),
        (('mini bag', 'small handbag', 'galleria'), (14, 10, 6)),
        (('handbag', 'bag', 'tote'), (16, 12, 8)),
        (('coat', 'suede', 'leather jacket', 'overshirt'), (16, 12, 6)),
        (('jacket', 'blazer', 'blouson', 'fleece'), (16, 12, 5)),
        (('shirt', 'shorts', 'scarf', 'shawl', 'accessories', 'hat', 'glove'), (12, 10, 3)),
        (('dress', 'jumpsuit', 'clothes', 'clothing', 'pant', 'skirt'), (14, 10, 4)),
    ]
    for words, dimensions in rules:
        if any(word in text for word in words):
            return dict(zip(('length', 'width', 'height'), dimensions))
    return None


def validate_parcel(weight, dimensions):
    weight = positive_number(weight)
    values = [positive_number(dimensions.get(key)) for key in ('length', 'width', 'height')]
    if weight is None or any(value is None for value in values):
        raise ValueError('Packed weight and dimensions are unavailable. Update the listing analysis before getting a label.')
    if weight > 80:
        raise ValueError('Estimated packed weight exceeds the 5 lb standard shipping allowance. Contact support.')
    if any(value > maximum for value, maximum in zip(sorted(values, reverse=True), (16, 12, 8))):
        raise ValueError('Estimated packed dimensions exceed the 16 × 12 × 8 inch standard shipping allowance. Contact support.')
    return {'weight_oz': weight, **dict(zip(('length', 'width', 'height'), values)), 'distance_unit': 'in'}
