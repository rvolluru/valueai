import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { notificationCursor } from './notificationCursor.mjs'
const source = readFileSync(new URL('../../../apps/mobile/App.js', import.meta.url), 'utf8')
function poller(fetch, appState='active') {
  const start = source.indexOf('    async function pollServerNotifications()')
  const end = source.indexOf('    pollServerNotifications();', start)
  assert.ok(start > 0 && end > start)
  const alerts = []
  const poll = new Function('apiClient', 'authContext', 'notificationCursor', 'NotificationCursorStore', 'AppState', 'sendCategoryAlert', `let cancelled=false,cursor=null,polling=false; const cursorKey='account'; ${source.slice(start,end)}; return pollServerNotifications;`)(
    { listNotifications: fetch }, async () => ({}), notificationCursor,
    {getItemAsync:async()=>null,setItemAsync:async()=>{}}, {currentState:appState}, async (...args) => alerts.push(args))
  return { poll, alerts }
}
const at=offset=>new Date(Date.now()+offset).toISOString()
test('login history stays silent; new unread activity alerts once; read items stay silent', async () => {
  let items = [{ id: 'old', type: 'trade-request', title: 'Old trade', created_at:at(-1000) }]
  const { poll, alerts } = poller(async () => ({ items }))
  await poll(); assert.equal(alerts.length, 0)
  items = [...items, { id: 'new', type: 'trade-request', title: 'New trade',created_at:at(1) }, { id: 'read', read_at: 'now',created_at:at(2) }]
  await poll(); await poll()
  assert.deepEqual(alerts.map(a => a[1]), ['New trade'])
})
test('failed initial fetch does not make existing notifications alert on retry', async () => {
  let attempt=0
  const { poll, alerts } = poller(async () => { if (++attempt===1) throw Error('offline'); return {items:[{id:'old',created_at:at(-1000)}]} })
  await poll(); await poll(); assert.equal(alerts.length,0)
})
test('background server polling never schedules a second OS notification', async()=>{
  let items=[]
  const {poll,alerts}=poller(async()=>({items}),'background')
  await poll();items=[{id:'new',created_at:at(1)}];await poll()
  assert.equal(alerts.length,0)
})
