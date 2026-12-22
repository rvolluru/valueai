jest.mock('react-native-safe-area-context',()=>{
 const React=require('react');const {View}=require('react-native');
 return {SafeAreaView:({children,...props})=>React.createElement(View,props,children)};
});
