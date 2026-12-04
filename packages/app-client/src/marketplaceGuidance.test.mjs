import test from 'node:test';
import assert from 'node:assert/strict';
import { marketplaceEmptyMessage, MATCHING_EXPLANATION } from './marketplaceGuidance.mjs';
test('search takes precedence over liked and clears only the search',()=>{
 assert.equal(marketplaceEmptyMessage(' Gucci ','liked').action,'search');
 assert.equal(marketplaceEmptyMessage(' Gucci ','all').title,'No matches for “Gucci”');
});
test('liked and unavailable diagnostics have neutral actionable fallbacks',()=>{
 assert.equal(marketplaceEmptyMessage('','liked').action,'liked');
 assert.equal(marketplaceEmptyMessage('','all').action,'closet');
 assert.match(MATCHING_EXPLANATION,/each direction/);
});
import {compactMarketplaceGuidance} from './marketplaceGuidance.mjs';
test('compact summary counts review listings and preference suggestions without changing actions',()=>{
 const result=compactMarketplaceGuidance([{code:'review',message:'You have 47 listings ready to review. Publish them to find more matches.',action:'review',label:'Review listings'},{code:'sizes',message:'Update sizes',action:'preferences',label:'Update sizes'},{code:'categories',message:'Your preferences exclude Handbags. Include these categories to find more matches.',action:'preferences',label:'Edit preferences'}]);
 assert.equal(result.summary,'47 listings ready to review · 2 preference suggestions');assert.equal(result.primary.action,'review');assert.equal(result.rows[1].title,'Check your saved sizes');assert.equal(result.rows[1].label,'Review sizes');assert.equal(result.rows[2].title,'Your preferences exclude Handbags');
});
test('older API review copy and zero reasons remain supported',()=>{
 assert.equal(compactMarketplaceGuidance([{code:'review',message:'Review your listings'}]).rows[0].title,'Review your unpublished listings');assert.equal(compactMarketplaceGuidance([]).rows.length,0);
});
