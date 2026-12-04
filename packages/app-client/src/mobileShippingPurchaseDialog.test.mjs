import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8')
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor
test('branded confirmation cancels without buying and confirms exactly one purchase',async()=>{
 for(const confirmed of [false,true]) {
  const posts=[];const quote={rate_id:'rate'}
  const mocks={shippingPurchaseResolver:{current:null},setShippingBusyByOffer:()=>{},setError:()=>{},apiClient:{fetchShippingQuote:async()=>quote,post:async(...args)=>{posts.push(args);return {shipments:[]}}},authContext:async()=>({}),setShippingQuoteByOffer:()=>{},shippingConfirmationText:()=>'',setShippingPurchase:()=>queueMicrotask(()=>{const resolve=mocks.shippingPurchaseResolver.current;mocks.shippingPurchaseResolver.current=null;resolve(confirmed)}),setShippingLabelsByOffer:()=>{},setNotice:()=>{},shippingLabelNotice:()=>'',setAppAlert:()=>{},showActivityBanner:()=>{}}
  const start=source.indexOf('  async function createShippingLabelsForOffer('),end=source.indexOf('\n  async function registerForPushNotifications',start)
  await new AsyncFunction(...Object.keys(mocks),`${source.slice(start,end)};return createShippingLabelsForOffer('trade')`)(...Object.values(mocks))
  assert.equal(posts.length,confirmed?1:0)
  if(confirmed)assert.equal(posts[0][1].confirmed,true)
 }
})
