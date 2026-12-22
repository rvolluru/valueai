export function hasDownloadableShippingLabel(shipment) {
  return Boolean(String(shipment?.label_url || '').trim());
}

export function showShippingPurchaseControls(shipments) {
  return !Array.isArray(shipments) || !shipments.some(hasDownloadableShippingLabel);
}

// Placeholder shipment records must not be presented as purchased carrier labels.
export function downloadableShippingLabels(shipments) {
  return Array.isArray(shipments) ? shipments.filter(hasDownloadableShippingLabel) : [];
}
