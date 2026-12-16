// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ensureSigningKey, signingKeyFileContent } from './ensure-signing-key.mjs';

// Public fields only: no key material.
const FAKE_JWK = { kty: 'EC', kid: 'test-kid', crv: 'P-256', alg: 'ES256' };
const freshPath = () => join(mkdtempSync(join(tmpdir(), 'keys-')), 'signing_keys.json');

describe('ensure-signing-key (call 11)', () => {
  it('reads one key or an array of keys', () => {
    expect(JSON.parse(signingKeyFileContent(JSON.stringify(FAKE_JWK)))).toEqual([FAKE_JWK]);
    expect(JSON.parse(signingKeyFileContent(JSON.stringify([FAKE_JWK])))).toEqual([FAKE_JWK]);
  });

  it('refuses anything that is not a key', () => {
    for (const text of ['Error: no project', '', '[]', '{"kid":"no-kty"}']) {
      expect(() => signingKeyFileContent(text), text).toThrow(
        'supabase gen signing-key did not produce a JSON key',
      );
    }
  });

  it('creates the key file from printed output only when it is missing', () => {
    const path = freshPath();
    const generate = vi.fn(() => JSON.stringify(FAKE_JWK));
    expect(ensureSigningKey({ path, generate })).toBe('created');
    expect(ensureSigningKey({ path, generate })).toBe('present');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual([FAKE_JWK]);
  });

  it('accepts a key file the CLI wrote itself and printed nothing', () => {
    const path = freshPath();
    const generate = vi.fn(() => {
      writeFileSync(path, JSON.stringify([FAKE_JWK]));
      return '';
    });
    expect(ensureSigningKey({ path, generate })).toBe('created');
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual([FAKE_JWK]);
  });

  it('fails when the CLI produced no key at all', () => {
    expect(() => ensureSigningKey({ path: freshPath(), generate: () => '' })).toThrow(
      'supabase gen signing-key did not produce a JSON key',
    );
  });

  // Mutation-check additions: the Interfaces rules the plan's tests above leave open.
  it('refuses a key without a string kid', () => {
    for (const text of [
      '{"kty":"EC"}',
      '{"kty":"EC","kid":7}',
      '[{"kty":"EC","kid":"a"},{"kty":"EC"}]',
    ]) {
      expect(() => signingKeyFileContent(text), text).toThrow(
        'supabase gen signing-key did not produce a JSON key',
      );
    }
  });

  it('rewrites a single key the CLI wrote itself as a one-element array', () => {
    const path = freshPath();
    const generate = vi.fn(() => {
      writeFileSync(path, JSON.stringify(FAKE_JWK));
      return '';
    });
    expect(ensureSigningKey({ path, generate })).toBe('created');
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual([FAKE_JWK]);
  });

  it('takes the key file the CLI wrote even when it also printed something', () => {
    for (const printed of [
      'Created supabase/signing_keys.json\n',
      JSON.stringify({ ...FAKE_JWK, kid: 'printed-kid' }),
    ]) {
      const path = freshPath();
      const generate = vi.fn(() => {
        writeFileSync(path, JSON.stringify([FAKE_JWK]));
        return printed;
      });
      expect(ensureSigningKey({ path, generate }), printed).toBe('created');
      expect(JSON.parse(readFileSync(path, 'utf8')), printed).toEqual([FAKE_JWK]);
    }
  });
});
