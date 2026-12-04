"""Explain marketplace eligibility without returning other members' inventory."""
import re

def marketplace_guidance(own, targets, profile, sent_pairs, matches_preferences, tolerance_for, *, complete=True):
    active = [x for x in own if str(x.get('status', '')).lower() == 'active']
    review = sum(str(x.get('status', '')).lower() == 'review' for x in own)
    reasons = []
    def add(code, message, action, label):
        reasons.append(dict(code=code, message=message, action=action, label=label))
    if review:
        add('review', f'You have {review} listing{"s" if review != 1 else ""} ready to review. Publish {"them" if review != 1 else "it"} to find more matches.', 'review', 'Review listings')
    if not active:
        if not review:
            add('publish', 'Publish your first listing to find items you can trade for.', 'closet', 'Go to My Closet')
        return {'reasons': reasons, 'complete': complete}
    size_blocked = category_blocked = eligible = sent = False
    missing_sizes = set()
    excluded_categories = set()
    subject = active[0].get('owner_subject')
    for target in targets:
        if target.get('owner_subject') == subject or str(target.get('status', '')).lower() != 'active':
            continue
        value = float(target.get('estimated_value') or 0)
        if value <= 0:
            continue
        tolerance, _ = tolerance_for(value)
        candidates = [x for x in active if float(x.get('estimated_value') or 0) > 0 and abs(float(x['estimated_value']) - value) <= tolerance]
        if not candidates:
            continue
        if not matches_preferences(target, profile):
            relaxed = {**(profile or {}), 'category_preferences': []}
            if matches_preferences(target, relaxed):
                category_blocked = True
                category = str(target.get('category', '')).lower()
                text = str(target.get('title', '')).lower()
                label = {'shoes': 'Shoes', 'handbag': 'Handbags', 'accessories': 'Accessories'}.get(category)
                if category == 'clothes':
                    for pattern, name in [(r'\b(dress|dresses|gown|gowns)\b','Dresses'),(r'\b(skirt|skirts)\b','Skirts'),(r'\b(jacket|jackets|blazer|blazers|coat|coats|bomber)\b','Jackets'),(r'\b(pants|trousers|jeans|shorts)\b','Bottoms'),(r'\b(top|tops|shirt|shirts|blouse|sweater|t-shirt)\b','Tops')]:
                        if re.search(pattern, text):
                            label = name
                            break
                excluded_categories.add(label or 'Clothing')
            else:
                size_blocked = True
                text = str(target.get('title', '')).lower()
                field, label = ('shoes_size', 'shoe') if target.get('category') == 'shoes' else ('', 'clothing')
                for pattern, key, name in [(r'\b(dress|dresses|gown|gowns)\b','dresses_size','dress'),(r'\b(skirt|skirts|pants|trousers|jeans|shorts)\b','bottoms_size','bottom'),(r'\b(jacket|jackets|blazer|blazers|coat|coats|bomber|top|tops|shirt|shirts|blouse|sweater|t-shirt)\b','tops_size','top')]:
                    if target.get('category') == 'clothes' and re.search(pattern, text):
                        field, label = key, name
                        break
                if field and not str((profile or {}).get(field) or '').strip():
                    missing_sizes.add(label)
            continue
        if any((str(target.get('listing_id')), str(x.get('listing_id'))) not in sent_pairs for x in candidates):
            eligible = True
        else:
            sent = True
    if size_blocked:
        message = ('Add your ' + ', '.join(sorted(missing_sizes)) + ' sizes to see matching items.') if missing_sizes else 'Some items in your trade value range do not match your saved sizes. Check your size preferences.'
        add('sizes', message, 'preferences', 'Update sizes')
    if category_blocked:
        add('categories', 'Your preferences exclude ' + ', '.join(sorted(excluded_categories)) + '. Include these categories to find more matches.', 'preferences', 'Edit preferences')
    if not eligible and not size_blocked and not category_blocked:
        if sent:
            add('requests', 'You already have trade requests for the eligible items found. Check your trades for updates.', 'inbox', 'View trades')
        elif complete:
            add('value', 'No items currently match your published listings’ value ranges.', 'closet', 'View My Closet')
    if not reasons and not eligible:
        add('unavailable', 'No matches found in the listings checked. You can review your closet or check again later.', 'closet', 'View My Closet')
    return {'reasons': reasons, 'complete': complete}
