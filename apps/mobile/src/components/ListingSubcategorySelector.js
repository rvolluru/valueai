import React, {useState} from 'react';
import {View,Text,TouchableOpacity,Modal,ScrollView} from 'react-native';
import {LISTING_SUBCATEGORIES,subcategoryLabel} from '../../../../packages/app-client/src/listingSubcategories.mjs';
export default function ListingSubcategorySelector({category,value,onChange,styles}) {
  const [open,setOpen]=useState(false);
  const options=LISTING_SUBCATEGORIES[category]||[];
  return <View style={{gap:8}}>
    <Text style={styles.label}>Subcategory</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Subcategory: ${value?subcategoryLabel(value):'Not identified'}`} style={styles.secondaryBtn} disabled={!options.length} onPress={()=>setOpen(true)}><Text style={styles.secondaryBtnText}>{value?subcategoryLabel(value):options.length?'Select subcategory':'Select category first'} ▾</Text></TouchableOpacity>
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}>
      <View style={styles.appAlertOverlay}><View style={[styles.appAlertCard,{maxHeight:'80%'}]}>
        <Text style={styles.appAlertTitle}>Subcategory</Text>
        <ScrollView>{['',...options].map(option=><TouchableOpacity key={option||'unknown'} accessibilityRole="button" accessibilityState={{selected:value===option}} style={styles.secondaryBtn} onPress={()=>{onChange(option);setOpen(false);}}><Text style={styles.secondaryBtnText}>{option?subcategoryLabel(option):'Not identified'}</Text></TouchableOpacity>)}</ScrollView>
        <TouchableOpacity style={styles.primaryBtn} onPress={()=>setOpen(false)}><Text style={styles.primaryBtnText}>Cancel</Text></TouchableOpacity>
      </View></View>
    </Modal>
  </View>;
}
