import test from 'node:test'
import assert from 'node:assert/strict'
import { accessRequestOptions } from './accessRequestOptions.mjs'
const options = { brands:['Gucci'], clothing_sizes:['S'], shoe_sizes:['7'], listing_quantities:['1-5'], typical_values:['Under $150','$150-300'], consent_text:'Receive access updates' }
test('the public form accepts its static self-reported range choices', () => {
  const result = accessRequestOptions(options)
  assert.deepEqual(result, options)
  assert.deepEqual(result.typical_values, options.typical_values)
})
test('unrelated private fields are not exposed by the public form contract', () => {
  assert.deepEqual(accessRequestOptions({ ...options, estimated_value:987, internal:'private' }), options)
})
test('incomplete responses fail with retry guidance instead of reaching render', () => {
  for (const field of ['brands','clothing_sizes','shoe_sizes','listing_quantities','typical_values','consent_text']) {
    assert.throws(() => accessRequestOptions({ ...options, [field]:undefined }), /try again/)
  }
  assert.throws(() => accessRequestOptions(null), /try again/)
  assert.throws(() => accessRequestOptions({ ...options, brands:[null] }), /try again/)
})
