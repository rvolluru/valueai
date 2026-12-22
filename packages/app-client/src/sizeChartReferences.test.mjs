import test from 'node:test';
import assert from 'node:assert/strict';
import {sizelyBrandGuide,SIZELY_BRAND_GUIDES,sizeChartSourceLabel} from './sizeChartReferences.mjs';
import {availableSizeCharts} from './listingSizes.mjs';
test('public guide coverage uses exact directory URLs and normalized brand aliases',()=>{
 assert.equal(SIZELY_BRAND_GUIDES.length,36);
 assert.equal(sizelyBrandGuide('J. Crew').url,'https://www.size.ly/size-chart/j-crew');
 assert.equal(sizelyBrandGuide('Levi’s').url,'https://www.size.ly/size-chart/levis');
 assert.equal(sizelyBrandGuide('Victoria’s Secret').url,'https://www.size.ly/size-chart/victoria-secret');
 assert.equal(sizelyBrandGuide('North Face').url,'https://www.size.ly/size-chart/north-face');
 assert.equal(sizelyBrandGuide('Aéropostale').url,'https://www.size.ly/size-chart/aeropostale');
 assert.equal(sizelyBrandGuide('Gucci Outlet'),null);
 assert.equal(sizelyBrandGuide(''),null);
});
test('reference coverage does not manufacture conversion tables or override official charts',()=>{
 assert.ok(sizelyBrandGuide('Gucci'));
 assert.ok(availableSizeCharts({brand:'Gucci',category:'clothes',subcategory:'dress'}).every(c=>c.source.startsWith('https://www.gucci.com/')));
 assert.deepEqual(availableSizeCharts({brand:'Zara',category:'clothes',subcategory:'dress'}),[]);
 for(const guide of SIZELY_BRAND_GUIDES){assert.equal(new URL(guide.url).origin,'https://www.size.ly');assert.equal(guide.rows,undefined);}
});
test('references are labelled accurately without calling third party guides official',()=>{
 assert.equal(sizeChartSourceLabel('https://www.size.ly/size-chart/gucci'),'Size.ly size guide');
 assert.equal(sizeChartSourceLabel('https://www.nordstrom.com/sizeguides/2_sizeguide.pdf'),'Size conversion reference');
 assert.equal(sizeChartSourceLabel('https://www.gucci.com/us/en/st/gucci-clothing-size-chart'),'Official size chart');
});
