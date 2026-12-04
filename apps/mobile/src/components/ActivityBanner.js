import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
export default function ActivityBanner({ banner, count, onView, onDismiss }) {
  if (!banner) return null;
  return <View style={s.card} accessibilityLiveRegion="polite">
    <Text style={s.title} accessibilityRole="header">{banner.title}</Text>
    <Text style={s.message}>{banner.message}</Text>
    <View style={s.actions}>
      {banner.action && <TouchableOpacity accessibilityRole="button" style={s.button} onPress={onView}><Text style={s.link}>{banner.label || 'View activity'}</Text></TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Dismiss ${banner.title}`} style={s.button} onPress={onDismiss}><Text style={s.link}>Dismiss{count > 1 ? ` (${count - 1} more)` : ''}</Text></TouchableOpacity>
    </View>
  </View>;
}
const s=StyleSheet.create({card:{marginHorizontal:16,marginVertical:8,paddingHorizontal:14,paddingTop:12,borderLeftWidth:3,borderColor:'#53191f',backgroundColor:'#f5eee5'},title:{color:'#53191f',fontSize:14,fontWeight:'600'},message:{color:'#4e5662',fontSize:13,lineHeight:19,marginTop:4},actions:{flexDirection:'row',flexWrap:'wrap',gap:12},button:{minHeight:44,justifyContent:'center',paddingHorizontal:4},link:{fontSize:13,fontWeight:'600',color:'#53191f'}});
