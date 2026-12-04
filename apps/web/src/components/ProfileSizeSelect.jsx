export default function ProfileSizeSelect({label,options,value,onChange}) {
 const selected=Array.isArray(value)?value:String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
 return <details className="profile-size-select"><summary>{label}: {selected.length?selected.join(', '):'Choose sizes'}</summary><p className="tiny-note">Select all sizes you comfortably wear. Numeric clothing sizes are US sizes.</p><div className="tag-row">{options.map(x=><button type="button" key={x} aria-pressed={selected.includes(x)} className={`${selected.includes(x)?'pill':'ghost small'}${x.startsWith('US ')?' profile-shoe-size':''}`} onClick={()=>onChange(selected.includes(x)?selected.filter(v=>v!==x):[...selected,x])}>{x}</button>)}</div></details>;
}
