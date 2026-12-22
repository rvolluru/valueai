import test from 'node:test'
import assert from 'node:assert/strict'
import {tradeOfferStatusMessage as message} from './tradeOffers.js'
test('status tells each participant whose action is needed',()=>{
 assert.equal(message({status:'proposed'},false,'Mona'),'Waiting for Mona to accept')
 assert.equal(message({status:'proposed'},true,'Rajesh'),'Your acceptance needed')
 assert.equal(message({status:'requested'},false,'Mona'),'Choose an exchange item')
 assert.equal(message({status:'pending'},true,'Rajesh'),'Waiting for Rajesh to choose an item')
 assert.equal(message({status:'accepted'},true),'Ready to ship')
 assert.equal(message({status:'proposed'},false,''),'Waiting for the other member to accept')
})

test('shipping status requires carrier movement and accounts for both participants',()=>{
 const offer={status:'accepted',from_subject:'me',to_subject:'them'}
 const status=(mine,theirs)=>message({...offer,shipping_progress:[{from_subject:'me',tracking_status:mine},{from_subject:'them',tracking_status:theirs}]},true,'Mona')
 assert.equal(status('pre_transit','unknown'),'Ready to ship')
 assert.equal(status('transit','label_created'),'Waiting for Mona to ship')
 assert.equal(status('transit','transit'),'In transit')
 assert.equal(status('delivered','transit'),'In transit')
 assert.equal(status('delivered','delivered'),'Delivered')
 assert.equal(status('exception','transit'),'Shipping issue — view trade')
 assert.equal(message(offer,true,'Mona',[{from_subject:'me',tracking_status:'transit'}]),'Your item in transit')
})

test('trade-card details action follows exchange selection and confirmation',async()=>{
 const {tradeOfferDetailsAction}=await import('./tradeOffers.js')
 for(const status of ['requested','pending',' Pending ',undefined]) {
  assert.equal(tradeOfferDetailsAction({status}),null)
 }
 for(const status of ['proposed','countered',' Proposed ']) {
  assert.equal(tradeOfferDetailsAction({status}),'Review proposal')
 }
 for(const status of ['accepted','completed','declined','cancelled','expired']) {
  assert.equal(tradeOfferDetailsAction({status}),'View trade details')
 }
})
