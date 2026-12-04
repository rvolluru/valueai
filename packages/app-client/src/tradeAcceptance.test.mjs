import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tradeAcceptanceIssue } from './tradeAcceptance.mjs'

test('already traded or inactive items cannot be accepted; unknown states defer to server', () => {
  assert.match(tradeAcceptanceIssue({target_listing:{status:'Traded'}}), /requested item has already been traded/)
  assert.match(tradeAcceptanceIssue({target_listing:{status:'Active'}},{status:'Archived'}), /exchange item is no longer active/)
  assert.equal(tradeAcceptanceIssue({target_listing:{status:'Active'}},{status:'Active'}), null)
  assert.equal(tradeAcceptanceIssue({}), null)
})
const source = readFileSync(new URL('../../../apps/web/src/App.jsx', import.meta.url), 'utf8')
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
async function respond(mocks) {
  const start=source.indexOf('  async function respondToOffer(')
  const end=source.indexOf('\n  }',start)+4
  return new AsyncFunction(...Object.keys(mocks),`return (${source.slice(start,end)})('offer','accepted',{},'exchange')`)(...Object.values(mocks))
}
function context(status='Active') {
  const alerts=[], calls=[], notices=[]
  const offer={offer_id:'offer',status:'proposed',target_listing:{status},offered_listings:[{listing_id:'exchange',status:'Active'}]}
  return {alerts,calls,notices,mocks:{incomingOffers:[offer],completeProfileShippingAddresses:[{}],listingRecordId:l=>l.listing_id,tradeAcceptanceIssue,
    shippingQuoteByOffer:{offer:{status:'quoted'}},confirmTradeAcceptance:async()=>true,
    setAppAlert:alert=>alerts.push(alert),setSavedListingNotice:notice=>notices.push(notice),setOfferActionBusyById:()=>{},
    clerkEnabled:false,apiBaseUrl:'http://localhost',apiKey:'',
    actionOfferRemote:async()=>{calls.push('POST');throw new Error('One of these items is no longer available for trade')},
  }}
}
test('stale traded proposal explains why it cannot proceed without posting acceptance',async()=>{
  const c=context('Traded');await respond(c.mocks)
  assert.deepEqual(c.calls,[])
  assert.equal(c.alerts[0].title,'Trade unavailable')
})
test('server-side conflict after confirmation is displayed instead of silently disappearing',async()=>{
  const c=context();await respond(c.mocks)
  assert.deepEqual(c.calls,['POST'])
  assert.equal(c.alerts[0].title,'Trade could not be accepted')
  assert.match(c.alerts[0].message,/no longer available/)
})

test('available proposal completes acceptance and refreshes Inbox',async()=>{
  const c=context()
  const updated={offer_id:'offer',status:'accepted',from_subject:'sender',accepted_by_from:true,accepted_by_to:true}
  const noop=()=>{}
  Object.assign(c.mocks,{
    actionOfferRemote:async()=>{c.calls.push('POST');return updated},resolveOfferActorSubject:()=> 'sender',
    fetchMyListings:async()=>({items:[],hasMore:false}),fetchMarketplaceListings:async()=>({items:[],hasMore:false}),
    LISTINGS_PAGE_SIZE:20,fromRemoteListing:l=>l,setIncomingOffers:noop,setMyListings:noop,setMyListingsHasMore:noop,setMyListingsNextOffset:noop,
    setMarketListings:noop,setMarketListingsHasMore:noop,setMarketListingsNextOffset:noop,setOfferStatusFilter:noop,
    fetchIncomingOffersRemote:async()=>({items:[updated],actor:{subject:'sender'}}),setOffersActorSubject:noop,
  })
  await respond(c.mocks)
  assert.deepEqual(c.calls,['POST'])
  assert.ok(c.notices.includes('Trade accepted successfully. This trade is now in Accepted.'))
  assert.deepEqual(c.alerts,[])
})
