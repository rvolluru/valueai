import test from 'node:test'
import assert from 'node:assert/strict'
import { showShippingPurchaseControls } from './shippingPurchaseControls.mjs'
test('existing downloadable label hides quote and purchase controls',()=>{
 assert.equal(showShippingPurchaseControls([{label_url:'https://label'}]),false)
 assert.equal(showShippingPurchaseControls([{label_url:''},{label_url:'https://label',label_refresh_available:true}]),false)
})
test('missing labels and legacy placeholders retain purchase controls',()=>{
 for(const value of [undefined,[],[{label_url:null}],[{label_url:'  '}]] )assert.equal(showShippingPurchaseControls(value),true)
})

test('placeholder labelled as created is not a downloadable carrier label', async()=>{
 const {hasDownloadableShippingLabel}=await import('./shippingPurchaseControls.mjs')
 const placeholder={status:'label_created',tracking_number:'TRD3829F5A8A83A',label_url:''}
 assert.equal(hasDownloadableShippingLabel(placeholder),false)
 assert.equal(showShippingPurchaseControls([placeholder]),true)
 assert.equal(hasDownloadableShippingLabel({...placeholder,label_url:'https://carrier/label.pdf'}),true)
 assert.equal(showShippingPurchaseControls([{...placeholder,label_url:'https://carrier/label.pdf'}]),false)
})

test('shipment display excludes unavailable labels even when tracking/status/carrier exist',async()=>{
 const {downloadableShippingLabels}=await import('./shippingPurchaseControls.mjs');
 const placeholder={shipment_id:'placeholder',tracking_number:'TRD3829F5A8A83A',status:'label_created',carrier:'USPS',service_level:'Priority Mail',label_url:''};
 const purchased={shipment_id:'real',tracking_number:'933462',label_url:'https://carrier/label.pdf'};
 assert.deepEqual(downloadableShippingLabels([placeholder]),[]);
 assert.equal(showShippingPurchaseControls([placeholder]),true);
 assert.deepEqual(downloadableShippingLabels([placeholder,null,purchased,{label_url:'  '}]),[purchased]);
 assert.deepEqual(downloadableShippingLabels(undefined),[]);
});
