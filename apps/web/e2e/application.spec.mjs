import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const api='http://127.0.0.1:9041';
test.beforeEach(async({page})=>{
 page.__errors=[];page.on('pageerror',e=>page.__errors.push(e.message));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  const host=u.protocol==='blob:'?new URL(u.pathname).hostname:u.hostname;
  return ['127.0.0.1','localhost'].includes(host)||u.protocol==='data:'?route.continue():route.abort();
 });
});
test.afterEach(async({page})=>expect(page.__errors).toEqual([]));
async function login(page,identity='qa-owner',tab='profile'){
 await page.addInitScript(id=>{if(!localStorage.getItem('regression_identity'))localStorage.setItem('regression_identity',id)},identity);
 await page.goto(`/?tab=${tab}`);
 if(tab==='profile'){
  const saved=await(await page.request.get(`${api}/v1/me/profile-quiz`,{headers:{Authorization:`Bearer ${identity}`}})).json();
  await expect(page.getByRole('textbox',{name:'First Name',exact:true})).toHaveValue(saved.first_name);
  await expect(page.getByRole('switch',{name:'Receive email updates'})).toBeVisible();
 }
}
for(const [path,text] of [['/','Luxury Deserves a Second Story'],['/request-access','Join waiting list'],['/request-access/','Join waiting list'],['/support','Getting started'],['/terms','Terms'],['/privacy','Privacy'],['/data-deletion','Deletion']]){
 test(`public page ${path} renders`,async({page})=>{
  await page.goto(path);await expect(page.locator('body')).toContainText(text,{ignoreCase:true});
  await expect(page.locator('#root')).not.toBeEmpty();
  if(path.startsWith('/request-access'))await expect(page.getByLabel(/Typical value/i)).toBeVisible();
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(audit.violations.filter(v=>['critical','serious'].includes(v.impact))).toEqual([]);
 });
}
test('waitlist options survive actual privacy middleware and selections stay visible',async({page})=>{
 await page.goto('/request-access');const field=page.getByLabel(/Typical value/i);
 await expect(field).toBeVisible();await expect(field.locator('option')).toHaveCount(6);
 await expect(field).toHaveAttribute('required','');
 expect((await(await page.request.get(`${api}/v1/access-request-options`)).json()).typical_values).toHaveLength(5);
 await page.getByRole('combobox',{name:/Search clothing sizes/i}).click();
 await page.getByRole('option',{name:'S',exact:true}).click();
 await expect(page.getByRole('button',{name:/Remove S from Clothing sizes/i})).toBeVisible();
});
test('invalid options show retry and recover',async({page})=>{
 await page.route('**/v1/access-request-options',r=>r.fulfill({json:{brands:null}}));
 await page.goto('/request-access');const retry=page.getByRole('button',{name:/try again|retry/i});
 await expect(retry).toBeVisible();await page.unroute('**/v1/access-request-options');await retry.click();
 await expect(page.getByLabel(/Typical value/i)).toBeVisible();
});
test('payment methods and transactions are separate working tabs',async({page})=>{
 await login(page);await page.getByRole('button',{name:'Payments',exact:true}).click();
 await expect(page.getByRole('tab',{name:'Payment Methods'})).toHaveAttribute('aria-selected','true');
 await page.getByRole('tab',{name:'Transactions',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Transactions',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/Add payment method/i})).toHaveCount(0);
 await page.getByRole('tab',{name:'Payment Methods'}).click();
 await expect(page.getByRole('button',{name:/Add payment method/i})).toBeVisible();
});
test('transaction load failure retries successfully',async({page})=>{
 await page.route('**/v1/me/transactions*',r=>r.fulfill({status:503,json:{detail:'Transactions temporarily unavailable'}}));
 await login(page);await page.getByRole('button',{name:'Payments',exact:true}).click();
 await page.getByRole('tab',{name:'Transactions',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Transactions temporarily unavailable');
 await page.unroute('**/v1/me/transactions*');await page.getByRole('button',{name:'Try again',exact:true}).click();
 await expect(page.getByText('No card transactions yet.')).toBeVisible();
});
test('regular member cannot open admin tools through a deep link',async({page})=>{
 await login(page,'qa-owner','admin');await expect(page.getByRole('button',{name:'Access Requests',exact:true})).toHaveCount(0);
 expect((await page.request.get(`${api}/v1/admin/access-requests`,{headers:{Authorization:'Bearer qa-owner'}})).status()).toBe(403);
});
test('account controls meet critical accessibility checks',async({page})=>{
 await login(page);await expect(page.getByRole('textbox',{name:/^Username/})).toBeVisible();
 const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
 expect(result.violations.filter(v=>['critical','serious'].includes(v.impact))).toEqual([]);
});

test('account and email settings save explicitly and recover from partial failure',async({page})=>{
 let releaseHydration;
 const hydrationGate=new Promise(resolve=>{releaseHydration=resolve});
 let reads=0;
 await page.route('**/v1/me/profile-quiz',async route=>{
  if(route.request().method()==='GET' && ++reads===2)await hydrationGate;
  await route.continue();
 });
 await login(page);
 const first=page.getByRole('textbox',{name:'First Name',exact:true});
 const email=page.getByRole('switch',{name:'Receive email updates'});
 await expect(first).toBeVisible();await expect(email).toBeVisible();
 // Wait for the delayed hydration GET to be held before Save issues its own GET.
 await expect.poll(()=>reads).toBe(2);
 const previousName=await first.inputValue();const previousPreference=await email.getAttribute('aria-checked');
 let puts=0;
 await page.route('**/v1/me/email-updates',async r=>{
  if(r.request().method()==='PUT'){puts++;return r.fulfill({status:503,json:{detail:'Temporary preference outage'}})}
  return r.continue();
 });
 await first.fill('Updated');await email.click();expect(puts).toBe(0);
 await page.getByRole('button',{name:'Save Account',exact:true}).click();
 await expect(page.getByText('Account details saved, but email updates could not be saved. Click Save Account to try again.')).toBeVisible();
 const refreshed=page.waitForResponse(r=>r.url().endsWith('/v1/me/profile-quiz')&&r.request().method()==='GET');
 releaseHydration();await refreshed;
 await expect(page.getByText('Account details saved, but email updates could not be saved. Click Save Account to try again.')).toBeVisible();
 expect(puts).toBe(1);
 await page.unroute('**/v1/me/email-updates');
 await page.getByRole('button',{name:'Save Account',exact:true}).click();
 const headers={Authorization:'Bearer qa-owner'};
 await expect.poll(async()=> (await(await page.request.get(`${api}/v1/me/email-updates`,{headers})).json()).subscribed).toBe(previousPreference!=='true');
 await page.reload();await expect(first).toHaveValue('Updated');
 await expect(email).toHaveAttribute('aria-checked',previousPreference==='true'?'false':'true');
 // Restore fixture values using the same user save journey.
 await first.fill(previousName);await email.click();
 await page.getByRole('button',{name:'Save Account',exact:true}).click();
 await expect(page.getByRole('button',{name:'Save Account',exact:true})).toBeDisabled();
 await expect(page.getByRole('main').getByText('Account saved.',{exact:true})).toBeVisible();
});

test('cancel restores account and email changes without saving',async({page})=>{
 await login(page);
 const first=page.getByRole('textbox',{name:'First Name',exact:true});
 const toggle=page.getByRole('switch',{name:'Receive email updates'});
 await expect(first).toBeVisible();await expect(toggle).toBeVisible();
 const name=await first.inputValue(),preference=await toggle.getAttribute('aria-checked');
 await first.fill('DoNotSave');await toggle.click();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(first).toHaveValue(name);await expect(toggle).toHaveAttribute('aria-checked',preference);
 await expect(page.getByRole('button',{name:'Save Account',exact:true})).toBeDisabled();
});
test('closet renders real uploaded images and hides internal item values',async({page})=>{
 await login(page,'qa-owner','portfolio');
 await expect(page.getByText('Regression jacket',{exact:true})).toBeVisible();
 await expect(page.locator('main')).not.toContainText('98765');
 const image=page.getByRole('img',{name:'Regression jacket',exact:true}).first();
 await expect(image).toBeVisible();await expect.poll(()=>image.evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
});
test('opening a trade fetches latest details and a failed refresh never shows stale details',async({page})=>{
 await login(page,'qa-owner','inbox');
 await page.getByRole('button',{name:/view trade details/i}).first().click();
 await expect(page.getByRole('heading',{name:'Trade details',exact:true})).toBeVisible();
 await expect(page.getByText('Regression trade coat',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/get shipping quote|reload label status/i})).toHaveCount(0);
 await page.getByRole('button',{name:'Back to Trades',exact:true}).click();
 await page.route('**/v1/offers/incoming*',r=>r.fulfill({status:503,json:{detail:'Trade temporarily unavailable'}}));
 await page.getByRole('button',{name:/view trade details/i}).first().click();
 await expect(page.getByText('Trade temporarily unavailable',{exact:false})).toBeVisible();
 await expect(page.getByText('Regression trade coat',{exact:true})).toHaveCount(0);
});


test('two accounts see eligible marketplace items without seeing their own items or values',async({page})=>{
 await login(page,'qa-owner','market');
 await expect(page.getByText('Regression blouse',{exact:true})).toBeVisible();
 await expect(page.locator('main').getByText('Regression jacket',{exact:true})).toHaveCount(0);
 await expect(page.locator('main')).not.toContainText('98765');
 await page.evaluate(()=>localStorage.setItem('regression_identity','qa-other'));
 await page.reload();
 await expect(page.getByText('Regression jacket',{exact:true})).toBeVisible();
 await expect(page.locator('main').getByText('Regression blouse',{exact:true})).toHaveCount(0);
 await expect(page.locator('main')).not.toContainText('98765');
});


test('background hydration cannot overwrite unsaved account edits',async({page})=>{
 let release;const gate=new Promise(resolve=>{release=resolve});let reads=0;
 await page.route('**/v1/me/profile-quiz',async route=>{
  if(route.request().method()==='GET' && ++reads===2)await gate;
  await route.continue();
 });
 await login(page);
 const first=page.getByRole('textbox',{name:'First Name',exact:true});
 await expect(first).toBeVisible();await expect.poll(()=>reads).toBe(2);
 await first.fill('Unsaved draft');
 const refreshed=page.waitForResponse(r=>r.url().endsWith('/v1/me/profile-quiz')&&r.request().method()==='GET');
 release();await refreshed;
 await expect(first).toHaveValue('Unsaved draft');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(first).not.toHaveValue('Unsaved draft');
});
