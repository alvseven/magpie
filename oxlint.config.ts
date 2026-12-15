import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

const untypedBoundary = {
  'typescript/no-explicit-any': 'off',
  'typescript/no-unsafe-argument': 'off',
  'typescript/no-unsafe-assignment': 'off',
  'typescript/no-unsafe-call': 'off',
  'typescript/no-unsafe-member-access': 'off',
  'typescript/no-unsafe-return': 'off',
  'typescript/no-unsafe-type-assertion': 'off',
  'typescript/unbound-method': 'off',
  'quality/no-object-parameters': 'off',
  'quality/no-unknown-returns': 'off',
  'quality/no-unsafe-dictionary-type': 'off',
} as const;

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '.output/**', '.wxt/**', 'site/**'],
  rules: {
    curly: 'off',
    'typescript/array-type': 'off',
    '@nkzw/no-instanceof': 'off',
    'unicorn/consistent-function-scoping': 'off',
  },
  overrides: [
    {
      files: ['src/lib/parse.ts', 'src/lib/ai.ts', 'src/lib/messages.ts', 'src/entrypoints/interceptor.content.ts', 'src/entrypoints/bridge.content.ts', 'src/entrypoints/background.ts', 'tests/**'],
      rules: untypedBoundary,
    },
  ],
});
