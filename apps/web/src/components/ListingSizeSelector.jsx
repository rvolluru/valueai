import {useEffect,useState} from 'react'
import {availableSizeCharts,defaultSizeChartId,SIZE_SYSTEMS,SIZE_SYSTEM_LABELS,tagSizeOptions,resolveTagSize,formatTagSize,sizeEquivalentsText} from '../../../../packages/app-client/src/listingSizes.mjs'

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
  const system=systemSelection?.key===key?systemSelection.system:(sizeDetails?.system||'')

  useEffect(()=>{
    if(sizeDetails?.chart_id && !charts.some(entry=>entry.id===sizeDetails.chart_id)) {
      const result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system});
      onChange(result.size);onSizeDetailsChange?.(result.details);
    }
  },[key,title,sizeDetails?.chart_id]);

  const options=tagSizeOptions({chart,system,fallbackOptions,category})
  const commit=(tag,verified)=>{
    if(!tag.trim()){onChange('');onSizeDetailsChange?.(null);return}
    const result=resolveTagSize({...context,tagSize:tag,system,chartId:verified?chart?.id:null})
    onChange(result.size);onSizeDetailsChange?.(result.details)
  }
  const selected=sizeDetails?.system===system && sizeDetails?.chart_id===(chart?.id||null) ? sizeDetails.tag_size : ''
  const source=chart?.source||charts[0]?.source||sourceUrl
  return <div className="listing-size-selector">
    {charts.length>0 && <label><span>Brand size chart</span><select aria-label="Brand size chart" value={chartId} onChange={event=>setSelection({key,id:event.target.value})}><option value="">Choose the item’s range</option>{charts.map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>}
    {chart && <p className="tiny-note">{chart.brand} · {chart.title}</p>}
    {!charts.length && brand && <p className="tiny-note">No verified chart for this item type. Enter the original tag size without a conversion.</p>}
    <label><span>Sizing system on tag</span><select aria-label="Sizing system on tag" value={system} onChange={event=>{setCustom('');setSystemSelection({key,system:event.target.value})}}><option value="">Select sizing system</option>{SIZE_SYSTEMS.map(entry=><option key={entry} value={entry}>{SIZE_SYSTEM_LABELS[entry]}</option>)}</select></label>
    {system && options.length>0 && <label><span>Size on tag</span><select aria-label="Size on tag" value={options.includes(selected)?selected:''} onChange={event=>{setCustom('');commit(event.target.value,Boolean(chart))}}><option value="">Select tag size</option>{options.map(option=><option key={option} value={option}>{formatTagSize(system,option)}</option>)}</select></label>}
    {system && <label><span>{options.length?'Size not listed? Enter it exactly as printed':'Size on tag'}</span><input aria-label="Custom tag size" maxLength={24} value={custom} onChange={event=>{setCustom(event.target.value);commit(event.target.value,false)}} placeholder="No conversion will be assumed" /></label>}
    {sizeDetails ? <div className="tiny-note"><strong>Original tag: {formatTagSize(sizeDetails.system,sizeDetails.tag_size)}</strong><p>{sizeEquivalentsText(sizeDetails)?`Verified equivalents: ${sizeEquivalentsText(sizeDetails)}`:'No verified conversion applied.'}</p></div> : value ? <p className="tiny-note">Current saved size: {value}. Original tag system has not been recorded.</p> : null}
    {value && <button className="ghost small" type="button" onClick={()=>{setCustom('');onChange('');onSizeDetailsChange?.(null)}}>Clear size</button>}
    {source && <a className="tiny-note" href={source} target="_blank" rel="noreferrer">Official size chart</a>}
  </div>
}
