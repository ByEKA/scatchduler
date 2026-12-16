// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const FUNCTIONS = new URL('../', import.meta.url);

it('authenticates every function except mcp through the first-party helper (R6 layer 3)', () => {
  const folders = readdirSync(FUNCTIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && entry.name !== 'mcp')
    .map((entry) => entry.name);
  expect(folders).toContain('invitations');
  for (const name of folders) {
    const code = readFileSync(new URL(`${name}/index.ts`, FUNCTIONS), 'utf8');
    expect(code, name).toContain("from '../_shared/first-party.ts'");
    expect(code, name).not.toMatch(/auth\.getUser\(/);
  }
});
