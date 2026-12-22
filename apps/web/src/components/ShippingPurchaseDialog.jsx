import {shippingPaymentMethods,defaultShippingPaymentMethod,shippingPaymentLabel} from '../../../../packages/app-client/src/shippingPayment.mjs';
import { useEffect, useRef, useState } from 'react'
import jouftLogo from '../assets/jouft-logo.png'

export default function ShippingPurchaseDialog({ quote, replacement = false, paymentMethods = [], processing = false, success = null, onDone, onDownload, onDecision }) {
  const [submitted, setSubmitted] = useState(false)
  const pending = processing || submitted
  const dialogRef = useRef(null)
  const info = quote.confirmation
  const methods=shippingPaymentMethods(paymentMethods)
  const [paymentMethodId,setPaymentMethodId]=useState(()=>defaultShippingPaymentMethod(methods))
  const canPurchase=methods.some(method=>method.payment_method_id===paymentMethodId)
  const price = `${quote.currency || 'USD'} ${quote.amount}`

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const address = value => <address>{value.name && <strong>{value.name}</strong>}<span>{value.line1}</span>{value.line2 && <span>{value.line2}</span>}<span>{[value.city, value.state, value.postal].filter(Boolean).join(', ')}</span><span>{value.country}</span></address>

  return <dialog ref={dialogRef} className="shipping-purchase-dialog" aria-labelledby="shipping-purchase-title" aria-describedby="shipping-purchase-charge" onCancel={event => { event.preventDefault(); if (success) onDone(); else if (!pending) onDecision(false) }}>
    {success ? <div className="shipping-purchase-processing" role="status" aria-live="polite"><p className="eyebrow">JOUFT</p><h2>Your shipping label is ready</h2><p>{success.message}</p><div className="button-row"><button type="button" className="ghost" onClick={onDone}>Done</button><button type="button" className="primary" autoFocus onClick={onDownload}>Download label</button></div></div> : pending ? <div className="shipping-purchase-processing" role="status" aria-live="polite" aria-busy="true"><div className="shipping-purchase-spinner" aria-hidden="true" /><p className="eyebrow">JOUFT</p><h2>Preparing your shipping label</h2><p>We’re processing your payment and creating your label. This may take a moment.</p><p className="tiny-note">Please keep this window open. You don’t need to purchase again.</p></div> : <>
    <header className="shipping-purchase-header">
      <div className="shipping-purchase-wordmark auth-brand-wordmark"><img src={jouftLogo} alt="JOUFT" /><sup className="auth-brand-trademark" aria-label="trademark">™</sup></div>
      <p className="eyebrow">{replacement ? 'Replace shipping label' : 'Ready to ship'}</p>
      <h2 id="shipping-purchase-title">Review your shipping label</h2>
      <p>Review the addresses, shipping service, and payment method before purchasing.</p>
    </header>
    <div className="shipping-purchase-body">
      <section className="shipping-purchase-service" aria-label="Shipping service and price">
        <div><span className="eyebrow">Your shipping</span><strong>{quote.carrier} · {quote.service_level}</strong></div>
        <div className="shipping-purchase-price"><strong>{price}</strong></div>
      </section>
      <section className="shipping-purchase-payment"><h3>Payment method</h3>
        {methods.length?<label>Pay {price} with<select aria-label="Shipping payment method" value={paymentMethodId} onChange={event=>setPaymentMethodId(event.target.value)}>{methods.map(method=><option key={method.payment_method_id} value={method.payment_method_id}>{shippingPaymentLabel(method)}</option>)}</select></label>:<p>Add a valid payment card before purchasing your label.</p>}
        <button type="button" className="ghost small" onClick={()=>onDecision({action:'manage_payment'})}>Add or manage payment methods</button>
        <p className="tiny-note">Your selected card will be charged {price} for this label.</p>
      </section>
      <div className="shipping-purchase-addresses">
        <section><h3>From</h3>{address(info.from)}</section>
        <section><h3>To</h3>{address(info.to)}</section>
      </div>
      <p className="tiny-note">Shipping within the contiguous 48 US states and Washington, DC only.</p>
      <section className="shipping-purchase-delivery"><h3>Estimated delivery</h3><p>{quote.delivery_estimate || 'An arrival estimate is not available from the carrier.'}</p></section>
      {replacement && <p className="shipping-purchase-replacement">This purchases a new label. A refund will be requested for the old label, but approval is not guaranteed.</p>}
      <p id="shipping-purchase-charge">Confirm that both addresses and your selected payment method are correct. Purchasing creates a paid label immediately, even if you do not ship.</p>
    </div>
    <footer className="shipping-purchase-footer"><button type="button" className="ghost" autoFocus onClick={() => onDecision(false)}>Cancel</button><button type="button" className="primary" disabled={!canPurchase} onClick={() => { setSubmitted(true); onDecision({paymentMethodId}) }}>{replacement ? 'Purchase replacement' : 'Purchase label'}</button></footer>
    </>}
  </dialog>
}
