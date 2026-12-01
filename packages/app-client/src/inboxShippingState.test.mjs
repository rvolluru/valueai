import test from 'node:test'
import assert from 'node:assert/strict'
import { inboxShippingState } from './inboxShippingState.mjs'

test('accepted trade renders safely before shipment request finishes', () => {
  for (const value of [undefined, null, {}]) {
    assert.deepEqual(inboxShippingState(value), { loaded: false, items: [], hasLabel: false })
  }
})
test('loaded trades distinguish purchase from refresh without treating blank URLs as labels', () => {
  assert.deepEqual(inboxShippingState([]), { loaded: true, items: [], hasLabel: false })
  assert.equal(inboxShippingState([null, { label_url: ' ' }]).hasLabel, false)
  assert.equal(inboxShippingState([{ label_url: 'https://label.example' }]).hasLabel, true)
})
