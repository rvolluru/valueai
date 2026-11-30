import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingConfirmationText } from './shippingConfirmation.mjs'
test('purchase confirmation includes address, parcel, price and immediate cost disclosure',()=>{
 const text=shippingConfirmationText({status:'quoted',rate_id:'rate',carrier:'USPS',service_level:'Ground',currency:'USD',amount:'9',confirmation:{from:{name:'Sender',city:'Austin'},to:{name:'Receiver',city:'Boston'},parcel:{length:12,width:10,height:6,distance_unit:'in',weight_oz:16}}})
 for(const expected of ['Austin','Boston','12 × 10 × 6','16 oz','USD 9','paid label now'])assert.ok(text.includes(expected))
})
test('failed quotes cannot be presented as a purchase confirmation',()=>{
 assert.throws(()=>shippingConfirmationText({status:'shippo_unavailable'}))
})
