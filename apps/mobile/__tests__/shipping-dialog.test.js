import React from 'react';
import {render,fireEvent} from '@testing-library/react-native';
import ShippingPurchaseDialog from '../src/components/ShippingPurchaseDialog';
const address={name:'QA Member',line1:'1 Main St',city:'Austin',state:'TX',postal:'78701',country:'US'};
const purchase={quote:{carrier:'USPS',service_level:'Ground Advantage',currency:'USD',amount:'8.00',confirmation:{from:address,to:address}},paymentMethods:[{payment_method_id:'card',provider:'stripe',brand:'Visa',last4:'4242',exp_month:12,exp_year:2099,is_default:true}]};
const props=()=>({purchase,onDecision:jest.fn(),onDone:jest.fn(),onDownload:jest.fn()});
test('pressing purchase immediately renders progress and removes repeat purchase action',async()=>{
 const p=props();const screen=await render(<ShippingPurchaseDialog {...p}/>);
 await fireEvent.press(screen.getByRole('button',{name:'Purchase label'}));
 expect(p.onDecision).toHaveBeenCalledTimes(1);expect(p.onDecision).toHaveBeenCalledWith({paymentMethodId:'card'});
 expect(screen.getByText('Preparing your shipping label')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Purchase label'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Cancel'})).toBeNull();
});
test('success replaces progress and provides download and done actions',async()=>{
 const p=props();const screen=await render(<ShippingPurchaseDialog {...p} purchase={{...purchase,processing:true,success:{message:'Ship within 5 business days'}}}/>);
 expect(screen.getByText('Your shipping label is ready')).toBeTruthy();
 expect(screen.queryByText('Preparing your shipping label')).toBeNull();
 await fireEvent.press(screen.getByRole('button',{name:'Download label'}));expect(p.onDownload).toHaveBeenCalledTimes(1);
 await fireEvent.press(screen.getByRole('button',{name:'Done'}));expect(p.onDone).toHaveBeenCalledTimes(1);
});
test('expired or unavailable saved cards cannot be selected to purchase',async()=>{
 const p=props();const screen=await render(<ShippingPurchaseDialog {...p} purchase={{...purchase,paymentMethods:[{...purchase.paymentMethods[0],exp_year:2020}]}}/>);
 expect(screen.getByRole('button',{name:'Purchase label'})).toBeDisabled();
 expect(screen.getByText('Add a valid payment card before purchasing your label.')).toBeTruthy();
 await fireEvent.press(screen.getByRole('button',{name:'Add or manage payment methods'}));
 expect(p.onDecision).toHaveBeenCalledWith({action:'manage_payment'});
});
test('cancel never initiates a purchase',async()=>{
 const p=props();const screen=await render(<ShippingPurchaseDialog {...p}/>);
 await fireEvent.press(screen.getByRole('button',{name:'Cancel'}));expect(p.onDecision).toHaveBeenCalledWith(false);
 expect(p.onDecision).toHaveBeenCalledTimes(1);
});
