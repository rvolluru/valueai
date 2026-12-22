import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';
const source=readFileSync(new URL('../App.jsx',import.meta.url),'utf8');const start=source.indexOf('  async function activateSelectedSubscription()');const end=source.indexOf('\n  function addShippingAddress',start);const code=source.slice(start,end);const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
function context(response) {
 const calls=[],updates=[],errors=[];const mocks={setSubscriptionError:x=>errors.push(x),SUBSCRIPTION_PLANS:[{id:'pro',name:'Pro',monthlyPrice:25}],selectedSubscriptionPlanId:'pro',selectedBillingCycle:'annual',paymentMethods:[{payment_method_id:'default',is_default:true},{payment_method_id:'chosen',label:'Visa 4242'}],selectedSubscriptionPaymentMethodId:'chosen',setProfileSaveMsg:()=>{},requestSubscriptionConfirmation:async()=>true,clerkEnabled:false,getBearerToken:null,apiBaseUrl:'https://example.test',apiKey:'test',activateSubscriptionRemote:async input=>{calls.push(input);if(response instanceof Error)throw response;return response},titleCase:x=>x,normalizeSubscriptionPlanId:x=>x,normalizeBillingCycle:x=>x,setProfileQuiz:x=>updates.push(x),setSubscriptionSelectionDirty:x=>updates.push(x)};
 const run=()=>new AsyncFunction(...Object.keys(mocks),`${code};return activateSelectedSubscription();`)(...Object.values(mocks));return{mocks,run,calls,updates,errors};
}
test('declined activation preserves chosen plan, card and billing cycle without applying state',async()=>{
 const c=context(new Error('Card declined'));await assert.rejects(c.run(),/Card declined/);assert.equal(c.calls[0].plan,'pro');assert.equal(c.calls[0].billingCycle,'annual');assert.equal(c.calls[0].paymentMethodId,'chosen');assert.deepEqual(c.updates,[]);assert.deepEqual(c.errors,['']);
});
test('an inactive payment response does not falsely apply the subscription',async()=>{const c=context({status:'incomplete'});await assert.rejects(c.run(),/Payment was not processed/);assert.deepEqual(c.updates,[]);});
test('missing card displays payment guidance without making an activation request',async()=>{const c=context({});c.mocks.paymentMethods=[];await c.run();assert.equal(c.calls.length,0);assert.match(c.errors.at(-1),/Add a payment method/);assert.deepEqual(c.updates,[]);});
test('cancelled confirmation does not activate or modify selected settings',async()=>{const c=context({});c.mocks.requestSubscriptionConfirmation=async()=>false;await c.run();assert.deepEqual(c.calls,[]);assert.deepEqual(c.updates,[]);});

function leaveProfile({dirty=false,confirm=true}={}) {
 const start=source.indexOf('  function confirmLeaveProfile()');const end=source.indexOf('  useEffect',start);const code=source.slice(start,end);
 const restored=[],saved=[];const ref={current:'previous-card'};
 const mocks={setEmailPreference:()=>{},profileSaving:false,securityBusy:false,setProfileSaveMsg:()=>{},profileHasChanges:()=>dirty,profileSection:dirty?'subscription':'transactions',securityCurrentPassword:'',securityNewPassword:'',securityConfirmPassword:'',window:{confirm:()=>confirm},lastLoadedProfileQuizRef:{current:{subscription_plan:'free'}},applySavedProfileQuiz:value=>saved.push(value),profilePaymentBeforeEditRef:ref,setSelectedSubscriptionPaymentMethodId:value=>restored.push(value),setSecurityCurrentPassword:()=>{},setSecurityNewPassword:()=>{},setSecurityConfirmPassword:()=>{}};
 const result=new Function(...Object.keys(mocks),`${code};return confirmLeaveProfile();`)(...Object.values(mocks));return {result,restored,saved,ref};
}
test('returning from Payments retains pending subscription card choice',()=>{
 const c=leaveProfile();assert.equal(c.result,true);assert.deepEqual(c.restored,[]);assert.equal(c.ref.current,'previous-card');
});
test('explicitly discarding subscription changes restores the old card',()=>{
 const c=leaveProfile({dirty:true});assert.equal(c.result,true);assert.deepEqual(c.restored,['previous-card']);assert.equal(c.ref.current,null);
 const keep=leaveProfile({dirty:true,confirm:false});assert.equal(keep.result,false);assert.deepEqual(keep.restored,[]);
});
