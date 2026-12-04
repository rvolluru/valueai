import {LISTING_SUBCATEGORIES,subcategoryLabel} from '../../../../packages/app-client/src/listingSubcategories.mjs'
export default function ListingSubcategorySelector({category,value,onChange}) {
  return <label><span>Subcategory</span><select aria-label="Subcategory" value={value} onChange={event=>onChange(event.target.value)} disabled={!category}><option value="">Not identified</option>{(LISTING_SUBCATEGORIES[category]||[]).map(option=><option key={option} value={option}>{subcategoryLabel(option)}</option>)}</select></label>
}
