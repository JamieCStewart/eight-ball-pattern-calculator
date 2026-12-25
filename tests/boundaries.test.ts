import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const eslint = new ESLint();

async function brokenRules(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId);
}

const IMPORTS = '@typescript-eslint/no-restricted-imports';

test.each([
  ['physics', "import { App } from '../ui/App';"],
  ['physics', "import type { App } from '../ui/App';"],
  ['physics/deep', "import { App } from '../../ui/App';"],
  ['physics', "export * from '../rules';"],
  ['physics', "import 'react';"],
  ['physics', "import 'node:fs';"],
  ['rules', "import '../ai/noise';"],
  ['rules', "import { APOLLO_II } from '../physics/config';"],
  ['ai', "import '../ui/App';"],
])('SPEC §2: src/%s may not contain: %s', async (folder, code) => {
  expect(await brokenRules(`src/${folder}/example.ts`, code)).toContain(IMPORTS);
});

test.each([
  ['physics', "import './config';"],
  ['rules', "import type { TableConfig } from '../physics/config';"],
  ['ai', "import '../physics/config';\nimport '../rules/judge';"],
  ['ui', "import '../physics/config';\nimport '../ai/noise';\nimport 'react';"],
])('SPEC §2: src/%s may contain: %s', async (folder, code) => {
  expect(await brokenRules(`src/${folder}/example.ts`, code)).not.toContain(IMPORTS);
});

test.each([
  ['export const r = Math.random();', 'no-restricted-properties'],
  ['export const { random } = Math;', 'no-restricted-properties'],
  ['export const t = Date.now();', 'no-restricted-globals'],
  ["export const ui = import('../ui/App');", 'no-restricted-syntax'],
])('SPEC §2: the pure folders reject: %s', async (code, rule) => {
  for (const folder of ['physics', 'rules', 'ai']) {
    expect(await brokenRules(`src/${folder}/example.ts`, code)).toContain(rule);
  }
});
