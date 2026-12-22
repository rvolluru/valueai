// Public waitlist fields only. Fail visibly before rendering an incomplete form.
export function accessRequestOptions(data) {
  const fields = ['brands', 'clothing_sizes', 'shoe_sizes', 'listing_quantities', 'typical_values']
  if (!data || fields.some(key => !Array.isArray(data[key]) || !data[key].length || data[key].some(value => typeof value !== 'string')) || typeof data.consent_text !== 'string' || !data.consent_text.trim()) {
    throw new Error('Unable to load the complete form. Please try again.')
  }
  return Object.fromEntries([...fields, 'consent_text'].map(key => [key, data[key]]))
}
