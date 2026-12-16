// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createJwksSource, verifySupabaseJwt, type VerifyOptions } from './jwt.ts';
import { TEST_ISSUER, createTestKey, signTestJwt, staticJwks, validClaims } from './testing.ts';

const NOW = 1_800_000_000;

async function setup(alg: 'ES256' | 'RS256' = 'ES256') {
  const key = await createTestKey(alg, 'kid-1');
  const options: VerifyOptions = {
    jwks: staticJwks([key.jwk]),
    issuer: TEST_ISSUER,
    nowSeconds: () => NOW,
  };
  return { key, options };
}

describe('verifySupabaseJwt (R2)', () => {
  it('accepts a valid ES256 token and returns its claims', async () => {
    const { key, options } = await setup();
    const claims = validClaims(NOW, { client_id: 'client-1' });
    expect(await verifySupabaseJwt(await signTestJwt(key, claims), options)).toEqual({
      ok: true,
      claims: { sub: claims.sub, sessionId: claims.session_id, clientId: 'client-1', raw: claims },
    });
  });

  it('accepts RS256 and gives a null client id without client_id', async () => {
    const { key, options } = await setup('RS256');
    const result = await verifySupabaseJwt(await signTestJwt(key, validClaims(NOW)), options);
    expect(result).toMatchObject({ ok: true, claims: { clientId: null } });
  });

  it('refuses HS256 and alg none', async () => {
    const { key, options } = await setup();
    for (const alg of ['HS256', 'none']) {
      const token = await signTestJwt(key, validClaims(NOW), { alg });
      expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'algorithm' });
    }
  });

  it('refetches the key set once for an unknown kid', async () => {
    const key = await createTestKey('ES256', 'kid-new');
    const jwks = staticJwks([], { afterRefresh: [key.jwk] });
    const options = { jwks, issuer: TEST_ISSUER, nowSeconds: () => NOW };
    expect(
      await verifySupabaseJwt(await signTestJwt(key, validClaims(NOW)), options),
    ).toMatchObject({ ok: true });
    expect(jwks.refreshes).toBe(1);
    const stranger = await createTestKey('ES256', 'kid-stranger');
    expect(await verifySupabaseJwt(await signTestJwt(stranger, validClaims(NOW)), options)).toEqual(
      {
        ok: false,
        reason: 'unknown_key',
      },
    );
  });

  it('refuses a token whose signature does not match', async () => {
    const { options } = await setup();
    const impostor = { ...(await createTestKey('ES256', 'kid-1')) };
    const token = await signTestJwt(impostor, validClaims(NOW));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'signature' });
  });

  it('refuses a malformed token', async () => {
    const { options } = await setup();
    expect(await verifySupabaseJwt('not.a-token', options)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it.each([
    ['issuer', { iss: 'https://evil.example/auth/v1' }],
    ['audience', { aud: 'anon' }],
    ['role', { role: 'service_role' }],
    ['expired', { exp: NOW - 61 }],
    ['not_yet_valid', { nbf: NOW + 61 }],
    ['subject', { sub: 'not-a-uuid' }],
    ['anonymous', { is_anonymous: true }],
    ['session', { session_id: undefined }],
    ['client', { client_id: '' }],
  ] as const)('refuses a token with a bad %s', async (reason, overrides) => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, overrides));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason });
  });

  it('requires exp, refusing a token without it as expired', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { exp: undefined }));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuses an aud array unless it has exactly one entry', async () => {
    const { key, options } = await setup();
    const two = await signTestJwt(key, validClaims(NOW, { aud: ['authenticated', 'anon'] }));
    expect(await verifySupabaseJwt(two, options)).toEqual({ ok: false, reason: 'audience' });
    const one = await signTestJwt(key, validClaims(NOW, { aud: ['authenticated'] }));
    expect(await verifySupabaseJwt(one, options)).toMatchObject({ ok: true });
  });

  it('refuses an empty session_id', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { session_id: '' }));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'session' });
  });

  it('refuses a client_id that is present but null', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { client_id: null }));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'client' });
  });

  it('refuses a token without sub as subject', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { sub: undefined }));
    expect(await verifySupabaseJwt(token, options)).toEqual({ ok: false, reason: 'subject' });
  });

  it('accepts a token without is_anonymous', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { is_anonymous: undefined }));
    expect(await verifySupabaseJwt(token, options)).toMatchObject({ ok: true });
  });

  it('uses the cached key set without a refresh when it has the kid', async () => {
    const key = await createTestKey('ES256', 'kid-1');
    const jwks = staticJwks([key.jwk]);
    const options = { jwks, issuer: TEST_ISSUER, nowSeconds: () => NOW };
    expect(
      await verifySupabaseJwt(await signTestJwt(key, validClaims(NOW)), options),
    ).toMatchObject({ ok: true });
    expect(jwks.refreshes).toBe(0);
  });

  it('calls the token malformed when the key set cannot be loaded, so callers answer 401', async () => {
    const key = await createTestKey('ES256', 'kid-1');
    const jwks = {
      keys: async () => {
        throw new Error('The JWKS answered HTTP 503');
      },
    };
    const options = { jwks, issuer: TEST_ISSUER, nowSeconds: () => NOW };
    expect(await verifySupabaseJwt(await signTestJwt(key, validClaims(NOW)), options)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('allows 60 seconds of clock skew', async () => {
    const { key, options } = await setup();
    const token = await signTestJwt(key, validClaims(NOW, { exp: NOW - 59, nbf: NOW + 59 }));
    expect(await verifySupabaseJwt(token, options)).toMatchObject({ ok: true });
  });
});

describe('createJwksSource (call 16)', () => {
  it('fetches once per worker and again on refresh', async () => {
    const fetchFn = vi.fn(async () => Response.json({ keys: [] }));
    const source = createJwksSource('https://x.example/auth/v1/.well-known/jwks.json', fetchFn);
    await source.keys();
    await source.keys();
    await source.keys({ refresh: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('refreshes at most once every 30 seconds, so a random kid cannot make every call fetch', async () => {
    let now = 0;
    const fetchFn = vi.fn(async () => Response.json({ keys: [] }));
    const source = createJwksSource(
      'https://x.example/auth/v1/.well-known/jwks.json',
      fetchFn,
      () => now,
    );
    await source.keys();
    await source.keys({ refresh: true });
    await source.keys({ refresh: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    now = 30_001;
    await source.keys({ refresh: true });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
  const URL_ = 'https://x.example/auth/v1/.well-known/jwks.json';
  const KEY_A = { kty: 'EC', kid: 'a', crv: 'P-256', x: 'xa', y: 'ya' };
  const KEY_B = { kty: 'EC', kid: 'b', crv: 'P-256', x: 'xb', y: 'yb' };

  it('does not refresh again before 30 seconds have passed', async () => {
    let now = 0;
    const fetchFn = vi.fn(async () => Response.json({ keys: [] }));
    const source = createJwksSource(URL_, fetchFn, () => now);
    await source.keys();
    await source.keys({ refresh: true });
    now = 29_999;
    await source.keys({ refresh: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    now = 30_000;
    await source.keys({ refresh: true });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('tries the first fetch again after it failed', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('down', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ keys: [KEY_A] }));
    const source = createJwksSource(URL_, fetchFn);
    await expect(source.keys()).rejects.toThrow('HTTP 503');
    expect(await source.keys()).toEqual([KEY_A]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('falls back to the previous key set when a refresh fails', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ keys: [KEY_A] }))
      .mockResolvedValueOnce(new Response('down', { status: 503 }));
    const source = createJwksSource(URL_, fetchFn);
    await source.keys();
    expect(await source.keys({ refresh: true })).toEqual([KEY_A]);
    expect(await source.keys()).toEqual([KEY_A]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('answers from the loaded key set while a refresh is in flight', async () => {
    let finishRefresh: (response: Response) => void = () => {};
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ keys: [KEY_A] }))
      .mockReturnValueOnce(new Promise<Response>((resolve) => (finishRefresh = resolve)));
    const source = createJwksSource(URL_, fetchFn);
    await source.keys();
    const refreshing = source.keys({ refresh: true });
    const waited = new Promise((resolve) => setTimeout(() => resolve('waited'), 0));
    expect(await Promise.race([source.keys(), waited])).toEqual([KEY_A]);
    finishRefresh(Response.json({ keys: [KEY_B] }));
    expect(await refreshing).toEqual([KEY_B]);
    expect(await source.keys()).toEqual([KEY_B]);
  });

  it('gives the fetch a timeout', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ keys: [] }));
    await createJwksSource(URL_, fetchFn).keys();
    expect(fetchFn.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
