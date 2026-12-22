import {defineConfig} from '@playwright/test';
const baseURL=process.env.PLAYWRIGHT_BASE_URL;
if(!['https://www.jouft.com','https://jouft.com','https://staging.jouft.com'].includes(baseURL))throw Error('Use an explicit approved Jouft origin for deployed smoke tests');
export default defineConfig({testDir:'./e2e',testMatch:'deployed.spec.mjs',workers:1,forbidOnly:true,retries:0,
 timeout:45000,reporter:[['list'],['html',{open:'never'}]],use:{baseURL,trace:'retain-on-failure',screenshot:'only-on-failure'}});
