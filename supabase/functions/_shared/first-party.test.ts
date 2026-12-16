// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { authenticateFirstParty } from './first-party.ts';
import { TEST_ISSUER, createTestKey, signTestJwt, staticJwks, validClaims } from './testing.ts';

const NOW = 1_800_000_000;
const request = (authorization?: string) =>
  new Request('https://x.example/functions/v1/invitations', {
    method: 'POST',
    headers: authorization === undefined ? {} : { authorization },
  });

describe('authenticateFirstParty (R6 layer 3)', () => {
  it('returns the caller of a first-party token', async () => {
    const key = await createTestKey('ES256', 'k');
    const options = { jwks: staticJwks([key.jwk]), issuer: TEST_ISSUER, nowSeconds: () => NOW };
    const claims = validClaims(NOW);
    expect(
      await authenticateFirstParty(request(`Bearer ${await signTestJwt(key, claims)}`), options),
    ).toEqual({
      userId: claims.sub,
      sessionId: claims.session_id,
    });
  });

  it('refuses an AI token', async () => {
    const key = await createTestKey('ES256', 'k');
    const options = { jwks: staticJwks([key.jwk]), issuer: TEST_ISSUER, nowSeconds: () => NOW };
    const token = await signTestJwt(key, validClaims(NOW, { client_id: 'client-1' }));
    expect(await authenticateFirstParty(request(`Bearer ${token}`), options)).toBeNull();
  });

  it('refuses a token whose client_id is null', async () => {
    const key = await createTestKey('ES256', 'k');
    const options = { jwks: staticJwks([key.jwk]), issuer: TEST_ISSUER, nowSeconds: () => NOW };
    const token = await signTestJwt(key, validClaims(NOW, { client_id: null }));
    expect(await authenticateFirstParty(request(`Bearer ${token}`), options)).toBeNull();
  });

  it('accepts the Bearer scheme in any case', async () => {
    const key = await createTestKey('ES256', 'k');
    const options = { jwks: staticJwks([key.jwk]), issuer: TEST_ISSUER, nowSeconds: () => NOW };
    for (const scheme of ['bearer', 'BEARER']) {
      const claims = validClaims(NOW);
      const token = await signTestJwt(key, claims);
      expect(await authenticateFirstParty(request(`${scheme} ${token}`), options), scheme).toEqual({
        userId: claims.sub,
        sessionId: claims.session_id,
      });
    }
  });

  it('refuses a missing or malformed Authorization header', async () => {
    const key = await createTestKey('ES256', 'k');
    const options = { jwks: staticJwks([key.jwk]), issuer: TEST_ISSUER, nowSeconds: () => NOW };
    for (const header of [undefined, 'Basic abc', 'Bearer ']) {
      expect(await authenticateFirstParty(request(header), options)).toBeNull();
    }
  });
});
