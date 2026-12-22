export const PROFILE_SECTION_INFO = {
 transactions: ['Payments','Manage saved cards and review your transactions and receipts.'],
 account: ['Account','Your public handle and contact details.'], general: ['Account','Your public handle and contact details.'],
 security: ['Security','Manage your sign-in identity and password.'], style: ['Style','Choose the categories and sizes you want to see in Marketplace.'],
 shipping: ['Shipping','Manage where you send and receive trades.'], subscription: ['Subscription','Manage your plan and billing cycle.'],
};
const account=['first_name','last_name','username','email','shipping_phone','birthday'];
const style=['gender','tops_size','dresses_size','bottoms_size','shoes_size','category_preferences','style_descriptors','jouft_goals'];
const shipping=['shipping_addresses','shipping_full_name','shipping_address_line1','shipping_address_line2','shipping_city','shipping_state','shipping_postal_code','shipping_country','shipping_email'];
const billing=['subscription_plan','subscription_billing_cycle','subscription_status','subscription_renewal_date','payment_methods'];
export function sectionFields(section) {return section==='account'||section==='general'?account:section==='style'?style:section==='shipping'?shipping:section==='subscription'?billing:[];}
export function sectionSavePayload(saved,draft,section) {
 const result={};for(const k of [...account,...style,...shipping,...billing])if(saved?.[k]!==undefined)result[k]=saved[k];
 for(const k of sectionFields(section))if(draft?.[k]!==undefined)result[k]=draft[k];
 return result;
}
export function sectionSnapshot(profile,addresses,section) {
 const data={...profile,shipping_addresses:addresses||profile?.shipping_addresses};
 const keys=section==='shipping'?['shipping_addresses']:sectionFields(section);
 return JSON.stringify(keys.map(key=>{
  let value=data[key]??'';
  if(['tops_size','dresses_size','bottoms_size','shoes_size'].includes(key))value=Array.isArray(value)?value:String(value).split(',').map(x=>x.trim()).filter(Boolean);
  if(Array.isArray(value))value=key==='shipping_addresses'?value.map(address=>Object.fromEntries(['label','full_name','address_line1','address_line2','city','state','postal_code','country','is_default'].map(key=>[key,key==='is_default'?!!address[key]:address[key]||'']))):[...value].sort();
  return [key,value];
 }));
}
export const PROFILE_APPAREL_SIZES=['XXS','XS','S','M','L','XL','XXL','XXXL','00','0','2','4','6','8','10','12','14','16','18','20','22','24'];
export const PROFILE_SHOE_SIZES=[...Array.from({length:19},(_,i)=>`US ${5+i*.5}`),...['EU','IT'].flatMap(system=>Array.from({length:31},(_,i)=>`${system} ${34+i*.5}`))];

// Identity edits must not implicitly edit shopping preferences.
export function withProfileGender(profile, gender) { return {...profile, gender}; }

// Saving a card is immediate and independent from applying a subscription change.
export function subscriptionPlanAction({savedPlan='free',selectedPlan='free',savedCycle='monthly',selectedCycle='monthly',status='',paymentChanged=false}) {
 const changed=selectedPlan!==savedPlan || (selectedPlan!=='free' && (selectedCycle!==savedCycle || paymentChanged));
 const current=!changed && (selectedPlan==='free' || ['active','trialing'].includes(String(status).toLowerCase()));
 return {changed,current,label:current?'Current plan':selectedPlan==='free'?'Switch to Free':savedPlan!=='free'?'Update subscription':'Activate subscription'};
}
