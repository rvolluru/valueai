const preset=require('jest-expo/jest-preset');
module.exports={...preset,testMatch:['<rootDir>/__tests__/**/*.test.js'],
 transform:{...preset.transform,'^.+\\.mjs$':preset.transform['\\.[jt]sx?$']},
 setupFilesAfterEnv:['<rootDir>/__tests__/setup.cjs']};
