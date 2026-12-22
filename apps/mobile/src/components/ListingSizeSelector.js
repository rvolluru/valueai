import {sizelyBrandGuide,sizeChartSourceLabel} from '../../../../packages/app-client/src/sizeChartReferences.mjs';
import React,{useEffect,useState} from 'react';
import {View,Text,TextInput,TouchableOpacity,Linking} from 'react-native';
import {availableSizeCharts,defaultSizeChartId,LISTING_SIZE_SYSTEMS,tagSizeOptions,resolveTagSize,formatTagSize,sizeEquivalentsText} from '../../../../packages/app-client/src/listingSizes.mjs';

export default function ListingSizeSelector({brand,category,subcategory,title,value,onChange,sizeDetails,onSizeDetailsChange,fallbackOptions=[],sourceUrl,styles}) {
  const context={brand,category,subcategory,title};
  const charts=availableSizeCharts(context);
  const key=`${brand}:${category}:${subcategory||''}`;
  const [selection,setSelection]=useState(null);
  const [systemSelection,setSystemSelection]=useState(null);
  const [custom,setCustom]=useState('');
  useEffect(()=>setCustom(sizeDetails && !sizeDetails.chart_id ? sizeDetails.tag_size : ''),[sizeDetails?.tag_size,sizeDetails?.chart_id]);
  const chartId=selection?.key===key?selection.id:charts.some(chart=>chart.id===sizeDetails?.chart_id)?sizeDetails.chart_id:defaultSizeChartId(context,charts);
  const chart=charts.find(entry=>entry.id===chartId);
  const system=systemSelection?.key===key?systemSelection.system:(sizeDetails?.system||'US');

  useEffect(()=>{
    if(sizeDetails?.chart_id && !charts.some(entry=>entry.id===sizeDetails.chart_id)) {
      const result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system});
      onChange(result.size);onSizeDetailsChange?.(result.details);
    }
  },[key,title,sizeDetails?.chart_id]);

  const options=tagSizeOptions({chart,system,fallbackOptions,category});
  const commit=(tag,verified)=>{
    if(!tag.trim()){onChange('');onSizeDetailsChange?.(null);return;}
    const result=resolveTagSize({...context,tagSize:tag,system,chartId:chart && (verified || options.includes(tag.trim())) ? chart.id:null});
    onChange(result.size);onSizeDetailsChange?.(result.details);
  };
  const chooseChart=id=>{
    setSelection({key,id});
    if(!sizeDetails?.tag_size)return;
    let result;
    try {result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system,chartId:id||null});}
    catch {result=resolveTagSize({...context,tagSize:sizeDetails.tag_size,system:sizeDetails.system});}
    onChange(result.size);onSizeDetailsChange?.(result.details);
  };
  const supplementalGuide=sizelyBrandGuide(brand);
  const source=chart?.source||charts[0]?.source||sourceUrl;
  const chip=(label,selected,onPress,id)=><TouchableOpacity key={id||label} accessibilityRole="button" accessibilityState={{selected}} style={[styles.tagChip,{maxWidth:'100%'},selected&&styles.tagChipActive]} onPress={onPress}><Text style={[styles.tagChipText,selected&&styles.tagChipTextActive]}>{label}</Text></TouchableOpacity>;
  return <View style={{gap:10}}>
    {charts.length>0 && <><Text style={styles.helperText}>Choose the item’s range</Text><View style={styles.tagChipRow}>{charts.map(entry=>chip(entry.title,chartId===entry.id,()=>chooseChart(entry.id),entry.id))}</View></>}
    {chart && <Text style={styles.helperText}>{chart.brand==='*'?'General guide':chart.brand} · {chart.title}</Text>}
    {!charts.length && brand ? <Text style={styles.helperText}>No verified chart for this item type. Enter the original tag size without a conversion.</Text>:null}
    <Text style={styles.label}>Sizing system on tag</Text>
    <View style={styles.tagChipRow}>{LISTING_SIZE_SYSTEMS.map(entry=>chip(entry,system===entry,()=>{setCustom('');setSystemSelection({key,system:entry});},entry))}</View>
    {system && options.length>0 ? <><Text style={styles.label}>Size on tag</Text><View style={styles.tagChipRow}>{options.map(option=>chip(formatTagSize(system,option),sizeDetails?.system===system && sizeDetails?.chart_id===(chart?.id||null) && sizeDetails?.tag_size===option,()=>{setCustom('');commit(option,Boolean(chart));},option))}</View></>:null}
    {system ? <><Text style={styles.helperText}>{options.length?'Size not listed? Enter it exactly as printed.':'Enter the size printed on the tag.'}</Text><TextInput accessibilityLabel="Custom tag size" style={styles.input} maxLength={24} value={custom} placeholder="Enter original tag size" onChangeText={text=>{setCustom(text);commit(text,false);}} /></>:null}
    {sizeDetails ? <><Text style={styles.helperText}>Original tag: {formatTagSize(sizeDetails.system,sizeDetails.tag_size)}</Text><Text style={styles.helperText}>{sizeEquivalentsText(sizeDetails)?`${sizeDetails.conversion_kind==='general'?'Approximate equivalents':'Verified equivalents'}: ${sizeEquivalentsText(sizeDetails)}`:'No verified conversion applied.'}</Text></> : value ? <Text style={styles.helperText}>Current saved size: {value}. Original tag system has not been recorded.</Text>:null}
    {supplementalGuide?<><Text style={styles.helperText}>Additional brand reference. Choose your item’s category and range, and use its original tag size.</Text>{chip(`${supplementalGuide.brand} guide on Size.ly`,false,()=>Linking.openURL(supplementalGuide.url))}</>:null}
    <View style={styles.tagChipRow}>{value?chip('Clear size',false,()=>{setCustom('');onChange('');onSizeDetailsChange?.(null);}):null}{source?chip(sizeChartSourceLabel(source),false,()=>Linking.openURL(source)):null}</View>
  </View>;
}
