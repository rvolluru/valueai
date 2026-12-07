import test from 'node:test';import assert from 'node:assert/strict';
import {loadTradeDetails,tradeDetailItems}from'./tradeDetails.mjs';
test('selected exchange item is authoritative; multiple unselected choices stay pending',()=>{
 const choices=[{listing_id:'first'},{listing_id:'selected'}];assert.equal(tradeDetailItems({offered_listings:choices,offered_listing:choices[0],selected_offered_listing_id:'selected'}).selected.listing_id,'selected');
 assert.equal(tradeDetailItems({offered_listings:choices}).selected,null);assert.equal(tradeDetailItems({offered_listing:choices[0]}).selected.listing_id,'first');assert.equal(tradeDetailItems({offered_listings:choices,selected_offered_listing_id:'missing'}).selected,null);
});
test('completed trade refreshes by ID and prefers freshly refreshed shipping progress',async()=>{
 const calls=[];const oldProgress=[{status:'created'}],newProgress=[{status:'delivered'}];
 const result=await loadTradeDetails({offerId:'trade',fetchOffer:async id=>{calls.push(id);return{actor:{subject:'member'},items:[{offer_id:'trade',status:'completed',shipping_progress:oldProgress}]};},fetchShipments:async id=>{calls.push(id);return{shipments:[{shipment_id:'own'}],shipping_progress:newProgress};}});
 assert.deepEqual(calls,['trade','trade']);assert.equal(result.actorSubject,'member');assert.deepEqual(result.offer.shipping_progress,newProgress);assert.equal(result.shippingError,'');
});
test('failed or missing trades do not return cached data or fetch labels',async()=>{
 let labels=0;const fetchShipments=async()=>{labels++;return{}};
 await assert.rejects(loadTradeDetails({offerId:'trade',fetchOffer:async()=>{throw Error('Offline')},fetchShipments}),/Offline/);
 await assert.rejects(loadTradeDetails({offerId:'missing',fetchOffer:async()=>({items:[{offer_id:'different'}]}),fetchShipments}),/no longer available/);assert.equal(labels,0);
});
test('shipping failures keep current trade readable; pending trades do not fetch labels',async()=>{
 const fetchOffer=async()=>({items:[{offer_id:'trade',status:'accepted'}]});const result=await loadTradeDetails({offerId:'trade',fetchOffer,fetchShipments:async()=>{throw Error('Shipping offline')}});assert.equal(result.shippingError,'Shipping offline');assert.deepEqual(result.shipments,[]);
 const pending=await loadTradeDetails({offerId:'trade',fetchOffer:async()=>({items:[{offer_id:'trade',status:'pending'}]}),fetchShipments:()=>{throw Error('Must not call')}});assert.equal(pending.shippingError,'');
});
