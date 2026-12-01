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
  const shipments = [{ label_url: 'https://example.com/label' }]
  return { alerts, notices, purchases, mocks: {
    clerkEnabled: false, apiBaseUrl: 'http://localhost', apiKey: '',
    fetchShippingLabelsRemote: async () => ({ shipments }),
    createShippingLabelsRemote: async payload => { purchases.push(payload); return { shipments } },
    loadShippingQuoteForOffer: async () => ({ rate_id: 'rate' }),
    shippingConfirmationText: () => 'Confirm purchase', shippingLabelNotice,
    setAppAlert: value => alerts.push(value),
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
test('confirmed creation alerts once; cancelling does not alert or purchase', async () => {
  const ctx = context()
  await action('createShippingLabelsForOffer', ctx.mocks)
  assert.equal(ctx.purchases.length, 1)
  assert.equal(ctx.alerts.length, 1)
  assert.equal(ctx.alerts[0].title, 'Your shipping label is ready')
  assert.equal(ctx.alerts[0].primaryLabel, 'Got it')
  assert.match(ctx.alerts[0].message, /within 5 business days/)
  const cancelled = context()
  cancelled.mocks.window.confirm = () => false
  await action('createShippingLabelsForOffer', cancelled.mocks)
  assert.deepEqual(cancelled.alerts, [])
  assert.deepEqual(cancelled.purchases, [])
})
