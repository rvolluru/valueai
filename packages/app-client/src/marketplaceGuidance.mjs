export const MATCHING_EXPLANATION = 'Marketplace shows items you can trade for using your published closet listings. Matches depend on your category and size preferences, the marketplace item’s value range, and existing trade requests. Matching can differ in each direction. Drafts and listings awaiting review do not count.';
export function marketplaceEmptyMessage(search, filter) {
  if (String(search || '').trim()) return { title: `No matches for “${String(search).trim()}”`, message: 'Try another title, brand, or category.', action: 'search', label: 'Clear search' };
  if (filter === 'liked') return { title: 'No liked marketplace listings', message: 'Use the heart on a marketplace listing to save it here.', action: 'liked', label: 'Show all listings' };
  return { title: 'No matched marketplace listings yet', message: 'Matches depend on your published closet items, preferences and value compatibility.', action: 'closet', label: 'View My Closet' };
}

export function compactMarketplaceGuidance(reasons = []) {
  const rows = reasons.map(reason => {
    const count = reason.code === 'review' ? Number(reason.message?.match(/\b(\d+) listings?\b/)?.[1] || 0) : 0;
    const titles = {
      review: count ? `Review and publish ${count} ${count === 1 ? 'listing' : 'listings'}` : 'Review your unpublished listings',
      publish: 'Publish your first listing', sizes: 'Check your saved sizes',
      categories: String(reason.message || '').split('. ')[0].replace(/\.$/, ''),
      value: 'No items currently match your closet’s value ranges', requests: 'Your eligible items have active trade requests',
      unavailable: 'Review your closet or check again later',
    };
    return {...reason, count, title: titles[reason.code] || reason.message,
      label: reason.code === 'sizes' ? 'Review sizes' : reason.code === 'categories' ? 'Edit categories' : reason.label};
  });
  const review = rows.find(row => row.code === 'review');
  const preferences = rows.filter(row => ['sizes','categories'].includes(row.code)).length;
  const parts = [];
  if (review) parts.push(review.count ? `${review.count} ${review.count === 1 ? 'listing' : 'listings'} ready to review` : 'Listings ready to review');
  if (preferences) parts.push(`${preferences} preference ${preferences === 1 ? 'suggestion' : 'suggestions'}`);
  if (!parts.length) parts.push(`${rows.length} ${rows.length === 1 ? 'suggestion' : 'suggestions'} for your closet`);
  return {rows, summary: parts.join(' · '), primary: rows.find(row => ['review','publish'].includes(row.code))};
}
