import {useId,useState} from 'react';
import {compactMarketplaceGuidance} from '../../../../packages/app-client/src/marketplaceGuidance.mjs';
export default function MarketplaceGuidance({reasons,hasMatches,onAction,sessionKey='member'}) {
  const key=`jouft.market-guidance.dismissed.${sessionKey}`;
  const [dismissed,setDismissed]=useState(()=>{try{return sessionStorage.getItem(key)==='1'}catch{return false}});
  const [expanded,setExpanded]=useState(null);const id=useId();
  const {rows,summary,primary}=compactMarketplaceGuidance(reasons);
  if(dismissed||!rows.length)return null;
  const open=expanded??!hasMatches;
  return <aside className="market-guidance-panel" aria-label="Find more matches">
    <div className="market-guidance-overview"><div><strong>Find more matches</strong><p>{summary}</p></div><div className="market-guidance-controls">
      {primary&&!open&&<button type="button" className="ghost small" onClick={()=>onAction(primary.action)}>{primary.label}</button>}
      <button type="button" className="market-guidance-link" aria-expanded={open} aria-controls={id} onClick={()=>setExpanded(!open)}>{open?'Hide suggestions':'Show suggestions'} <span aria-hidden="true">{open?'▴':'▾'}</span></button>
      <button type="button" className="market-guidance-dismiss" aria-label="Dismiss suggestions for this session" onClick={()=>{try{sessionStorage.setItem(key,'1')}catch{}setDismissed(true)}}>×</button>
    </div></div>
    {open&&<ul id={id} className="market-guidance-rows">{rows.map(row=><li key={row.code}><span>{row.title}</span><button type="button" className="market-guidance-link" onClick={()=>onAction(row.action)}>{row.label} <span aria-hidden="true">→</span></button></li>)}</ul>}
  </aside>;
}
