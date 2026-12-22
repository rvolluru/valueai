import {useEffect, useRef, useState} from 'react'

export default function TransactionHistory({fetchPage}) {
  const [items,setItems]=useState([]),[cursor,setCursor]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
  const request=useRef(0)
  async function load(append=false){
    const id=++request.current
    setBusy(true);setError('')
    try{const page=await fetchPage(append?cursor:null);if(id!==request.current)return;setItems(prev=>append?[...prev,...page.items]:page.items);setCursor(page.next_cursor)}
    catch(e){if(id===request.current)setError(!e.message || /^(load failed|failed to fetch|network)/i.test(e.message) ? 'Transactions could not be loaded. Check your connection and try again.' : e.message)}
    finally{if(id===request.current)setBusy(false)}
  }
  useEffect(()=>{load();return()=>{request.current++}},[])
  const money=(amount,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency:currency.toUpperCase()}).format(amount/100)
  return <section aria-labelledby="transactions-title"><h3 id="transactions-title">Transactions</h3><p>Your card charges for subscriptions, shipping labels and other payments. Pending authorizations and refunds are identified below.</p><button className="ghost small" disabled={busy} onClick={()=>load()}>Refresh</button>
    {error&&<p role="alert" className="error-text">{error} <button className="ghost small" disabled={busy} onClick={()=>load()}>Try again</button></p>}
    {busy&&<p role="status">Loading transactions…</p>}
    {!busy&&!error&&!items.length&&<p>No card transactions yet.</p>}
    <div className="transaction-history">{items.map(item=><article className="panel" key={item.transaction_id}><div className="button-row"><strong>{money(item.amount,item.currency)}</strong><span>{item.status.replaceAll('_',' ')}{item.test_mode?' · Test payment':''}</span></div><p>{item.description}</p>{item.status==='failed'&&<div className="transaction-failure"><p><strong>Why it failed: </strong>{item.failure_reason||'The payment provider did not supply a specific reason.'}</p>{item.failure_action&&<p>{item.failure_action}</p>}</div>}<p className="tiny-note">{new Date(item.created_at).toLocaleString()} · {item.card_brand||'Card'} •••• {item.card_last4}</p>{item.refunded_amount>0&&<p>Refunded: {money(item.refunded_amount,item.currency)}</p>}{item.receipt_url&&<a className="ghost small" href={item.receipt_url} target="_blank" rel="noreferrer">View receipt</a>}</article>)}</div>
    {cursor&&<button className="ghost" disabled={busy} onClick={()=>load(true)}>Load more</button>}
  </section>
}
