// Creates the local Auth signing key when it is missing (Release 3 plan call 11): `npm run db:keys`,
// which `npm run db:start` runs first. config.toml's `signing_keys_path` points Auth at
// supabase/signing_keys.json, a git-ignored file, so the local stack signs with ES256 and publishes
// the public key in its JWKS. The key comes from `supabase gen signing-key --algorithm ES256`, which
// prints it, or may write the file itself; either way the file ends up as a JSON array of JWKs.
// Nothing here prints the key. CLI 2.121.0 run where `signing_keys_path` is set first reads that file
// and fails when it is missing (the Task 1 spike), so the CLI runs with `--workdir` on an empty
// folder, where no config.toml sets the path, and prints the key.
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';

const NOT_A_KEY = 'supabase gen signing-key did not produce a JSON key';

function isJwk(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.kty === 'string' &&
    typeof value.kid === 'string'
  );
}

/**
 * The key file's text: a non-empty JSON array of JWKs, each with a string `kty` and `kid`. One key
 * becomes a one-element array. Anything else throws, with a message that never quotes the input.
 */
export function signingKeyFileContent(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(NOT_A_KEY);
  }
  const keys = Array.isArray(parsed) ? parsed : [parsed];
  if (keys.length === 0 || !keys.every(isJwk)) throw new Error(NOT_A_KEY);
  return `${JSON.stringify(keys, null, 2)}\n`;
}

/**
 * 'present' when the file exists (`generate` isn't called). Otherwise runs `generate`, which returns
 * the CLI's stdout: when the CLI wrote the file itself, that file is checked and rewritten in the
 * normal form; when it printed the key, the file is written from the output. Returns 'created'.
 */
export function ensureSigningKey({ path, generate }) {
  if (existsSync(path)) return 'present';
  const stdout = generate();
  const content = signingKeyFileContent(existsSync(path) ? readFileSync(path, 'utf8') : stdout);
  writeFileSync(path, content, { mode: 0o600 });
  return 'created';
}

if (isMainModule(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  // From the repo root through the shell (on Windows `npx` is `npx.cmd`), with an empty workdir (see
  // above). stdout, which holds the key, stays in memory; stderr is piped, never echoed.
  const generate = () => {
    const workdir = mkdtempSync(join(tmpdir(), 'signing-key-'));
    try {
      return execSync(`npx supabase gen signing-key --algorithm ES256 --workdir "${workdir}"`, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } finally {
      rmSync(workdir, { recursive: true, force: true });
    }
  };
  try {
    const result = ensureSigningKey({
      path: join(root, 'supabase', 'signing_keys.json'),
      generate,
    });
    console.log(
      result === 'created'
        ? 'Created supabase/signing_keys.json'
        : 'supabase/signing_keys.json is present',
    );
  } catch (error) {
    // Only the message: a failed execSync error also carries the CLI's stdout.
    console.error(error instanceof Error ? error.message : 'Creating the signing key failed');
    process.exitCode = 1;
  }
}
