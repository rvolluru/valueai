import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingLabelNotice } from './shippingLabelNotice.mjs'
test('creation alert includes five business days and deadline when available', () => {
  assert.match(shippingLabelNotice([{ship_by:'2026-12-08'}]), /within 5 business days \(by 2026-12-08\)/)
  assert.match(shippingLabelNotice([]), /within 5 business days/)
})
