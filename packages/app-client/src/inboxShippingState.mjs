export function inboxShippingState(shipments) {
  const loaded = Array.isArray(shipments)
  const items = loaded ? shipments.filter(item => item && typeof item === 'object') : []
  return { loaded, items, hasLabel: items.some(item => Boolean(String(item.label_url || '').trim())) }
}
