export function shippingLabelNotice(shipments) {
  const due = (Array.isArray(shipments) ? shipments : []).find(item => item?.ship_by)?.ship_by
  return `Shipping label created. Please hand your packed item to the carrier within 5 business days${due ? ` (by ${due})` : ''}. Business days are Monday–Friday; ship promptly around holidays.`
}
