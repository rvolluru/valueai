export function shippingConfirmationText(quote) {
  const info = quote?.confirmation
  if (!quote?.rate_id || quote.status !== 'quoted' || !info) throw new Error('Get a fresh shipping quote before purchasing a label.')
  const address = value => [value.name, value.line1, value.line2, value.city, value.state, value.postal, value.country].filter(Boolean).join(', ')
  const parcel = info.parcel
  return `From: ${address(info.from)}\nTo: ${address(info.to)}\n\nPackage: ${parcel.length} × ${parcel.width} × ${parcel.height} ${parcel.distance_unit}, ${parcel.weight_oz} oz\nService: ${quote.carrier} ${quote.service_level}\nShipping price: ${quote.currency} ${quote.amount}\n${info.limitations || ""}\n${quote.delivery_estimate || "Delivery estimate unavailable from carrier."}\n\nConfirm the addresses and actual packed weight/dimensions are within these limits. Purchasing creates a paid label now, even if you do not ship. Contact support if the package details need changing.`
}
