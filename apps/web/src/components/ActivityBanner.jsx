export default function ActivityBanner({ banner, count, onView, onDismiss }) {
  if (!banner) return null;
  return <aside className="activity-banner" role="status" aria-live="polite">
    <div><strong>{banner.title}</strong><p>{banner.message}</p></div>
    <div className="activity-banner-actions">
      {banner.action && <button type="button" className="ghost small" onClick={onView}>{banner.label || 'View activity'}</button>}
      <button type="button" className="ghost small" onClick={onDismiss} aria-label={`Dismiss ${banner.title}`}>Dismiss{count > 1 ? ` (${count - 1} more)` : ''}</button>
    </div>
  </aside>;
}
