// Linting: catches likely mistakes (unused code, unreachable code, misused
// promises in loops, duplicate keys…). Run: npm run lint
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';
import globals from 'globals';

export default [
  { ignores: ['dist/', '.astro/', '.vercel/', 'node_modules/', 'public/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // The PDC feeds are only partly described in src/lib/pdc-types.ts; `any` is allowed while that grows.
      '@typescript-eslint/no-explicit-any': 'off',
      // Unused names are errors, except ones deliberately ignored with a leading underscore.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      // `catch { /* optional */ }` is used on purpose for best-effort features.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
