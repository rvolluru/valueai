import {sizelyBrandGuide,sizeChartSourceLabel} from '../../../../packages/app-client/src/sizeChartReferences.mjs';
import {useEffect,useState} from 'react'
import {availableSizeCharts,defaultSizeChartId,LISTING_SIZE_SYSTEMS,SIZE_SYSTEM_LABELS,tagSizeOptions,resolveTagSize,formatTagSize,sizeEquivalentsText} from '../../../../packages/app-client/src/listingSizes.mjs'

export default function ListingSizeSelector({brand,category,subcategory,title,value,onChange,sizeDetails,onSizeDetailsChange,fallbackOptions=[],sourceUrl}) {
  const context={brand,category,subcategory,title}
  const charts=availableSizeCharts(context)
  const key=`${brand}:${category}:${subcategory||''}`
  const [selection,setSelection]=useState(null)
  const [systemSelection,setSystemSelection]=useState(null)
  const [custom,setCustom]=useState('')
  useEffect(()=>setCustom(sizeDetails && !sizeDetails.chart_id ? sizeDetails.tag_size : ''),[sizeDetails?.tag_size,sizeDetails?.chart_id])
  const chartId=selection?.key===key?selection.id:charts.some(chart=>chart.id===sizeDetails?.chart_id)?sizeDetails.chart_id:defaultSizeChartId(context,charts)
  const chart=charts.find(entry=>entry.id===chartId)
  const system=systemSelection?.key===key?systemSelection.system:(sizeDetails?.system||'US')

  useEffect(()=>{
    if(sizeDetails?.chart_id && !charts.some(entry=>entry.id===sizeDetails.chart_id)) {
      const result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system});
      onChange(result.size);onSizeDetailsChange?.(result.details);
    }
  },[key,title,sizeDetails?.chart_id]);

  const options=tagSizeOptions({chart,system,fallbackOptions,category})
  const commit=(tag,verified)=>{
    if(!tag.trim()){onChange('');onSizeDetailsChange?.(null);return}
    const result=resolveTagSize({...context,tagSize:tag,system,chartId:chart && (verified || options.includes(tag.trim())) ? chart.id:null})
    onChange(result.size);onSizeDetailsChange?.(result.details)
  }
  const selected=sizeDetails?.system===system && sizeDetails?.chart_id===(chart?.id||null) ? sizeDetails.tag_size : ''
  const chooseChart=id=>{
    setSelection({key,id});
    if(!sizeDetails?.tag_size)return;
    let result;
    try {result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system,chartId:id||null});}
    catch {result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system});}
    onChange(result.size);onSizeDetailsChange?.(result.details);
  };
  const supplementalGuide=sizelyBrandGuide(brand);
  const source=chart?.source||charts[0]?.source||sourceUrl
  return <div className="listing-size-selector">
    {charts.length>0 && <label><span>Size chart</span><select aria-label="Size chart" value={chartId} onChange={event=>chooseChart(event.target.value)}><option value="">Choose the item’s range</option>{charts.map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>}
    {chart && <p className="tiny-note">{chart.brand==='*'?'General guide':chart.brand} · {chart.title}</p>}
    {!charts.length && brand && <p className="tiny-note">No verified chart for this item type. Enter the original tag size without a conversion.</p>}
    <label><span>Sizing system on tag</span><select aria-label="Sizing system on tag" value={system} onChange={event=>{setCustom('');setSystemSelection({key,system:event.target.value})}}><option value="">Select sizing system</option>{system && !LISTING_SIZE_SYSTEMS.includes(system) && <option value={system} hidden disabled>{SIZE_SYSTEM_LABELS[system] || system} (saved)</option>}{LISTING_SIZE_SYSTEMS.map(entry=><option key={entry} value={entry}>{entry}</option>)}</select></label>
    {system && options.length>0 && <label><span>Size on tag</span><select aria-label="Size on tag" value={options.includes(selected)?selected:''} onChange={event=>{setCustom('');commit(event.target.value,Boolean(chart))}}><option value="">Select tag size</option>{options.map(option=><option key={option} value={option}>{formatTagSize(system,option)}</option>)}</select></label>}
    {system && <label><span>{options.length?'Size not listed? Enter it exactly as printed':'Size on tag'}</span><input aria-label="Custom tag size" maxLength={24} value={custom} onChange={event=>{setCustom(event.target.value);commit(event.target.value,false)}} placeholder="Enter original tag size" /></label>}
    {sizeDetails ? <div className="tiny-note"><strong>Original tag: {formatTagSize(sizeDetails.system,sizeDetails.tag_size)}</strong><p>{sizeEquivalentsText(sizeDetails)?`${sizeDetails.conversion_kind==='general'?'Approximate equivalents':'Verified equivalents'}: ${sizeEquivalentsText(sizeDetails)}`:'No verified conversion applied.'}</p></div> : value ? <p className="tiny-note">Current saved size: {value}. Original tag system has not been recorded.</p> : null}
    {value && <button className="ghost small" type="button" onClick={()=>{setCustom('');onChange('');onSizeDetailsChange?.(null)}}>Clear size</button>}
    {supplementalGuide && <p className="tiny-note">Additional brand reference: <a href={supplementalGuide.url} target="_blank" rel="noreferrer">{supplementalGuide.brand} size guide on Size.ly</a>. Choose the guide for your item’s category and range, and use the size printed on its tag.</p>}
    {source && <a className="tiny-note" href={source} target="_blank" rel="noreferrer">{sizeChartSourceLabel(source)}</a>}
  </div>
}
