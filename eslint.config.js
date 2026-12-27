import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/.wrangler/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      'build-verification-*/',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  // The API is TypeScript; the compiler already checks names.
  ...tseslint.configs.recommended.map(config => ({ ...config, files: ['apps/api/**/*.ts'] })),
  { files: ['apps/api/**/*.ts'], rules: { 'no-undef': 'off' } },
  // The web app runs in the browser.
  {
    files: ['apps/web/src/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  // The game core is framework-free: no browser or Node globals (storage arrives through StoragePort).
  {
    files: ['packages/assembly-core/src/**/*.js'],
    languageOptions: { globals: {} },
  },
  // Tests, tools and config files run in Node.
  {
    files: [
      '**/tests/**/*.{js,mjs}',
      'tools/**/*.{js,mjs}',
      '*.config.js',
      'apps/web/*.config.js',
      'apps/web/vite-*.js',
      'packages/*/vitest.config.js',
    ],
    languageOptions: { globals: globals.node },
  },
  // Playwright specs run in Node, but page.evaluate callbacks run in the page.
  {
    files: ['apps/web/tests/e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // Must stay last: turns off stylistic rules that Prettier owns.
  prettier,
];
