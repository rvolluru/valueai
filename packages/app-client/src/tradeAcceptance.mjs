export function tradeAcceptanceIssue(offer, selectedListing = null) {
  for (const [listing, role] of [[offer?.target_listing, 'requested'], [selectedListing || offer?.offered_listing, 'exchange']]) {
    const status = String(listing?.status || '').trim().toLowerCase()
    if (status && status !== 'active') {
      return `This proposal is no longer available: the ${role} item ${status === 'traded' ? 'has already been traded' : 'is no longer active'}. Choose another available listing.`
    }
  }
  return null
}
