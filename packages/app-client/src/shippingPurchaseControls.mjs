export function hasDownloadableShippingLabel(shipment) {
  return Boolean(String(shipment?.label_url || '').trim());
}

export function showShippingPurchaseControls(shipments) {
  return !Array.isArray(shipments) || !shipments.some(hasDownloadableShippingLabel);
}
