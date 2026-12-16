// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const FUNCTIONS = new URL('../', import.meta.url);
const ROOT = new URL('../../', FUNCTIONS);
const json = (url: URL) => JSON.parse(readFileSync(url, 'utf8')) as Record<string, unknown>;
const pkg = json(new URL('package.json', ROOT)) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const denoImports = (folder: string) =>
  (json(new URL(`${folder}/deno.json`, FUNCTIONS)) as { imports: Record<string, string> }).imports;

it('pins every function import to the installed exact version (D32, call 14)', () => {
  const folders = readdirSync(FUNCTIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .filter((entry) => existsSync(new URL(`${entry.name}/deno.json`, FUNCTIONS)))
    .map((entry) => entry.name);
  expect(folders).toContain('invitations');
  for (const folder of folders) {
    for (const [name, target] of Object.entries(denoImports(folder))) {
      const installed = (
        json(new URL(`node_modules/${name}/package.json`, ROOT)) as { version: string }
      ).version;
      expect(target, `${folder}: ${name}`).toBe(`npm:${name}@${installed}`);
      expect([installed, `^${installed}`], `${folder}: ${name}`).toContain(
        pkg.dependencies[name] ?? pkg.devDependencies[name],
      );
    }
  }
});

it('maps jose for the first-party helper, pinned exactly (call 26)', () => {
  expect(Object.keys(denoImports('invitations'))).toEqual(['jose']);
  expect(pkg.devDependencies.jose).toMatch(/^\d+\.\d+\.\d+$/);
});
