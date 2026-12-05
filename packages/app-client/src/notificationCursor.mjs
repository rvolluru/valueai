// Server history is authoritative. Reloads hydrate silently; only fresh unread
// events beyond the persisted watermark can create a foreground banner.
export function notificationCursor(serialized, now = () => Date.now()) {
  let saved = {}
  try { saved = JSON.parse(serialized || '{}') } catch {}
  let watermark = Number(saved.watermark) || 0
  let initialized = false
  const seen = new Set(Array.isArray(saved.seen) ? saved.seen : [])
  return {
    receive(items) {
      const before = watermark, alerts = []
      for (const item of [...items].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
        const id = String(item.notification_id || item.id || '')
        const stamp = Date.parse(item.created_at)
        const known = seen.has(id)
        if (id) seen.add(id)
        if (initialized && id && !known && !item.read_at && Number.isFinite(stamp)
            && stamp > before && stamp >= now() - 5 * 60_000 && stamp <= now() + 60_000) alerts.push(item)
        if (Number.isFinite(stamp) && stamp <= now() + 60_000) watermark = Math.max(watermark, stamp)
      }
      initialized = true
      while (seen.size > 24) seen.delete(seen.values().next().value)
      return alerts
    },
    serialize() { return JSON.stringify({ watermark, seen: [...seen] }) },
  }
}
