import test from 'node:test'
import assert from 'node:assert/strict'
import {LISTING_SUBCATEGORIES,validListingSubcategory,subcategoryLabel} from './listingSubcategories.mjs'
test('category-specific choices share stable values and readable labels',()=>{
 assert.equal(validListingSubcategory('clothes','dress'),'dress')
 assert.equal(validListingSubcategory('shoes','dress'),'')
 assert.equal(validListingSubcategory('clothes',''), '')
 assert.equal(subcategoryLabel('ankle_boots'),'Ankle Boots')
 for(const options of Object.values(LISTING_SUBCATEGORIES))assert.equal(new Set(options).size,options.length)
})
