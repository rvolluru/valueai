import { useEffect, useState } from 'react'

export default function AdminShippingRates({ apiBaseUrl, getToken }) {
  const [items, setItems] = useState([])
  const [offerId, setOfferId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    setBusy(true); setError('')
    try {
      const token = await getToken()
      const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/shipping-rates${offerId.trim() ? `?offer_id=${encodeURIComponent(offerId.trim())}` : ''}`, { headers: { Authorization: `Bearer ${token}` } })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not load rates')
      setItems(data.items || [])
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { load() }, [apiBaseUrl])
  return <section>
    <h3>Shippo rate responses</h3>
    <p>Latest 100 quote attempts. Selected means chosen for the quote, not necessarily purchased. Amounts below are carrier postage, separate from Jouft’s quoted customer price.</p>
    <form onSubmit={e => { e.preventDefault(); load() }} className="button-row">
      <input aria-label="Filter by trade ID" placeholder="Trade ID (optional)" value={offerId} onChange={e => setOfferId(e.target.value)} />
      <button className="ghost" disabled={busy}>{busy ? 'Loading…' : 'Refresh rates'}</button>
    </form>
    {error && <p className="error-text">{error}</p>}
    {!busy && !error && items.length === 0 && <p>No recorded rate responses. New shipping quotes will appear here.</p>}
    {items.map(item => <article className="panel" key={item.log_id}>
      <h4>Trade {item.offer_id}</h4>
      <p>{item.created_at} · {item.status} · Listing {item.listing_id || 'Unavailable'}</p>
      <p>Selected rate: {item.selected_rate_id || 'None'} · {item.selection_reason}</p>
      <div className="admin-data-table-wrap"><table className="admin-data-table"><thead><tr><th>Selection</th><th>Carrier / service</th><th>Postage</th><th>Estimated days</th><th>Rate ID</th></tr></thead><tbody>
        {(item.response.rates || []).map(rate => <tr key={rate.object_id} style={rate.object_id === item.selected_rate_id ? { background: '#f0e2e3' } : undefined}>
          <td><strong>{rate.object_id === item.selected_rate_id ? 'Selected' : '—'}</strong></td>
          <td>{rate.provider} / {rate.servicelevel?.name || rate.servicelevel?.token || 'Unavailable'}</td>
          <td>{rate.currency} {rate.amount}</td><td>{rate.estimated_days ?? 'Unavailable'}</td><td>{rate.object_id}</td>
        </tr>)}
      </tbody></table></div>
      <details><summary>Response JSON (contact fields omitted)</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(item.response, null, 2)}</pre></details>
    </article>)}
  </section>
}
