"""Verified size conversions. Original tag data is retained independently."""
import json
import re
import unicodedata
from .listing_registry import load_registry

REGISTRY = load_registry('brandSizeCharts.json')
SYSTEMS = ('US','IT','EU','FR','UK','ALPHA','JEANS','CM','UNSPECIFIED')


def brand_key(value):
    text=unicodedata.normalize('NFKD',str(value or ''))
    return re.sub(r'[^a-z0-9]','',text.encode('ascii','ignore').decode().lower())


def item_gender(title):
    text=str(title or '').lower()
    if re.search(r"\b(women['’]?s?|female|ladies)\b",text):return 'women'
    if re.search(r"\b(men['’]?s?|male)\b",text):return 'men'
    return None


def applicable_charts(brand,category,subcategory=None,title=''):
    gender=item_gender(title)
    text=str(title or '').lower()
    scoped = [chart for chart in REGISTRY['charts']
            if chart['category']==category
            and (subcategory in chart['subcategories'] or (category=='shoes' and not subcategory))
            and (not gender or chart['gender'] in (gender,'unisex'))
            and (not chart.get('requires_title') or chart['requires_title'] in text)
            and (not chart.get('excludes_title') or chart['excludes_title'] not in text)]
    branded = [chart for chart in scoped if brand_key(chart['brand'])==brand_key(brand)]
    return branded or [chart for chart in scoped if chart['brand']=='*']


def tag_label(system,tag):
    return tag if system in ('ALPHA','UNSPECIFIED') else f"{'Jeans' if system=='JEANS' else system} {tag}"


def resolve_size_details(*,brand,category,subcategory,title,details):
    if not isinstance(details,dict):raise ValueError('Size details must contain the original tag size and sizing system')
    tag=str(details.get('tag_size') or '').strip()
    system=str(details.get('system') or '').upper()
    if not tag or len(tag)>24 or system not in SYSTEMS:raise ValueError('Enter a tag size (up to 24 characters) and valid sizing system')
    chart_id=details.get('chart_id') or None
    equivalents={}
    chart=None
    if chart_id:
        chart=next((c for c in applicable_charts(brand,category,subcategory,title) if c['id']==chart_id),None)
        if not chart:raise ValueError('The size chart does not apply to this brand and item category')
        rows=[row for row in chart['rows'] if (row.get(system) or (row.get('EU' if system=='IT' else 'IT') if category=='shoes' and system in ('EU','IT') else None))==tag]
        if not rows:raise ValueError('The original tag size is not in the selected chart; save it without a conversion instead')
        for row in rows:
            for key,value in row.items():
                if key!=system and value not in equivalents.setdefault(key,[]):equivalents[key].append(value)
    us=[tag] if system=='US' else equivalents.get('US',[])
    if len(us)==1 and re.fullmatch(r'\d+(?:\.\d+)?',us[0]):
        size=f'US {us[0]}' if category=='shoes' else us[0]
    else:
        size=tag_label(system,tag)
    return size,{'tag_size':tag,'system':system,'chart_id':chart_id,'equivalents':equivalents,
                 'source_url':chart['source'] if chart else None,'verified_on':chart['verified_on'] if chart else None,
                 'conversion_kind': ('general' if chart.get('approximate') else 'brand') if chart else None}


def listing_display_size(listing):
    details = listing.get('size_details')
    if isinstance(details, dict) and details.get('tag_size'):
        return tag_label(details.get('system'), details['tag_size'])
    return str(listing.get('size') or '')


def _shoe_token(value):
    match = re.fullmatch(r'\s*(US|EU|IT|UK|CM)?\s*(\d+(?:\.\d+)?)\s*', str(value or ''), re.I)
    if not match:
        return None
    return (match[1] or 'US').upper(), f'{float(match[2]):g}'


def shoe_size_matches(listing, allowed):
    """Match in the shoe's range, never the viewer/owner's profile gender."""
    details = listing.get('size_details') or {}
    if details.get('system') == 'UNSPECIFIED':
        return False
    original = tag_label(details['system'], details['tag_size']) if details.get('tag_size') else listing.get('size')
    if re.sub(r'\s+', '', str(original or '')).casefold() in {re.sub(r'\s+', '', str(value)).casefold() for value in allowed}:
        return True
    token = _shoe_token(original)
    if not token:
        return False
    preferences = {_shoe_token(value) for value in allowed} - {None}
    if token in preferences:
        return True
    charts = applicable_charts(listing.get('brand'), 'shoes', listing.get('subcategory'), listing.get('title'))
    if details.get('chart_id'):
        charts = [chart for chart in charts if chart['id'] == details['chart_id']]
    # Ambiguous men's/women's ranges must be selected on the listing first.
    if len(charts) != 1:
        return False
    chart = charts[0]
    for row in chart['rows']:
        tokens = {(system, f'{float(value):g}') for system, value in row.items()
                  if system in ('US', 'EU', 'IT', 'UK', 'CM') and re.fullmatch(r'\d+(?:\.\d+)?', value)}
        for system, value in list(tokens):
            if system in ('EU', 'IT') and ('IT' if system == 'EU' else 'EU') not in row:
                tokens.add(('IT' if system == 'EU' else 'EU', value))
        if token in tokens and tokens & preferences:
            return True
    return False
