import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from './index.js'

test('email trade lookup requests the exact offer with authentication', async () => {
  const calls=[]
  const client=createApiClient({apiBaseUrl:'https://jouft.com',fetchImpl:async (url,options) => {
    calls.push({url,options})
    return {ok:true,status:200,json:async()=>({items:[{offer_id:'old trade/1'}]})}
  }})
  const result=await client.incomingOffers('all',50,{bearerToken:'test-token'},'old trade/1')
  assert.equal(new URL(calls[0].url).searchParams.get('offer_id'),'old trade/1')
  assert.equal(new URL(calls[0].url).searchParams.get('status'),'all')
  assert.equal(calls[0].options.headers.Authorization,'Bearer test-token')
  assert.equal(result.items[0].offer_id,'old trade/1')
})
