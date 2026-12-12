// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // SWK Inside: no generated sources to ignore beyond the build output.
    ignores: ['dist/*', 'plugins/*'],
  },
]);
