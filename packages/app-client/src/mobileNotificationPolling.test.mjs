import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../../../apps/mobile/App.js', import.meta.url), 'utf8')
function poller(fetch) {
  const start = source.indexOf('    async function pollServerNotifications()')
  const end = source.indexOf('\n    pollServerNotifications();', start)
  assert.ok(start > 0 && end > start)
  const alerts = []
  const poll = new Function('apiClient', 'authContext', 'seenServerNotificationIdsRef', 'sendCategoryAlert', `let cancelled=false, notificationsInitialized=false, polling=false; ${source.slice(start,end)}; return pollServerNotifications;`)(
    { listNotifications: fetch }, async () => ({}), { current: new Set() }, async (...args) => alerts.push(args))
  return { poll, alerts }
}
test('login history stays silent; new unread activity alerts once; read items stay silent', async () => {
  let items = [{ id: 'old', type: 'trade-request', title: 'Old trade' }]
  const { poll, alerts } = poller(async () => ({ items }))
  await poll(); assert.equal(alerts.length, 0)
  items = [...items, { id: 'new', type: 'trade-request', title: 'New trade' }, { id: 'read', read_at: 'now' }]
  await poll(); await poll()
  assert.deepEqual(alerts.map(a => a[1]), ['New trade'])
})
test('failed initial fetch does not make existing notifications alert on retry', async () => {
  let attempt=0
  const { poll, alerts } = poller(async () => { if (++attempt===1) throw Error('offline'); return {items:[{id:'old'}]} })
  await poll(); await poll(); assert.equal(alerts.length,0)
})
