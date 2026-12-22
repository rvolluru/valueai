// A details action becomes useful after an exchange item has been chosen.
export function tradeOfferDetailsAction(offer) {
  const status = String(offer?.status || 'pending').trim().toLowerCase();
  if (['requested', 'pending'].includes(status)) return null;
  if (['proposed', 'countered'].includes(status)) return 'Review proposal';
  return 'View trade details';
}

export function tradeOfferGroup(offer) {
  const status = String(offer?.status || '').trim().toLowerCase();
  return ['declined', 'completed', 'finished'].includes(status) ? 'done' : 'active';
}

export function tradeOfferStatusMessage(offer, isSender, otherName = 'the other member', shipments = []) {
  const status = String(offer?.status || 'pending').trim().toLowerCase();
  const name = String(otherName || '').trim() || 'the other member';
  if (['requested', 'pending'].includes(status)) {
    return isSender ? `Waiting for ${name} to choose an item` : 'Choose an exchange item';
  }
  if (status === 'proposed') return isSender ? 'Your acceptance needed' : `Waiting for ${name} to accept`;
  if (status === 'accepted') {
    const actor = isSender ? offer.from_subject : offer.to_subject;
    const other = isSender ? offer.to_subject : offer.from_subject;
    const progress = Array.isArray(offer.shipping_progress) ? offer.shipping_progress : shipments;
    if (!Array.isArray(progress)) return 'Ready to ship';
    const state = subject => {
      const legs = progress.filter(leg => subject && leg?.from_subject === subject);
      const values = legs.map(leg => String(leg.tracking_status || leg.status || '').trim().toLowerCase());
      if (values.some(value => ['exception', 'failure', 'returned', 'return_to_sender'].includes(value))) return 'issue';
      if (values.includes('delivered')) return 'delivered';
      if (values.some(value => ['transit', 'in_transit', 'shipped', 'out_for_delivery'].includes(value))) return 'shipped';
      return 'waiting';
    };
    const mine = state(actor), theirs = state(other);
    if (mine === 'issue' || theirs === 'issue') return 'Shipping issue — view trade';
    if (mine === 'delivered' && theirs === 'delivered') return 'Delivered';
    if (mine === 'waiting') return 'Ready to ship';
    if (!Array.isArray(offer.shipping_progress) && theirs === 'waiting') return mine === 'delivered' ? 'Your item delivered' : 'Your item in transit';
    if (theirs === 'waiting') return `Waiting for ${name} to ship`;
    return 'In transit';
  }
  return status.charAt(0).toUpperCase() + status.slice(1);
}
