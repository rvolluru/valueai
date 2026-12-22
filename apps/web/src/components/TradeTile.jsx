function displayImage(listing) {
  if (typeof listing?.image === 'string' && listing.image) return listing.image
  const images = Array.isArray(listing?.images) ? listing.images : []
  return images.map(image => typeof image === 'string' ? image : image?.d_img || image?.p_img).find(image => typeof image === 'string' && image) || null
}

export default function TradeTile({ offerId, status, statusLabel, eyebrow, title, subtitle,
  targetListing, exchangeListing, isSender, confirmed, onOpenListing, children }) {
  const paired = confirmed && Boolean(exchangeListing)
  const pictures = [{ listing: targetListing, label: isSender ? 'Requested item' : 'Your item' }]
  if (paired) pictures.push({ listing: exchangeListing, label: isSender ? 'Your item' : 'Exchange item' })
  return (
    <article id={`trade-${offerId}`} className="inbox-editorial-card trade-tile" style={{ scrollMarginTop: 100 }}>
      <div className="inbox-editorial-frame">
        <div className={`inbox-editorial-media trade-tile-images${paired ? ' trade-tile-images-paired' : ''}`}>
          {pictures.map(({ listing, label }, index) => {
            const image = displayImage(listing)
            return <button key={index} type="button" className="inbox-target-hero"
              aria-label={`View ${label.toLowerCase()}: ${listing?.title || 'item'}`}
              onClick={() => onOpenListing(listing || null)}>
              {image ? <img src={image} alt={listing?.title || label} loading="lazy" /> : <span className="inbox-target-fallback">No image</span>}
              <span className="inbox-target-chip">{label}</span>
            </button>
          })}
        </div>
        <div className="inbox-editorial-content">
          <div className="inbox-editorial-head">
            <p className="eyebrow">{eyebrow}</p>
            <span className={`inbox-status-pill inbox-status-${String(status || '').toLowerCase() || 'pending'}`}>{statusLabel}</span>
          </div>
          <h3 className="inbox-editorial-title">{title}</h3>
          {paired && <p className="trade-tile-exchange-title">In exchange for {exchangeListing.title || 'the selected item'}</p>}
          <p className="inbox-editorial-subtitle">{subtitle}</p>
          <div className="trade-tile-actions">{children}</div>
        </div>
      </div>
    </article>
  )
}
