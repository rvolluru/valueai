import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shippingLabelNotice } from './shippingLabelNotice.mjs'

const source = readFileSync(new URL('../../../apps/web/src/App.jsx', import.meta.url), 'utf8')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
function action(name, mocks) {
  const start = source.indexOf(`  async function ${name}(`)
  const end = source.indexOf('\n  }', start) + 4
  assert.ok(start >= 0 && end > start)
  return new AsyncFunction(...Object.keys(mocks), `return (${source.slice(start, end)})('offer')`)(...Object.values(mocks))
}
function context() {
  const alerts = [], notices = [], purchases = []
  const dialog = {current:{quote:{rate_id:'rate'}}}
  const shipments = [{ label_url: 'https://example.com/label' }]
  return { alerts, notices, purchases, dialog, mocks: {
    shippingPurchasePendingRef: { current: false },
    clerkEnabled: false, apiBaseUrl: 'http://localhost', apiKey: '',
    fetchShippingLabelsRemote: async () => ({ shipments }),
    createShippingLabelsRemote: async payload => { purchases.push(payload); return { shipments } },
    loadShippingQuoteForOffer: async () => ({ rate_id: 'rate' }),
    shippingConfirmationText: () => 'Confirm purchase', shippingLabelNotice,
    fetchPaymentMethodsRemote: async()=>[{payment_method_id:'selected-card'}],
    confirmShippingPurchase: async () => ({paymentMethodId:'selected-card'}),
    setShippingPurchaseDialog: value => {dialog.current=typeof value==='function'?value(dialog.current):value},
    setShippingPurchaseBusyOffer: () => {},
    setAppAlert: value => alerts.push(value),
    showActivityBanner: value => alerts.push(value),
    setShippingLabelsByOffer: () => {}, setSavedListingNotice: value => notices.push(value),
    window: { confirm: () => true, alert: value => alerts.push(value) },
  } }
}
test('loading historical labels updates state without creation alerts or purchases', async () => {
  const ctx = context()
  await action('loadShippingLabelsForOffer', ctx.mocks)
  assert.deepEqual(ctx.alerts, [])
  assert.deepEqual(ctx.notices, [])
  assert.deepEqual(ctx.purchases, [])
})
test('confirmed creation retains success dialog; cancelling does not notify or purchase', async () => {
  const ctx = context()
  await action('createShippingLabelsForOffer', ctx.mocks)
  assert.equal(ctx.purchases.length, 1)
  assert.equal(ctx.purchases[0].paymentMethodId,'selected-card')
  assert.deepEqual(ctx.alerts, [])
  assert.ok(ctx.dialog.current.success.shipment.label_url)
  assert.match(ctx.dialog.current.success.message, /within 5 business days/)
  const cancelled = context()
  cancelled.mocks.confirmShippingPurchase = async () => false
  await action('createShippingLabelsForOffer', cancelled.mocks)
  assert.deepEqual(cancelled.alerts, [])
  assert.deepEqual(cancelled.purchases, [])
})

test('a second click cannot replace an unresolved purchase dialog', async () => {
  const ctx = context()
  let decide
  ctx.mocks.confirmShippingPurchase = () => new Promise(resolve => { decide = resolve })
  const first = action('createShippingLabelsForOffer', ctx.mocks)
  await new Promise(resolve => setImmediate(resolve))
  await action('createShippingLabelsForOffer', ctx.mocks)
  assert.deepEqual(ctx.purchases, [])
  decide(false)
  await first
  assert.equal(ctx.mocks.shippingPurchasePendingRef.current, false)
})

test('failed quote shows a visible dialog and releases the busy state without buying', async () => {
  const ctx = context(), busy = []
  ctx.mocks.setShippingPurchaseBusyOffer = value => busy.push(value)
  ctx.mocks.loadShippingQuoteForOffer = async () => { throw new Error('The recipient needs a complete receive address.') }
  ctx.mocks.confirmShippingPurchase = async () => { throw new Error('Should not reach confirmation') }
  await action('createShippingLabelsForOffer', ctx.mocks)
  assert.deepEqual(ctx.purchases, [])
  assert.equal(ctx.alerts[0].title, 'Shipping label unavailable')
  assert.match(ctx.alerts[0].message, /complete receive address/)
  assert.deepEqual(busy, ['offer', null])
  assert.equal(ctx.mocks.shippingPurchasePendingRef.current, false)
})

test('manage payment methods leaves purchase review without charging or buying',async()=>{
 const ctx=context(),sections=[],tabs=[],paymentViews=[];
 ctx.mocks.confirmShippingPurchase=async()=>({action:'manage_payment'});
 ctx.mocks.setProfileSection=value=>sections.push(value);ctx.mocks.navigateToTab=value=>tabs.push(value);ctx.mocks.setPaymentsView=value=>paymentViews.push(value);
 await action('createShippingLabelsForOffer',ctx.mocks);
 assert.deepEqual(ctx.purchases,[]);assert.deepEqual(sections,['transactions']);assert.deepEqual(tabs,['profile']);assert.deepEqual(paymentViews,['methods']);
});
