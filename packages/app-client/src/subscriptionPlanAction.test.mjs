import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionPlanAction} from './profileSettings.mjs';

test('a saved Free plan has no apply action, regardless of saved cards or legacy status',()=>{
 for(const status of ['','free','active']) {
  const action=subscriptionPlanAction({status,paymentChanged:true,selectedCycle:'annual'});
  assert.equal(action.current,true);assert.equal(action.changed,false);
 }
});
test('plan changes and a paid subscription card change require explicit confirmation',()=>{
 assert.equal(subscriptionPlanAction({selectedPlan:'starter'}).label,'Activate subscription');
 assert.equal(subscriptionPlanAction({savedPlan:'starter',selectedPlan:'free',status:'active'}).label,'Switch to Free');
 const change=subscriptionPlanAction({savedPlan:'pro',selectedPlan:'pro',status:'active',paymentChanged:true});
 assert.equal(change.current,false);assert.equal(change.changed,true);assert.equal(change.label,'Update subscription');
});
test('returning to the saved plan/cycle clears changes and failed paid subscriptions stay actionable',()=>{
 const current=subscriptionPlanAction({savedPlan:'starter',selectedPlan:'starter',status:'active'});
 assert.equal(current.current,true);assert.equal(current.changed,false);
 assert.equal(subscriptionPlanAction({savedPlan:'starter',selectedPlan:'starter',status:'past_due'}).current,false);
 assert.equal(subscriptionPlanAction({savedPlan:'starter',selectedPlan:'starter',status:'active',selectedCycle:'annual'}).changed,true);
});
