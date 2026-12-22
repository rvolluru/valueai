import {useState} from 'react';
export default function ProfileSizeSelect({label,options,value,onChange}) {
 const [system,setSystem]=useState('US');
 const shoes=options.some(x=>x.startsWith('EU '));
 const shown=shoes?options.filter(x=>x.startsWith(system+' ')):options;
 const selected=Array.isArray(value)?value:String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
 return <details className="profile-size-select"><summary>{label}: {selected.length?selected.join(', '):'Choose sizes'}</summary><p className="tiny-note">{shoes?"Select sizes in US, EU or IT. Matching uses the shoe’s size chart; general conversions are approximate.":"Select all sizes you comfortably wear. Numeric clothing sizes are US sizes."}</p>{shoes && <div className="tag-row" aria-label="Shoe sizing system">{["US","EU","IT"].map(x=><button key={x} type="button" aria-pressed={system===x} className={system===x?"pill":"ghost small"} onClick={()=>setSystem(x)}>{x}</button>)}</div>}<div className="tag-row">{shown.map(x=><button type="button" key={x} aria-pressed={selected.includes(x)} className={`${selected.includes(x)?'pill':'ghost small'}${shoes?' profile-shoe-size':''}`} onClick={()=>onChange(selected.includes(x)?selected.filter(v=>v!==x):[...selected,x])}>{x}</button>)}</div></details>;
}
