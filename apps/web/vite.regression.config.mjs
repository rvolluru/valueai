// Test-only build: real application code, isolated identity-provider adapter.
// This config and adapter are never used by npm run build or the production image.
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig({plugins:[react()],resolve:{alias:[
  {find:'@clerk/react/legacy',replacement:fileURLToPath(new URL('./e2e/clerk-adapter.jsx',import.meta.url))},
  {find:'@clerk/react',replacement:fileURLToPath(new URL('./e2e/clerk-adapter.jsx',import.meta.url))},
]},define:{'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY':JSON.stringify('pk_test_regression'),
  'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://127.0.0.1:9041')},
build:{outDir:'.regression-dist'},preview:{host:'127.0.0.1',port:4179,strictPort:true}});
