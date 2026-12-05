// ESLint rules from 08 §2.2. Layer rules live in .dependency-cruiser.cjs.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const nodeGlobals = { process: 'readonly', console: 'readonly', module: 'writable', require: 'readonly', URL: 'readonly' };

export default defineConfig(
  { ignores: ['**/node_modules/**', 'dist/**', '.wrangler/**', '.claude/**', 'design/**', '**/*.d.ts'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'drizzle-orm', message: 'Database access lives in dal/, jobs.ts, db/ and platform/db only (LL-10).' }],
          patterns: [{ group: ['**/db/schema', '**/db/schema/**'], message: 'Import the schema only from dal/ (LL-10).' }],
        },
      ],
      'no-restricted-globals': ['error', { name: 'console', message: 'Use @pms/platform/log (LL-25).' }],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date']", message: 'Use @pms/platform/time for dates (LL-05).' },
      ],
    },
  },
  { files: ['**/dal/**', '**/jobs.ts', 'db/**', 'packages/platform/db/**'], rules: { 'no-restricted-imports': 'off' } },
  { files: ['packages/platform/log/**', '**/*.test.ts'], rules: { 'no-restricted-globals': 'off' } },
  { files: ['packages/platform/time/**', '**/*.test.ts'], rules: { 'no-restricted-syntax': 'off' } },
  { files: ['**/*.{js,cjs,mjs}'], languageOptions: { globals: nodeGlobals } },
);
