import test from 'node:test'
import assert from 'node:assert/strict'
import {availableSizeCharts,resolveTagSize,tagSizeOptions,listingDisplaySize,sizeEquivalentsText,BRAND_SIZE_CHARTS,defaultSizeChartId} from './listingSizes.mjs'
const gucci={brand:'Gucci',category:'clothes',subcategory:'dress',title:'Gucci dress'}
test('Gucci stores original Italian tag separately from normalized US size',()=>{
 const result=resolveTagSize({...gucci,tagSize:'44',system:'IT',chartId:'gucci-women-tops'})
 assert.equal(result.size,'8');assert.equal(result.details.tag_size,'44');assert.equal(result.details.system,'IT')
 assert.deepEqual(result.details.equivalents.US,['8']);assert.deepEqual(result.details.equivalents.EU,['40'])
 assert.equal(listingDisplaySize({size:result.size,size_details:result.details}),'IT 44')
 assert.match(sizeEquivalentsText(result.details),/US 8/)
})
test('coat never offers dresses or bottoms; correct outerwear guide is brand-specific',()=>{
 assert.deepEqual(availableSizeCharts({...gucci,subcategory:'coat'}),[])
 assert.deepEqual(availableSizeCharts({brand:'Veronica Beard',category:'clothes',subcategory:'coat'}).map(c=>c.id),['vb-women-outerwear'])
 assert.deepEqual(availableSizeCharts({brand:'Theory',category:'clothes',subcategory:'coat',title:'Women’s coat'}),[])
 assert.equal(availableSizeCharts({...gucci,title:'Men’s dress'}).length,0)
 assert.equal(availableSizeCharts({...gucci,subcategory:'shirt',title:'Men’s shirt'})[0].id,'gucci-men-tops')
 assert.equal(availableSizeCharts({...gucci,title:'Women’s dress'})[0].id,'gucci-women-tops')
})
test('all new brands have verified category scoped charts',()=>{
 for(const brand of ['Veronica Beard','Theory','Jimmy Choo','Cinq à Sept'])assert.ok(BRAND_SIZE_CHARTS.some(chart=>chart.brand===brand))
 const result=resolveTagSize({brand:'Veronica Beard',category:'clothes',subcategory:'dress',tagSize:'44',system:'IT',chartId:'vb-women-dresses'})
 assert.equal(result.size,'8');assert.deepEqual(result.details.equivalents.FR,['42'])
 assert.equal(availableSizeCharts({brand:'Cinq a Sept',category:'clothes',subcategory:'blazer'}).length,1)
})
test('footwear uses the actual brand conversion, including half sizes',()=>{
 const result=resolveTagSize({brand:'Jimmy Choo',category:'shoes',subcategory:'heels',tagSize:'37.5',system:'IT',chartId:'jimmy-choo-women-shoes'})
 assert.equal(result.size,'US 7.5');assert.equal(listingDisplaySize({size_details:result.details}),'IT 37.5')
 const theory=resolveTagSize({brand:'Theory',category:'shoes',subcategory:'flats',tagSize:'37',system:'EU',chartId:'theory-women-shoes'})
 assert.equal(theory.size,'US 6.5')
 const snow=availableSizeCharts({brand:'Jimmy Choo',category:'shoes',subcategory:'boots',title:'Snow boots'})
 assert.deepEqual(snow.map(c=>c.id),['jimmy-choo-snow-boots'])
})
test('ambiguous ranges and unsupported sizes never become a guessed US size',()=>{
 const range=resolveTagSize({brand:'Veronica Beard',category:'clothes',subcategory:'coat',tagSize:'XS',system:'ALPHA',chartId:'vb-women-outerwear'})
 assert.equal(range.size,'XS');assert.deepEqual(range.details.equivalents.US,['0-2'])
 const raw=resolveTagSize({...gucci,subcategory:'coat',tagSize:'40',system:'IT'})
 assert.equal(raw.size,'IT 40');assert.deepEqual(raw.details.equivalents,{})
 const cinq=resolveTagSize({brand:'Cinq à Sept',category:'clothes',subcategory:'blazer',tagSize:'M',system:'ALPHA',chartId:'cinq-women-clothing'})
 assert.equal(cinq.size,'M');assert.deepEqual(cinq.details.equivalents,{})
 assert.throws(()=>resolveTagSize({...gucci,tagSize:'44',system:'IT',chartId:'vb-women-dresses'}))
 assert.throws(()=>resolveTagSize({...gucci,subcategory:'coat',tagSize:'44',system:'IT',chartId:'gucci-women-tops'}))
 assert.throws(()=>resolveTagSize({...gucci,tagSize:'999',system:'IT',chartId:'gucci-women-tops'}))
})
test('unknown legacy sizes are preserved and chart options match the tag system',()=>{
 assert.equal(listingDisplaySize({size:'8'}),'8')
 const chart=availableSizeCharts({...gucci,title:'Women’s dress'})[0]
 assert.ok(tagSizeOptions({chart,system:'IT'}).includes('44'))
 assert.equal(tagSizeOptions({chart,system:'IT'}).includes('8'),false)
 assert.deepEqual(tagSizeOptions({system:'US',category:'shoes',fallbackOptions:['US 5','US 5.5']}),['5','5.5'])
})

test('a mixed-gender brand never assumes a coat is menswear from one available chart',async()=>{
 const {defaultSizeChartId}=await import('./listingSizes.mjs')
 assert.equal(defaultSizeChartId({brand:'Theory',category:'clothes',subcategory:'coat',title:'Wool coat'}),'')
 assert.equal(defaultSizeChartId({brand:'Theory',category:'clothes',subcategory:'coat',title:'Men’s wool coat'}),'theory-men-outerwear')
 assert.equal(defaultSizeChartId({brand:'Veronica Beard',category:'clothes',subcategory:'coat'}),'vb-women-outerwear')
})

test('EU and IT footwear options include half sizes with range-specific general fallback',()=>{
 const context={brand:'Other',category:'shoes',subcategory:'loafers',title:'Loafers'};
 assert.equal(defaultChart(context),'');
 for(const system of ['EU','IT']) {
  assert.ok(tagSizeOptions({system,category:'shoes'}).includes('38.5'));
  const result=resolveTagSize({...context,tagSize:'38.5',system,chartId:'general-women-shoes'});
  assert.equal(result.size,'US 8.5');assert.equal(result.details.conversion_kind,'general');
  assert.equal(listingDisplaySize({size_details:result.details}),`${system} 38.5`);
 }
 const men=resolveTagSize({...context,tagSize:'41.5',system:'IT',chartId:'general-men-shoes'});
 assert.equal(men.size,'US 8.5');
 assert.throws(()=>resolveTagSize({...context,title:'Women’s loafers',tagSize:'41.5',system:'IT',chartId:'general-men-shoes'}));
});
function defaultChart(context){return defaultSizeChartId(context)}

test('brand EU charts also accept Italian shoe tags without using general conversion',()=>{
 const context={brand:'Theory',category:'shoes',subcategory:'flats',title:'Women’s flats'};
 assert.deepEqual(availableSizeCharts(context).map(c=>c.id),['theory-women-shoes']);
 assert.equal(resolveTagSize({...context,tagSize:'37',system:'IT',chartId:'theory-women-shoes'}).size,'US 6.5');
});
