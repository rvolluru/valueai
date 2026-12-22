import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8')
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor
test('branded confirmation cancels without buying and confirms exactly one purchase',async()=>{
 for(const confirmed of [false,{paymentMethodId:'selected-card'},{action:'manage_payment'}]) {
  const posts=[];const quote={rate_id:'rate'}
  const mocks={setPaymentsView:()=>{},setProfileSection:()=>{},setActiveTab:()=>{},shippingPurchaseResolver:{current:null},setShippingBusyByOffer:()=>{},setError:()=>{},apiClient:{fetchShippingQuote:async()=>quote,paymentMethods:async()=>({items:[{payment_method_id:'selected-card'}]}),post:async(...args)=>{posts.push(args);return {shipments:[]}}},authContext:async()=>({}),setShippingQuoteByOffer:()=>{},shippingConfirmationText:()=>'',setShippingPurchase:purchase=>purchase&&typeof purchase!=='function'&&queueMicrotask(()=>{const resolve=mocks.shippingPurchaseResolver.current;mocks.shippingPurchaseResolver.current=null;resolve(confirmed)}),setShippingLabelsByOffer:()=>{},setNotice:()=>{},shippingLabelNotice:()=>'',setAppAlert:()=>{},showActivityBanner:()=>{}}
  const start=source.indexOf('  async function createShippingLabelsForOffer('),end=source.indexOf('\n  async function registerForPushNotifications',start)
  await new AsyncFunction(...Object.keys(mocks),`${source.slice(start,end)};return createShippingLabelsForOffer('trade')`)(...Object.values(mocks))
  assert.equal(posts.length,confirmed?.paymentMethodId?1:0)
  if(confirmed?.paymentMethodId){assert.equal(posts[0][1].confirmed,true);assert.equal(posts[0][1].payment_method_id,'selected-card')}
 }
})

test('stale quote is refreshed and requires a second approval; other failures are not retried',async()=>{
 for(const scenario of ['refresh','cancel','repeat','payment']) {
  let quotes=0,approvals=0,posts=0;
  const mocks={setPaymentsView:()=>{},setProfileSection:()=>{},setActiveTab:()=>{},shippingPurchaseResolver:{current:null},setShippingBusyByOffer:()=>{},setError:()=>{},apiClient:{fetchShippingQuote:async()=>({rate_id:`rate-${++quotes}`}),paymentMethods:async()=>({items:[]}),post:async(_path,body)=>{posts++;assert.equal(body.rate_id,`rate-${posts}`);if(posts===1||scenario==='repeat')throw new Error(scenario==='payment'?'Payment declined':'Shipping quote expired or addresses/package changed. Review a fresh quote before purchasing.');return {shipments:[]}}},authContext:async()=>({}),setShippingQuoteByOffer:()=>{},shippingConfirmationText:()=>'',setShippingPurchase:purchase=>purchase&&typeof purchase!=='function'&&queueMicrotask(()=>{approvals++;const resolve=mocks.shippingPurchaseResolver.current;mocks.shippingPurchaseResolver.current=null;resolve(scenario==='cancel'&&approvals===2?false:{paymentMethodId:'card'})}),setShippingLabelsByOffer:()=>{},shippingLabelNotice:()=>'',showActivityBanner:()=>{}};
  const start=source.indexOf('  async function createShippingLabelsForOffer('),end=source.indexOf('\n  async function registerForPushNotifications',start);
  await new AsyncFunction(...Object.keys(mocks),`${source.slice(start,end)};return createShippingLabelsForOffer('trade')`)(...Object.values(mocks));
  assert.equal(quotes,scenario==='payment'?1:2);
  assert.equal(approvals,quotes);
  assert.equal(posts,['cancel','payment'].includes(scenario)?1:2);
 }
});

test('successful purchase keeps success confirmation open after request completes',async()=>{
 let purchase=null,finish;const events=[];
 const mocks={setPaymentsView:()=>{},setProfileSection:()=>{},setActiveTab:()=>{},shippingPurchaseResolver:{current:null},setShippingBusyByOffer:()=>{},setError:()=>{},apiClient:{fetchShippingQuote:async()=>({rate_id:'rate'}),paymentMethods:async()=>({items:[]}),post:()=>new Promise(resolve=>{finish=resolve})},authContext:async()=>({}),setShippingQuoteByOffer:()=>{},shippingConfirmationText:()=>'',setShippingPurchase:value=>{purchase=typeof value==='function'?value(purchase):value;if(purchase?.success)events.push('success');else if(purchase)queueMicrotask(()=>{const resolve=mocks.shippingPurchaseResolver.current;mocks.shippingPurchaseResolver.current=null;events.push('processing');resolve({paymentMethodId:'card'})});},setShippingLabelsByOffer:()=>{},shippingLabelNotice:()=> 'Ship within 5 business days.'};
 const start=source.indexOf('  async function createShippingLabelsForOffer('),end=source.indexOf('\n  async function registerForPushNotifications',start);
 const task=new AsyncFunction(...Object.keys(mocks),`${source.slice(start,end)};return createShippingLabelsForOffer('trade')`)(...Object.values(mocks));
 while(!finish)await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['processing']);
 finish({shipments:[{label_url:'https://label',shipment_id:'shipment'}]});await task;
 assert.equal(purchase.success.shipment.shipment_id,'shipment');
 assert.equal(purchase.success.message,'Ship within 5 business days.');
 assert.equal(events[1],'success');
});
