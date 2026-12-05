import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { notificationCursor } from './notificationCursor.mjs'
const now=Date.now(), at=n=>new Date(now+n).toISOString()
test('history/reloads/read items/old backlog stay silent; fresh server events alert once',()=>{
 const cursor=notificationCursor(null,()=>now)
 assert.deepEqual(cursor.receive([{id:'old',created_at:at(-60_000)}]),[])
 const fresh={id:'fresh',created_at:at(1)}
 assert.deepEqual(cursor.receive([fresh,{id:'backlog',created_at:at(-60_000)},{id:'read',created_at:at(2),read_at:at(3)}]),[fresh])
 assert.deepEqual(cursor.receive([fresh]),[])
 assert.deepEqual(notificationCursor(cursor.serialize(),()=>now).receive([fresh]),[])
})
test('large pages with equal timestamps do not replay after the bounded ID cache rolls over',()=>{
 const cursor=notificationCursor(null,()=>now)
 cursor.receive([])
 const events=Array.from({length:100},(_,i)=>({id:String(i),created_at:at(0)}))
 assert.equal(cursor.receive(events).length,100)
 assert.equal(cursor.receive(events).length,0)
})
test('trade and label snapshot polling cannot synthesize foreground activity',()=>{
 const web=readFileSync(new URL('../../../apps/web/src/App.jsx',import.meta.url),'utf8')
 const mobile=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8')
 const tradeWeb=web.slice(web.indexOf('async function pollPendingOffers()'),web.indexOf('    pollPendingOffers()'))
 const tradeMobile=mobile.slice(mobile.indexOf('async function pollOffersAndNotify()'),mobile.indexOf('    pollOffersAndNotify();'))
 assert.ok(tradeWeb.length&&tradeMobile.length)
 assert.doesNotMatch(tradeWeb,/addAppNotification\(/)
 assert.doesNotMatch(tradeMobile,/sendCategoryAlert\(/)
 assert.match(web,/notificationCursor\(stored\)/)
 assert.match(mobile,/NotificationCursorStore\.setItemAsync/)
})
