import test from 'node:test';import assert from 'node:assert/strict';
import {shippingPaymentMethods,defaultShippingPaymentMethod,shippingPaymentLabel} from './shippingPayment.mjs';
test('only valid saved Stripe cards are offered and default is explicit',()=>{
 const cards=[{payment_method_id:'expired',provider:'stripe',exp_month:11,exp_year:2026,is_default:true}, {payment_method_id:'first',provider:'stripe',brand:'Visa',last4:'4242',exp_month:12,exp_year:2026}, {payment_method_id:'chosen',provider:'stripe',brand:'Mastercard',last4:'4444',exp_month:1,exp_year:2027,is_default:true},{payment_method_id:'local',provider:'manual',exp_month:12,exp_year:2030}];
 const valid=shippingPaymentMethods(cards,new Date('2026-12-08T12:00:00Z'));assert.deepEqual(valid.map(c=>c.payment_method_id),['first','chosen']);assert.equal(defaultShippingPaymentMethod(valid),'chosen');assert.equal(shippingPaymentLabel(valid[1]),'Mastercard •••• 4444 (default)');assert.equal(defaultShippingPaymentMethod([]),'');
});
test('unavailable saved cards cannot be selected, even when default',()=>{
 const cards=[{payment_method_id:'bad',provider:'stripe',is_valid:false,is_default:true,exp_month:12,exp_year:2099},{payment_method_id:'good',provider:'stripe',is_valid:true,exp_month:12,exp_year:2099}];
 const methods=shippingPaymentMethods(cards);assert.deepEqual(methods.map(c=>c.payment_method_id),['good']);assert.equal(defaultShippingPaymentMethod(methods),'good');
});
