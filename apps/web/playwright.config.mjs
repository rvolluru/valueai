import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'**/application.spec.mjs',fullyParallel:false,workers:1,
 timeout:45000,expect:{timeout:10000},forbidOnly:Boolean(process.env.CI),retries:0,
 reporter:[['list'],['html',{open:'never',outputFolder:'playwright-report'}]],
 use:{baseURL:'http://127.0.0.1:4179',trace:'retain-on-failure',screenshot:'only-on-failure'},
 projects:[{name:'chromium',use:{...devices['Desktop Chrome']}},{name:'mobile-webkit',use:{...devices['iPhone 13']}}],
 webServer:[{command:'../../.venv/bin/python ../../tests/regression_api_server.py',url:'http://127.0.0.1:9041/v1/health',reuseExistingServer:false},
 {command:'npx vite build --config vite.regression.config.mjs && npx vite preview --config vite.regression.config.mjs',url:'http://127.0.0.1:4179',reuseExistingServer:false,timeout:120000}]});
