const idOf=item=>String(item?.listing_id||item?.id||'');
export function tradeDetailItems(offer) {
  const choices=offer?.offered_listings?.length?offer.offered_listings:offer?.offered_listing?[offer.offered_listing]:[];
  const selectedId=String(offer?.selected_offered_listing_id||'');
  const selected=selectedId?choices.find(item=>idOf(item)===selectedId)||(idOf(offer?.offered_listing)===selectedId?offer.offered_listing:null):choices.length===1?choices[0]:null;
  return {choices,selected};
}
export async function loadTradeDetails({offerId,fetchOffer,fetchShipments}) {
  if(!offerId)throw new Error('No trade was specified. Return to Trades and select View trade details.');
  const payload=await fetchOffer(offerId);
  let offer=(payload?.items||[]).find(item=>item.offer_id===offerId);
  if(!offer)throw new Error('This trade is no longer available or you do not have access to it.');
  let shipments=[],shippingError='';
  if(['accepted','completed','finished','delivered'].includes(offer.status)||offer.accepted_by_from&&offer.accepted_by_to){
    try{
      const labels=await fetchShipments(offerId);shipments=labels?.shipments||[];
      if(Array.isArray(labels?.shipping_progress))offer={...offer,shipping_progress:labels.shipping_progress};
    }catch(error){shippingError=error.message||'Shipping details could not be refreshed.';}
  }
  return {offer,shipments,shippingError,actorSubject:payload?.actor?.subject||''};
}
