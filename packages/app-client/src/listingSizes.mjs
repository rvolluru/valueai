import registry from './brandSizeCharts.json' with {type:'json'};

export const LISTING_SIZE_SYSTEMS = ['US','EU','IT'];
export const SIZE_SYSTEMS = ['US','IT','EU','FR','UK','ALPHA','JEANS','CM','UNSPECIFIED'];
export const SIZE_SYSTEM_LABELS = {US:'US',IT:'Italian (IT)',EU:'European (EU)',FR:'French (FR)',UK:'UK',ALPHA:'Letters (XS, S, M…)',JEANS:'Jeans',CM:'Centimetres',UNSPECIFIED:'Not marked / unknown'};
export const BRAND_SIZE_CHARTS = registry.charts;
export function brandKey(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
}
export function itemGender(title='') {
  if (/\b(women['’]?s?|female|ladies)\b/i.test(title)) return 'women';
  if (/\b(men['’]?s?|male)\b/i.test(title)) return 'men';
  return null;
}
export function availableSizeCharts({brand,category,subcategory,title=''}) {
  const gender=itemGender(title), text=String(title).toLowerCase();
  const scoped=BRAND_SIZE_CHARTS.filter(chart=>chart.category===category
    && (chart.subcategories.includes(subcategory) || (category==='shoes' && !subcategory))
    && (!gender || [gender,'unisex'].includes(chart.gender))
    && (!chart.requires_title || text.includes(chart.requires_title))
    && (!chart.excludes_title || !text.includes(chart.excludes_title)));
  const branded=scoped.filter(chart=>brandKey(chart.brand)===brandKey(brand));
  return branded.length ? branded : scoped.filter(chart=>chart.brand==='*');
}
export function formatTagSize(system,tag) {
  return ['ALPHA','UNSPECIFIED'].includes(system) ? tag : `${system==='JEANS'?'Jeans':system} ${tag}`;
}
export function resolveTagSize({brand,category,subcategory,title='',tagSize,system,chartId=null}) {
  const tag=String(tagSize || '').trim();
  if (!tag || tag.length>24 || !SIZE_SYSTEMS.includes(system)) throw new Error('Enter the size and sizing system printed on the tag.');
  const chart=chartId ? availableSizeCharts({brand,category,subcategory,title}).find(entry=>entry.id===chartId) : null;
  if (chartId && !chart) throw new Error('This chart does not apply to the item.');
  const rowValue=row=>row[system] ?? (category==='shoes' && ['EU','IT'].includes(system) ? row[system==='IT'?'EU':'IT'] : undefined);
  const rows=chart ? chart.rows.filter(row=>rowValue(row)===tag) : [];
  if (chart && !rows.length) throw new Error('Tag size is not in the selected chart.');
  const equivalents={};
  for(const row of rows)for(const [key,value] of Object.entries(row)) {
    if(key!==system && !(equivalents[key]||[]).includes(value)) (equivalents[key]??=[]).push(value);
  }
  const us=system==='US'?[tag]:(equivalents.US||[]);
  const size=us.length===1 && /^\d+(?:\.\d+)?$/.test(us[0]) ? (category==='shoes'?`US ${us[0]}`:us[0]) : formatTagSize(system,tag);
  return {size,details:{tag_size:tag,system,chart_id:chartId,equivalents,source_url:chart?.source||null,verified_on:chart?.verified_on||null,conversion_kind:chart?(chart.approximate?'general':'brand'):null}};
}
export function tagSizeOptions({chart,system,fallbackOptions=[],category}) {
  if(!system)return [];
  if(chart)return [...new Set(chart.rows.map(row=>row[system] ?? (category==='shoes' && ['EU','IT'].includes(system)?row[system==='IT'?'EU':'IT']:undefined)).filter(Boolean))];
  if(category==='shoes' && ['EU','IT'].includes(system))return Array.from({length:31},(_,i)=>String(34+i*.5));
  if(system==='ALPHA')return fallbackOptions.filter(value=>/^[A-Za-z]+$/.test(value));
  if(system==='US')return fallbackOptions.map(value=>category==='shoes'?value.replace(/^US\s+/i,''):value).filter(value=>/^\d+(?:\.\d+)?$/.test(value));
  return system==='UNSPECIFIED'?fallbackOptions:[];
}
export function sizeEquivalentsText(details) {
  return Object.entries(details?.equivalents||{}).map(([system,values])=>values.map(value=>formatTagSize(system,value)).join(' / ')).join(' · ');
}
export function listingDisplaySize(listing) {
  const details=listing?.size_details||listing?.sizeDetails;
  return details?.tag_size ? formatTagSize(details.system,details.tag_size) : (listing?.size || 'N/A');
}

export function defaultSizeChartId(context, charts=availableSizeCharts(context)) {
  if(charts.length!==1)return '';
  const genders=new Set(BRAND_SIZE_CHARTS.filter(chart=>brandKey(chart.brand)===brandKey(context.brand)).map(chart=>chart.gender).filter(gender=>gender!=='unisex'));
  return itemGender(context.title)||charts[0].gender==='unisex'||genders.size===1 ? charts[0].id : '';
}
