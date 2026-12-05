import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enqueueActivityBanner, dismissActivityBanner } from './activityBanners.mjs';
test('burst notifications preserve current banner, bound pending queue and deduplicate',()=>{
 let queue=[];for(const title of ['first','second','third','fourth'])queue=enqueueActivityBanner(queue,{title,message:'Update'});
 assert.deepEqual(queue.map(x=>x.title),['first','third','fourth']);
 assert.equal(enqueueActivityBanner(queue,{title:'fourth',message:'Update'}),queue);
 assert.equal(dismissActivityBanner(queue)[0].title,'third');
 assert.deepEqual(dismissActivityBanner([]),[]);
});
const source=readFileSync(new URL('../../../apps/mobile/App.js',import.meta.url),'utf8');
function mobileNotifier(active=true,enabled=true) {
 const start=source.indexOf('  async function sendCategoryAlert('),end=source.indexOf('\n  function toggleAlertPreference',start);
 const banners=[],pushes=[];
 const notify=new Function('canSendAlert','showActivityBanner','AppState','canSendLocalNotification','sendLocalNotification',`${source.slice(start,end)};return sendCategoryAlert;`)(()=>enabled,b=>banners.push(b),{currentState:active?'active':'background'},()=>true,async(...args)=>pushes.push(args));
 return {notify,banners,pushes};
}
test('foreground trade activity uses banners without scheduling duplicate OS notifications',async()=>{
 const n=mobileNotifier();await n.notify('trades','Trade requested','Choose an item');assert.equal(n.banners[0].action,'inbox');assert.equal(n.pushes.length,0);
});
test('category preferences and background notification delivery stay respected',async()=>{
 const off=mobileNotifier(true,false);await off.notify('likes','Like','Update');assert.equal(off.banners.length,0);
 const bg=mobileNotifier(false);await bg.notify('shipping','Shipped','Update');assert.equal(bg.pushes.length,0);assert.equal(bg.banners.length,0);
});
