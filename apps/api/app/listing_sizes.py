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
    return [chart for chart in REGISTRY['charts']
            if brand_key(chart['brand'])==brand_key(brand) and chart['category']==category
            and (subcategory in chart['subcategories'] or (category=='shoes' and not subcategory))
            and (not gender or chart['gender'] in (gender,'unisex'))
            and (not chart.get('requires_title') or chart['requires_title'] in text)
            and (not chart.get('excludes_title') or chart['excludes_title'] not in text)]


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
        rows=[row for row in chart['rows'] if row.get(system)==tag]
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
                 'source_url':chart['source'] if chart else None,'verified_on':chart['verified_on'] if chart else None}


def listing_display_size(listing):
    details = listing.get('size_details')
    if isinstance(details, dict) and details.get('tag_size'):
        return tag_label(details.get('system'), details['tag_size'])
    return str(listing.get('size') or '')
