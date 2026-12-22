import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{page.__errors=[];page.on('pageerror',e=>page.__errors.push(e.message))});
test.afterEach(async({page})=>expect(page.__errors).toEqual([]));
for(const [path,text] of [['/','Luxury Deserves a Second Story'],['/request-access','Join waiting list'],['/support','Getting started'],['/terms','Terms'],['/privacy','Privacy'],['/data-deletion','Deletion']]){
 test(`deployed read-only smoke ${path}`,async({page})=>{
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   // Clerk development instances initialize an anonymous browser via this POST.
   // Allow SDK initialization, but never a Jouft mutation or account sign-up.
   const clerkBrowser=r.request().method()==='POST' && u.hostname.endsWith('.clerk.accounts.dev') && u.pathname==='/v1/dev_browser';
   return ['GET','HEAD'].includes(r.request().method())||clerkBrowser?r.continue():r.abort();
  });
  const start=Date.now();const response=await page.goto(path);
  expect(response.status()).toBe(200);
  await expect(page.locator('body')).toContainText(text,{ignoreCase:true});
  if(path==='/request-access'){
   const ranges=page.getByLabel(/Typical value/i);
   await expect(ranges).toBeVisible();await expect(ranges.locator('option')).toHaveCount(6);
  }
  expect(Date.now()-start).toBeLessThan(20000);
 });
}
