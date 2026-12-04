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
