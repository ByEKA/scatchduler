// Test keys and tokens for the functions' unit tests (Release 3 plan Task 3; Task 6 uses them too).
// Keys are made per test run with crypto.subtle and never leave memory. Tokens are built here
// rather than with jose's signer, so a test can put any `alg` in the header.
import type { Jwk, JwksSource } from './jwt.ts';

export const TEST_ISSUER = 'http://127.0.0.1:54321/auth/v1';

export interface TestKey {
  alg: 'ES256' | 'RS256';
  kid: string;
  privateKey: CryptoKey;
  jwk: Jwk;
}

const ES256 = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const RS256 = {
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
} as const;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const encodeJson = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** A fresh key pair; `jwk` is the public half as a JWKS entry. */
export async function createTestKey(alg: 'ES256' | 'RS256', kid: string): Promise<TestKey> {
  const pair = await crypto.subtle.generateKey(alg === 'ES256' ? ES256 : RS256, true, [
    'sign',
    'verify',
  ]);
  const exported = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const jwk: Jwk =
    alg === 'ES256'
      ? { kty: 'EC', kid, alg, crv: exported.crv, x: exported.x, y: exported.y }
      : { kty: 'RSA', kid, alg, n: exported.n, e: exported.e };
  return { alg, kid, privateKey: pair.privateKey, jwk };
}

/** Builds the compact token itself with crypto.subtle.sign, so a test can put any `alg` in the header. */
export async function signTestJwt(
  key: TestKey,
  payload: Record<string, unknown>,
  header: Record<string, unknown> = {},
): Promise<string> {
  const signingInput = `${encodeJson({ alg: key.alg, typ: 'JWT', kid: key.kid, ...header })}.${encodeJson(payload)}`;
  const algorithm =
    key.alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
  const signature = await crypto.subtle.sign(
    algorithm,
    key.privateKey,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

/** A fixed key set; `refresh: true` counts the refresh and switches to `afterRefresh` when given. */
export function staticJwks(
  keys: Jwk[],
  options: { afterRefresh?: Jwk[] } = {},
): JwksSource & { refreshes: number } {
  let current = keys;
  const source = {
    refreshes: 0,
    async keys(request?: { refresh?: boolean }) {
      if (request?.refresh === true) {
        source.refreshes += 1;
        current = options.afterRefresh ?? current;
      }
      return current;
    },
  };
  return source;
}

/** The claims of a valid first-party access token at `nowSeconds`, with `overrides` on top. */
export function validClaims(
  nowSeconds: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    iss: TEST_ISSUER,
    aud: 'authenticated',
    role: 'authenticated',
    sub: crypto.randomUUID(),
    session_id: crypto.randomUUID(),
    iat: nowSeconds,
    exp: nowSeconds + 3600,
    is_anonymous: false,
    ...overrides,
  };
}
