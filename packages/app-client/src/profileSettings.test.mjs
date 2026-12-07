import test from 'node:test';import assert from 'node:assert/strict';
import{sectionSavePayload,sectionSnapshot,PROFILE_APPAREL_SIZES,PROFILE_SHOE_SIZES}from'./profileSettings.mjs';
test('saving one section preserves fresh server values in other sections',()=>{
 const saved={first_name:'Member',gender:'male',dresses_size:'8',category_preferences:['Dresses'],shipping_phone:'123',subscription_plan:'pro',shipping_addresses:[{city:'Boston'}]};
 const draft={first_name:'New',gender:'female',subscription_plan:'free',shipping_addresses:[]};
 const result=sectionSavePayload(saved,draft,'account');assert.equal(result.first_name,'New');assert.equal(result.gender,'male');assert.equal(result.subscription_plan,'pro');assert.deepEqual(result.shipping_addresses,saved.shipping_addresses);
 const style=sectionSavePayload(saved,{gender:'male',dresses_size:'8',category_preferences:['Dresses']},'style');assert.equal(style.dresses_size,'8');assert.deepEqual(style.category_preferences,['Dresses']);
 assert.deepEqual(sectionSavePayload(saved,draft,'security'),saved);
});
test('dirty detection normalizes array/string sizes and address IDs without hiding real changes',()=>{
 assert.equal(sectionSnapshot({tops_size:'M, S'},null,'style'),sectionSnapshot({tops_size:['S','M']},null,'style'));
 const a=[{id:'1',city:'Boston',is_default:true}],b=[{id:'2',city:'Boston',address_line2:null,is_default:true}];
 assert.equal(sectionSnapshot({},a,'shipping'),sectionSnapshot({},b,'shipping'));
 assert.notEqual(sectionSnapshot({},a,'shipping'),sectionSnapshot({},[{...a[0],city:'Edison'}],'shipping'));
 assert.notEqual(sectionSnapshot({first_name:'A'},null,'account'),sectionSnapshot({first_name:'B'},null,'account'));
});
test('shopping options include all categories sizes regardless of profile gender',()=>{assert.ok(PROFILE_APPAREL_SIZES.includes('XXS'));assert.ok(PROFILE_APPAREL_SIZES.includes('XXXL'));assert.ok(PROFILE_SHOE_SIZES.includes('US 11.5'));assert.ok(PROFILE_SHOE_SIZES.includes('US 14'));});
import{readFileSync}from'node:fs';
test('Security never routes the generic Save action into profile updates',()=>{
 const source=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8');const start=source.indexOf('  function saveActiveProfileSection()');const end=source.indexOf('\n  function confirmSubscriptionActivation',start);const code=source.slice(start,end);
 for(const section of ['security','account','style','shipping','subscription']){
  const calls=[];new Function('profileSection','saveStylePreferences','saveProfileShippingAddresses','saveSubscriptionSettings','subscriptionPlan','subscriptionCycle',`${code};saveActiveProfileSection();`)(section,()=>calls.push('profile'),()=>calls.push('shipping'),()=>calls.push('billing'),'free','monthly');
  assert.deepEqual(calls,section==='security'?[]:[section==='shipping'?'shipping':section==='subscription'?'billing':'profile']);
 }
});
test('invitation components are not part of section-save or dirty-field mappings',()=>{
 const draft={invitation_code:'CHANGED',trial:{plan:'free'},first_name:'A'};
 const result=sectionSavePayload({first_name:'B'},draft,'account');assert.equal(result.invitation_code,undefined);assert.equal(result.trial,undefined);
});
import {withProfileGender} from './profileSettings.mjs';
test('gender changes preserve every shopping preference and do not mutate the original profile',()=>{
 const original={gender:'female',dresses_size:['8','12'],tops_size:['M'],bottoms_size:['8'],shoes_size:['US 8'],category_preferences:['Dresses','Handbags'],style_descriptors:['Classic'],jouft_goals:['Refresh My Closet']};
 for(const gender of ['male','female','other','']){
  const changed=withProfileGender(original,gender);assert.deepEqual(changed,{...original,gender});assert.equal(changed.dresses_size,original.dresses_size);assert.equal(changed.category_preferences,original.category_preferences);assert.equal(original.gender,'female');
 }
});
