import { useEffect, useRef } from 'react'
import jouftLogo from '../assets/jouft-logo.png'

export default function ShippingPurchaseDialog({ quote, replacement = false, onDecision }) {
  const dialogRef = useRef(null)
  const info = quote.confirmation
  const parcel = info.parcel
  const price = `${quote.currency || 'USD'} ${quote.amount}`

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const address = value => <address>{value.name && <strong>{value.name}</strong>}<span>{value.line1}</span>{value.line2 && <span>{value.line2}</span>}<span>{[value.city, value.state, value.postal].filter(Boolean).join(', ')}</span><span>{value.country}</span></address>

  return <dialog ref={dialogRef} className="shipping-purchase-dialog" aria-labelledby="shipping-purchase-title" aria-describedby="shipping-purchase-charge" onCancel={event => { event.preventDefault(); onDecision(false) }}>
    <header className="shipping-purchase-header">
      <div className="shipping-purchase-wordmark auth-brand-wordmark"><img src={jouftLogo} alt="JOUFT" /><sup className="auth-brand-trademark" aria-label="trademark">™</sup></div>
      <p className="eyebrow">{replacement ? 'Replace shipping label' : 'Ready to ship'}</p>
      <h2 id="shipping-purchase-title">Review your shipping label</h2>
      <p>Check the addresses and package limits before purchasing.</p>
    </header>
    <div className="shipping-purchase-body">
      <section className="shipping-purchase-service" aria-label="Shipping service and price">
        <div><span className="eyebrow">Your shipping</span><strong>{quote.carrier} · {quote.service_level}</strong></div>
        <div className="shipping-purchase-price"><strong>{price}</strong></div>
      </section>
      <div className="shipping-purchase-addresses">
        <section><h3>From</h3>{address(info.from)}</section>
        <section><h3>To</h3>{address(info.to)}</section>
      </div>
      <section className="shipping-purchase-limits">
        <h3>Label package details</h3>
        <dl><div><dt>Estimated packed weight</dt><dd>{Number(parcel.weight_oz) / 16} lb</dd></div><div><dt>Outside dimensions</dt><dd>{parcel.length} × {parcel.width} × {parcel.height} {parcel.distance_unit}</dd></div></dl>
        <p>Include your box and packing materials. Rotate the box to compare dimensions.</p>
        <p>Contiguous 48 US states and Washington, DC only. Contact support before purchasing if your package exceeds these limits.</p>
      </section>
      <section className="shipping-purchase-delivery"><h3>Estimated delivery</h3><p>{quote.delivery_estimate || 'An arrival estimate is not available from the carrier.'}</p></section>
      {replacement && <p className="shipping-purchase-replacement">This purchases a new label. A refund will be requested for the old label, but approval is not guaranteed.</p>}
      <p id="shipping-purchase-charge">Confirm that both addresses are correct and your actual packed parcel does not exceed the weight and dimensions shown. Purchasing creates a paid label immediately, even if you do not ship.</p>
    </div>
    <footer className="shipping-purchase-footer"><button type="button" className="ghost" autoFocus onClick={() => onDecision(false)}>Cancel</button><button type="button" className="primary" onClick={() => onDecision(true)}>{replacement ? 'Purchase replacement' : 'Purchase label'}</button></footer>
  </dialog>
}
