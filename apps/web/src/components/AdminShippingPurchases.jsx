import { useEffect, useState } from 'react'
export default function AdminShippingPurchases({ apiBaseUrl, getToken }) {
  const [items,setItems]=useState([]), [error,setError]=useState(''), [busy,setBusy]=useState(false)
  async function request(path,body) {
    const token=await getToken()
    const response=await fetch(`${apiBaseUrl.replace(/\/$/,'')}/v1/admin/shipping-purchases${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
    const data=await response.json();if(!response.ok)throw new Error(data.detail || 'Shipping request failed');return data
  }
  async function load(){try{setItems((await request('')).items || [])}catch(e){setError(e.message)}}
  useEffect(()=>{load()},[apiBaseUrl,getToken])
  async function action(item,kind){
    if(kind==='refund' && !window.confirm('Request a refund for this unused label? Shippo decides eligibility; a request does not guarantee a refund.'))return
    setBusy(true);setError('')
    try{const transaction_id=kind==='reconcile'?window.prompt('Shippo transaction ID (leave blank to search existing transactions):'):null;if(kind==='reconcile' && transaction_id===null)return;await request(`/${item.purchase_id}/${kind}`,{confirmed:true,transaction_id});await load()}catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <section><h3>Shipping purchases</h3><p>Latest 200 purchases. Reconciliation reads existing Shippo transactions; it never purchases another label.</p>{error && <p className="error-text">{error}</p>}<button className="ghost" disabled={busy} onClick={load}>Refresh</button>{items.map(item=><article className="panel" key={item.purchase_id}><strong>Trade {item.offer_id}</strong><p>{item.status} · Trade: {item.offer_status} · {item.created_at}</p><p>Tracking: {item.result.tracking_number || 'Unavailable'} · Refund: {item.result.refund?.status || 'None'}</p>{item.shipments.filter(s=>s.from_subject===item.owner_subject).map(s=><p key={s.shipment_id}>Shipment: {s.tracking_status || s.status}</p>)}<div className="button-row"><button className="ghost" disabled={busy} onClick={()=>action(item,'reconcile')}>Reconcile purchase</button><button className="ghost" disabled={busy || item.status!=='purchased' || Boolean(item.result.refund)} onClick={()=>action(item,'refund')}>Request unused-label refund</button>{item.result.refund && <button className="ghost" disabled={busy} onClick={()=>action(item,'refund-status')}>Refresh refund status</button>}</div></article>)}</section>
}
