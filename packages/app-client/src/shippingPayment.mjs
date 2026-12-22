export function shippingPaymentMethods(methods, now=new Date()) {
 return (Array.isArray(methods)?methods:[]).filter(method=>method?.is_valid!==false && method?.provider==='stripe' && method.payment_method_id && Number(method.exp_month)>=1 && Number(method.exp_month)<=12 && (Number(method.exp_year)>now.getFullYear() || (Number(method.exp_year)===now.getFullYear() && Number(method.exp_month)>=now.getMonth()+1)));
}
export function defaultShippingPaymentMethod(methods){return (methods.find(method=>method.is_default)||methods[0])?.payment_method_id||'';}
export function shippingPaymentLabel(method){return `${method.brand||method.label||'Card'} •••• ${method.last4||'—'}${method.is_default?' (default)':''}`;}
