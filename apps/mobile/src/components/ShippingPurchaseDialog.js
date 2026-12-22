import {shippingPaymentMethods,defaultShippingPaymentMethod,shippingPaymentLabel} from '../../../../packages/app-client/src/shippingPayment.mjs';
import React,{useState} from 'react';
import { Modal, View, Text, Image, ActivityIndicator, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ShippingPurchaseDialog({ purchase, onDecision, onDone, onDownload }) {
  const [submitted,setSubmitted]=useState(false);
  const pending=submitted||purchase?.processing;
  const [paymentMethodId,setPaymentMethodId]=useState(()=>defaultShippingPaymentMethod(shippingPaymentMethods(purchase?.paymentMethods)));
  if (!purchase) return null;
  const { quote, replacement, success } = purchase;
  const info = quote.confirmation;
  const methods=shippingPaymentMethods(purchase.paymentMethods);
  const canPurchase=methods.some(method=>method.payment_method_id===paymentMethodId);
  const arrivalDate = quote.estimated_arrival_date || quote.delivery_estimate?.match(/Estimated arrival (\d{4}-\d{2}-\d{2})/)?.[1];
  const parsedArrival = arrivalDate ? new Date(`${arrivalDate}T12:00:00Z`) : null;
  const arrival = parsedArrival && !Number.isNaN(parsedArrival.getTime())
    ? parsedArrival.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : null;
  const transitDays = quote.delivery_estimate?.match(/Carrier estimate: (\d+) business days/)?.[1];
  const address = (label, value) => <View style={s.address}><Text style={s.label}>{label}</Text><Text style={s.name}>{value.name}</Text><Text style={s.text}>{[value.line1, value.line2, [value.city, value.state, value.postal].filter(Boolean).join(', '), value.country].filter(Boolean).join('\n')}</Text></View>;
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if(success) onDone(); else if(!pending) onDecision(false); }} accessibilityViewIsModal>
    <SafeAreaView style={s.overlay}><View style={s.card}>
      {success ? <View style={s.content} accessibilityLiveRegion="polite"><Text style={s.label}>JOUFT</Text><Text style={s.title} accessibilityRole="header">Your shipping label is ready</Text><Text style={s.text}>{success.message}</Text><TouchableOpacity accessibilityRole="button" style={s.purchase} onPress={onDownload}><Text style={s.purchaseText}>Download label</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" style={s.cancel} onPress={onDone}><Text style={s.cancelText}>Done</Text></TouchableOpacity></View> : pending ? <View style={s.content} accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityState={{busy:true}}><ActivityIndicator size="large" color="#53191f"/><Text style={s.label}>JOUFT</Text><Text style={s.title}>Preparing your shipping label</Text><Text style={s.text}>We’re processing your payment and creating your label. This may take a moment.</Text><Text style={s.finePrint}>Please keep this screen open. You don’t need to purchase again.</Text></View> : <>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.logoRow}><Image source={require('../../assets/jouft-logo.png')} style={s.logo} resizeMode="contain" accessibilityLabel="Jouft"/><Text style={s.trademark}>™</Text></View>
        <Text style={s.label}>{replacement ? 'REPLACE SHIPPING LABEL' : 'READY TO SHIP'}</Text>
        <Text style={s.title} accessibilityRole="header">Review your shipping label</Text>
        <Text style={s.text}>Review the addresses, shipping service, and payment method before purchasing.</Text>
        <View style={s.service}><Text style={s.name}>{quote.carrier} · {quote.service_level}</Text><Text style={s.price}>{quote.currency || 'USD'} {quote.amount}</Text></View>
        <View style={s.delivery}><Text style={s.label}>PAYMENT METHOD</Text>{methods.length?methods.map(method=><TouchableOpacity key={method.payment_method_id} accessibilityRole="radio" accessibilityState={{checked:paymentMethodId===method.payment_method_id}} style={[s.cancel,paymentMethodId===method.payment_method_id&&{borderColor:'#53191f',borderWidth:2}]} onPress={()=>setPaymentMethodId(method.payment_method_id)}><Text style={s.name}>{paymentMethodId===method.payment_method_id?'● ':'○ '}{shippingPaymentLabel(method)}</Text></TouchableOpacity>):<Text style={s.text}>Add a valid payment card before purchasing your label.</Text>}
        <TouchableOpacity accessibilityRole="button" style={s.cancel} onPress={()=>onDecision({action:'manage_payment'})}><Text style={s.cancelText}>Add or manage payment methods</Text></TouchableOpacity><Text style={s.finePrint}>Your selected card will be charged {quote.currency || 'USD'} {quote.amount} for this label.</Text></View>
        {address('FROM', info.from)}{address('TO', info.to)}
        <Text style={s.finePrint}>Shipping within the contiguous 48 US states and Washington, DC only.</Text>
        <View style={s.delivery}>
          <Text style={s.label}>ESTIMATED DELIVERY</Text>
          {arrival ? <><Text style={s.arrival}>{arrival}</Text><Text style={s.text}>If handed to the carrier today.</Text></> : <Text style={s.text}>An arrival estimate is not available from the carrier.</Text>}
          {transitDays && <Text style={s.text}>Carrier estimate: {transitDays} business {Number(transitDays) === 1 ? 'day' : 'days'}.</Text>}
          {(arrival || transitDays) && <Text style={s.finePrint}>Dates are not guaranteed. Holidays, carrier cutoff times and later drop-off may delay delivery.</Text>}
        </View>
        {replacement && <Text style={s.text}>This purchases a new label. A refund will be requested for the old label, but approval is not guaranteed.</Text>}
        <View style={s.disclosure}><Text style={s.text}>Confirm both addresses and your selected payment method are correct.</Text><Text style={s.name}>Purchasing creates a paid label immediately.</Text><Text style={s.finePrint}>You pay for the label even if you do not ship.</Text></View>
      </ScrollView>
      <View style={s.footer}><TouchableOpacity accessibilityRole="button" style={s.cancel} onPress={() => onDecision(false)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" style={[s.purchase,!canPurchase&&{opacity:.5}]} disabled={!canPurchase} onPress={() => {setSubmitted(true);onDecision({paymentMethodId});}}><Text style={s.purchaseText}>{replacement ? 'Purchase replacement' : 'Purchase label'}</Text></TouchableOpacity></View>
      </>}
    </View></SafeAreaView>
  </Modal>;
}
const s=StyleSheet.create({
 overlay:{flex:1,backgroundColor:'rgba(0,0,0,.5)',justifyContent:'center',padding:16},card:{maxHeight:'95%',width:'100%',maxWidth:600,alignSelf:'center',backgroundColor:'#faf7f1',borderWidth:1,borderColor:'#d5ccc5'},content:{padding:22,gap:14},logoRow:{flexDirection:'row',alignItems:'flex-start',marginBottom:8},logo:{width:150,height:45},trademark:{color:'#53191f',fontSize:11},label:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:11,letterSpacing:2,color:'#655e57'},title:{fontFamily:'BodoniModa_500Medium',fontSize:30,lineHeight:36,color:'#53191f'},text:{fontFamily:'PlusJakartaSans_400Regular',fontSize:14,lineHeight:22,color:'#4e5662'},name:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:15,lineHeight:23,color:'#202630'},service:{borderTopWidth:1,borderBottomWidth:1,borderColor:'#ded6ce',paddingVertical:16,gap:8},price:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:24,color:'#53191f'},address:{gap:5},allowance:{backgroundColor:'#eee8df',padding:16,gap:8},delivery:{gap:8},arrival:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:20,lineHeight:28,color:'#53191f'},finePrint:{fontFamily:'PlusJakartaSans_400Regular',fontSize:12,lineHeight:19,color:'#655e57'},disclosure:{gap:8,borderTopWidth:1,borderColor:'#ded6ce',paddingTop:16,marginVertical:8},footer:{flexDirection:'row',flexWrap:'wrap',gap:10,padding:16,borderTopWidth:1,borderColor:'#ded6ce'},cancel:{minHeight:48,justifyContent:'center',alignItems:'center',padding:14,borderWidth:1,borderColor:'#ddd',backgroundColor:'white'},purchase:{flexGrow:1,flexShrink:1,minHeight:48,justifyContent:'center',alignItems:'center',padding:14,backgroundColor:'#151515'},cancelText:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:13,lineHeight:19,letterSpacing:0.1,textAlign:'center',color:'#202630'},purchaseText:{fontFamily:'PlusJakartaSans_600SemiBold',fontSize:13,lineHeight:19,letterSpacing:0.1,textAlign:'center',color:'#fff'},
});
