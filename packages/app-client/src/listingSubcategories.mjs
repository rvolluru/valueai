import taxonomy from './listingSubcategories.json' with {type:'json'};
export const LISTING_SUBCATEGORIES = taxonomy;
export const subcategoryLabel = value => String(value || '').split('_').map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(' ');
export function validListingSubcategory(category, value) {
  return (taxonomy[category] || []).includes(value) ? value : '';
}
