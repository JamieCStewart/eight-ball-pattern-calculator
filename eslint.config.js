import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// SPEC §2 folder boundaries. Imports go one way: physics <- rules <- ai <- ui.
const folder = (names) => `(^|/)(${names})(/|$)`;
const noPackages = {
  regex: '^[^.]',
  message: 'The pure folders use no packages or absolute imports (SPEC §2).',
};
const testPackagesOnly = {
  regex: '^(?!\\.|vitest$|node:)',
  message: 'Tests of the pure folders may only use vitest and node: modules.',
};
const oneWay = (names) => ({
  regex: folder(names),
  message: 'Imports go one way: physics <- rules <- ai <- ui (SPEC §2).',
});
const physicsTypesOnly = {
  regex: folder('physics'),
  allowTypeImports: true,
  message: 'rules may import only types from physics (SPEC §2).',
};

const boundary = (name, source, test) => [
  {
    files: [`src/${name}/**/*.{ts,tsx}`],
    ignores: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [noPackages, ...source] }],
    },
  },
  {
    files: [`src/${name}/**/*.test.ts`],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [testPackagesOnly, ...test] },
      ],
    },
  },
];

export default defineConfig(
  globalIgnores(['dist/', 'coverage/']),
  js.configs.recommended,
  tseslint.configs.strict,
  tseslint.configs.stylistic,
  { files: ['src/ui/**/*.{ts,tsx}'], extends: [reactHooks.configs.flat.recommended] },
  // TypeScript already reports undefined names, and knows each folder's real globals.
  { rules: { 'no-undef': 'off' } },
  ...boundary('physics', [oneWay('rules|ai|ui')], [oneWay('rules|ai|ui')]),
  ...boundary('rules', [oneWay('ai|ui'), physicsTypesOnly], [oneWay('ai|ui')]),
  ...boundary('ai', [oneWay('ui')], [oneWay('ui')]),
  {
    // Pure folders: no clock, no ambient randomness. DOM and Node use fails in tsconfig.engine.json.
    files: ['src/{physics,rules,ai}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error', 'Date', 'performance', 'crypto', 'window', 'document'],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Pass in a seeded generator.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'Use static imports, so boundaries are checked.' },
      ],
    },
  },
);
