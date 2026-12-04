import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8')
function openAction(status, fetch, freshStatus = status) {
  const start=source.indexOf('  async function openOfferDetails(')
  const end=source.indexOf('\n  function closeOfferDetails',start)
  const errors=[], states=[]
  const mocks={offerDetailRequestRef:{current:0},setOfferDetailRefreshState:value=>states.push(value),apiClient:{incomingOffers:async()=>({items:[{offer_id:'trade',status:freshStatus}]})},authContext:async()=>({}),setIncomingOffers:()=>{},setLoading:()=>{},setSelectedOfferId:()=>{},setActiveTab:()=>{},incomingOffers:[{offer_id:'trade',status}],loadShippingLabelsForOffer:fetch,setError:e=>errors.push(e),offerActorSubject:()=>'',marketplaceActorSubject:'',clerkUserProfile:null,loadProposalCandidates:()=>{},shippingQuoteByOffer:{trade:{}},loadShippingQuoteForOffer:async()=>{},requestAnimationFrame:fn=>fn(),mainScrollRef:{current:null}}
  return {open:new Function(...Object.keys(mocks),`${source.slice(start,end)};return openOfferDetails`)(...Object.values(mocks)),errors,states}
}
test('every accepted trade opening refreshes labels even on repeat visits',async()=>{
 const calls=[];const {open}=openAction('accepted',async id=>calls.push(id))
 await open('trade');await open('trade')
 assert.deepEqual(calls,['trade','trade'])
})
test('unaccepted trade does not fetch labels',async()=>{
 const {open}=openAction('proposed',()=>assert.fail('Unexpected label fetch'));await open('trade')
})
test('refresh failures are visible and label reload controls are removed',async()=>{
 const {open,errors,states}=openAction('accepted',async()=>{throw Error('Network unavailable')})
 await open('trade')
 assert.deepEqual(errors.filter(Boolean),['Network unavailable'])
 assert.deepEqual(states,['loading','error'])
 assert.doesNotMatch(source,/>Reload status<|>Refresh Labels</)
})

test('uses refreshed status rather than cached status to load shipping', async()=>{
 const calls=[];const {open}=openAction('proposed',async id=>calls.push(id),'accepted')
 await open('trade');assert.deepEqual(calls,['trade'])
})
