import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AUTH_PROBES,
  DEFAULT_REDIRECT_URI,
  connectAiClient,
  exchangeCode,
  jwtClaims,
  pkcePair,
  refreshAiTokens,
  registerAiClient,
  sendAuthProbe,
  startAuthorization,
  type AuthProbe,
} from './ai-client';
import { readLocalStack } from './local-stack';
import { createSignedInUser } from './supabase-fixture';

const stack = readLocalStack();

async function freshConnection() {
  const user = await createSignedInUser();
  const tokens = await connectAiClient(stack, user.client, { workspaceIds: [] });
  return { user, tokens };
}

/** The `kid`s of `supabase/signing_keys.json` (call 11). Only the public `kid` leaves here. */
function signingKeyIds(): string[] {
  const text = readFileSync(new URL('../supabase/signing_keys.json', import.meta.url), 'utf8');
  return (JSON.parse(text) as Array<{ kid: string }>).map((key) => key.kid);
}

/** A JWT's header, decoded without verification. */
function jwtHeader(token: string): unknown {
  return JSON.parse(Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('utf8'));
}

const firstPartyRefresh = (refreshToken: string) =>
  fetch(`${stack.apiUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: stack.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

describe('AI tokens from the local OAuth server (Task 1 spike, R2, R6 layer 4)', () => {
  it('publishes an ES256 key in the local JWKS', async () => {
    const response = await fetch(`${stack.apiUrl}/auth/v1/.well-known/jwks.json`);
    const { keys } = (await response.json()) as { keys: Array<{ kty: string; alg?: string }> };
    expect(keys.some((key) => key.kty === 'EC' && key.alg === 'ES256')).toBe(true);
  });

  it('issues an AI token with client_id and session_id', async () => {
    const { user, tokens } = await freshConnection();
    expect(tokens.clientId).not.toBe('');
    expect(jwtClaims(tokens.accessToken)).toMatchObject({
      sub: user.userId,
      role: 'authenticated',
      aud: 'authenticated',
      client_id: tokens.clientId,
      session_id: tokens.sessionId,
    });
  });

  it('keeps client_id when the AI token is refreshed', async () => {
    const { tokens } = await freshConnection();
    const refreshed = await refreshAiTokens(stack, tokens);
    expect(jwtClaims(refreshed.accessToken)).toMatchObject({
      client_id: tokens.clientId,
      session_id: tokens.sessionId,
    });
  });

  it('issues first-party tokens without client_id', async () => {
    const { client } = await createSignedInUser();
    const { data } = await client.auth.getSession();
    expect(jwtClaims(data.session!.access_token)).not.toHaveProperty('client_id');
  });

  it('refuses the OAuth refresh token at the first-party token endpoint', async () => {
    const { user, tokens } = await freshConnection();
    const refreshAt = (refreshToken: string) =>
      fetch(`${stack.apiUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: stack.publishableKey, 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    const { data } = await user.client.auth.getSession();
    expect((await refreshAt(data.session!.refresh_token)).status).toBe(200); // the same request works first-party
    const response = await refreshAt(tokens.refreshToken);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it('records the RFC 9207 iss of the authorization response (spec §7 item 1, call 32)', async () => {
    const { tokens } = await freshConnection();
    const iss = new URL(tokens.redirectUrl).searchParams.get('iss');
    console.info('RFC 9207 iss in the authorization response:', iss ?? '(absent)');
    if (iss !== null) expect(iss).toBe(jwtClaims(tokens.accessToken).iss);
  });

  it.each(AUTH_PROBES.map((probe) => [probe.name, probe] as const))(
    'refuses the AI token on %s',
    async (_name, probe) => {
      const { tokens } = await freshConnection();
      const { challenge } = await pkcePair();
      const { authorizationId } = await startAuthorization(stack, {
        clientId: tokens.clientId,
        redirectUri: DEFAULT_REDIRECT_URI,
        challenge,
      });
      const status = await sendAuthProbe(stack, probe, tokens.accessToken, {
        clientId: tokens.clientId,
        authorizationId,
      });
      expect([401, 403]).toContain(status);
    },
  );

  // Controls for the tests above (Task 1 quality review): without them, a token or refresh token
  // that Auth can't use at all (a signing-key mismatch, a broken exchange) would pass every refusal.
  it('signs with the key in supabase/signing_keys.json (call 11)', async () => {
    const fileKids = signingKeyIds();
    expect(fileKids.length).toBeGreaterThan(0);
    const response = await fetch(`${stack.apiUrl}/auth/v1/.well-known/jwks.json`);
    const { keys } = (await response.json()) as {
      keys: Array<{ kty: string; alg?: string; kid?: string }>;
    };
    const servedKids = keys
      .filter((key) => key.kty === 'EC' && key.alg === 'ES256')
      .map((key) => key.kid);
    expect(servedKids).toEqual(expect.arrayContaining(fileKids));
    const { tokens } = await freshConnection();
    expect(jwtHeader(tokens.accessToken)).toMatchObject({ alg: 'ES256', kid: fileKids[0] });
  });

  it('accepts the same AI token on GET /user, so the refusals come from the OAuth client check (R6 layer 3)', async () => {
    const { tokens } = await freshConnection();
    const ids = { clientId: tokens.clientId, authorizationId: '' };
    const getUser: AuthProbe = { name: 'GET /user', method: 'GET', path: () => '/auth/v1/user' };
    const putUser = AUTH_PROBES.find((probe) => probe.name === 'PUT /user')!;
    expect(await sendAuthProbe(stack, getUser, tokens.accessToken, ids)).toBe(200);
    expect([401, 403]).toContain(await sendAuthProbe(stack, putUser, tokens.accessToken, ids));
  });

  it('keeps the refused OAuth refresh token valid at the OAuth token endpoint', async () => {
    const { tokens } = await freshConnection();
    const response = await firstPartyRefresh(tokens.refreshToken);
    await response.body?.cancel();
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    const refreshed = await refreshAiTokens(stack, tokens);
    expect(jwtClaims(refreshed.accessToken)).toMatchObject({ client_id: tokens.clientId });
  });

  // Mutation-check additions: the Interfaces pins the plan's tests above leave open.
  it('probes the eight pinned Auth endpoints in order (R6 layer 4)', () => {
    expect(AUTH_PROBES.map((probe) => probe.name)).toEqual([
      'PUT /user',
      'POST /logout',
      'GET /user/oauth/grants',
      'DELETE /user/oauth/grants',
      'GET /oauth/authorizations/{id}',
      'POST /oauth/authorizations/{id}/consent',
      'POST /factors',
      'GET /reauthenticate',
    ]);
    expect(AUTH_PROBES.map((probe) => probe.method)).toEqual([
      'PUT',
      'POST',
      'GET',
      'DELETE',
      'GET',
      'POST',
      'POST',
      'GET',
    ]);
    expect(AUTH_PROBES.map((probe) => probe.path({ clientId: 'c', authorizationId: 'a' }))).toEqual(
      [
        '/auth/v1/user',
        '/auth/v1/logout',
        '/auth/v1/user/oauth/grants',
        '/auth/v1/user/oauth/grants?client_id=c',
        '/auth/v1/oauth/authorizations/a',
        '/auth/v1/oauth/authorizations/a/consent',
        '/auth/v1/factors',
        '/auth/v1/reauthenticate',
      ],
    );
  });

  it('connects with a non-default redirect URI', async () => {
    const user = await createSignedInUser();
    const redirectUri = 'https://assistant.example.com/oauth/callback';
    const tokens = await connectAiClient(stack, user.client, { workspaceIds: [], redirectUri });
    expect(tokens.redirectUrl.startsWith(`${redirectUri}?`)).toBe(true);
    expect(new URL(tokens.redirectUrl).searchParams.get('code')).not.toBeNull();
    expect(jwtClaims(tokens.accessToken)).toMatchObject({ client_id: tokens.clientId });
  });

  it('registers the client under the given name', async () => {
    const user = await createSignedInUser();
    const tokens = await connectAiClient(stack, user.client, {
      workspaceIds: [],
      clientName: 'Other assistant',
    });
    const grants = await user.client.auth.oauth.listGrants();
    expect(grants.error).toBeNull();
    expect(grants.data?.map((grant) => [grant.client.id, grant.client.name])).toEqual([
      [tokens.clientId, 'Other assistant'],
    ]);
  });

  it('sends the redirect URI with the code, so a code approved for another redirect is refused', async () => {
    const user = await createSignedInUser();
    const { clientId } = await registerAiClient(stack, {
      clientName: 'Claude',
      redirectUri: DEFAULT_REDIRECT_URI,
    });
    const { verifier, challenge } = await pkcePair();
    const { authorizationId } = await startAuthorization(stack, {
      clientId,
      redirectUri: DEFAULT_REDIRECT_URI,
      challenge,
    });
    // Reading the details first ties the authorization to the signed-in user, as the consent page does.
    expect(
      (await user.client.auth.oauth.getAuthorizationDetails(authorizationId)).error,
    ).toBeNull();
    const approved = await user.client.auth.oauth.approveAuthorization(authorizationId, {
      skipBrowserRedirect: true,
    });
    expect(approved.error).toBeNull();
    const code = new URL(approved.data!.redirect_url).searchParams.get('code') ?? '';
    await expect(
      exchangeCode(stack, {
        clientId,
        code,
        verifier,
        redirectUri: 'https://assistant.example.com/oauth/callback',
      }),
    ).rejects.toThrow('Exchanging the code');
  });
});
