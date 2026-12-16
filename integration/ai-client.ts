// An AI assistant's side of the local OAuth 2.1 server (Release 3 plan Task 1, call 18): dynamic
// client registration, the authorization request, the user's consent through supabase-js, and the
// token endpoint with PKCE. Node only (`fetch`, `Buffer`); every Auth call sends the publishable
// key. Tokens stay in memory: nothing here prints or logs one, and errors carry only statuses and
// Auth's error codes.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppSupabaseClient } from '@/data/supabase/client';
import type { ID } from '@/data/types';
import type { LocalStack } from './local-stack';

/** Claude's callback, the redirect a real connector registers. */
export const DEFAULT_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';

export interface AiTokens {
  accessToken: string;
  refreshToken: string;
  clientId: string;
  sessionId: string;
  redirectUrl: string; // the approved redirect_url, kept for the RFC 9207 iss check (call 32)
}

export interface AiClientOptions {
  clientName?: string; // 'Claude' by default
  redirectUri?: string; // DEFAULT_REDIRECT_URI by default
  workspaceIds: ID[]; // set_ai_client_workspaces runs only when this is not empty
}

export interface AuthProbe {
  name: string;
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  path(ids: { clientId: string; authorizationId: string }): string;
  body?: unknown;
}

const base64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

/** A PKCE verifier and its S256 challenge (RFC 7636). */
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

/** Auth's error code from a failed response, never its whole body. */
async function failure(what: string, response: Response): Promise<Error> {
  let code = '';
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null) {
      const values = body as Record<string, unknown>;
      const found = [values.error_code, values.error, values.code].find(
        (value) => typeof value === 'string' || typeof value === 'number',
      );
      if (found !== undefined) code = `: ${String(found)}`;
    }
  } catch {
    // Not JSON: the status says enough.
  }
  return new Error(`${what} failed with HTTP ${response.status}${code}`);
}

/** Dynamic client registration (RFC 7591) of a public client. */
export async function registerAiClient(
  stack: LocalStack,
  input: { clientName: string; redirectUri: string },
): Promise<{ clientId: string }> {
  const response = await fetch(`${stack.apiUrl}/auth/v1/oauth/clients/register`, {
    method: 'POST',
    headers: { apikey: stack.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: input.clientName,
      redirect_uris: [input.redirectUri],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  });
  if (!response.ok) throw await failure('Registering the client', response);
  const body = (await response.json()) as { client_id?: unknown };
  if (typeof body.client_id !== 'string' || body.client_id === '') {
    throw new Error('Registering the client returned no client_id');
  }
  return { clientId: body.client_id };
}

/** The authorization request; Auth answers with a redirect to the consent page. */
export async function startAuthorization(
  stack: LocalStack,
  input: { clientId: string; redirectUri: string; challenge: string },
): Promise<{ authorizationId: string }> {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    code_challenge: input.challenge,
    code_challenge_method: 'S256',
    state: base64Url(crypto.getRandomValues(new Uint8Array(16))),
  });
  const response = await fetch(`${stack.apiUrl}/auth/v1/oauth/authorize?${query}`, {
    headers: { apikey: stack.publishableKey },
    redirect: 'manual',
  });
  await response.body?.cancel();
  const location = response.headers.get('location');
  const authorizationId =
    location === null ? null : new URL(location, stack.apiUrl).searchParams.get('authorization_id');
  if (authorizationId === null || authorizationId === '') {
    throw new Error(
      `Starting the authorization returned no authorization_id (HTTP ${response.status})`,
    );
  }
  return { authorizationId };
}

async function tokenRequest(
  stack: LocalStack,
  what: string,
  form: Record<string, string>,
): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await fetch(`${stack.apiUrl}/auth/v1/oauth/token`, {
    method: 'POST',
    headers: {
      apikey: stack.publishableKey,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(form),
  });
  if (!response.ok) throw await failure(what, response);
  const body = (await response.json()) as { access_token?: unknown; refresh_token?: unknown };
  if (typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string') {
    throw new Error(`${what} returned no access and refresh token`);
  }
  return { accessToken: body.access_token, refreshToken: body.refresh_token };
}

/** The authorization code grant with the PKCE verifier. */
export function exchangeCode(
  stack: LocalStack,
  input: { clientId: string; code: string; verifier: string; redirectUri: string },
): Promise<{ accessToken: string; refreshToken: string }> {
  return tokenRequest(stack, 'Exchanging the code', {
    grant_type: 'authorization_code',
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: input.clientId,
    code_verifier: input.verifier,
  });
}

/** The refresh token grant at the OAuth token endpoint. */
export function refreshAiTokens(
  stack: LocalStack,
  input: { clientId: string; refreshToken: string },
): Promise<{ accessToken: string; refreshToken: string }> {
  return tokenRequest(stack, 'Refreshing the tokens', {
    grant_type: 'refresh_token',
    refresh_token: input.refreshToken,
    client_id: input.clientId,
  });
}

/** A JWT's payload, decoded without verification. */
export function jwtClaims(token: string): Record<string, unknown> {
  const payload = token.split('.')[1];
  if (payload === undefined) throw new Error('Not a JWT');
  const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (typeof claims !== 'object' || claims === null || Array.isArray(claims)) {
    throw new Error('The JWT payload is not an object');
  }
  return claims as Record<string, unknown>;
}

/**
 * A whole connection: register, start the authorization, consent as the signed-in user (with the
 * workspace grant when `workspaceIds` isn't empty), then exchange the code.
 */
export async function connectAiClient(
  stack: LocalStack,
  userClient: AppSupabaseClient,
  options: AiClientOptions,
): Promise<AiTokens> {
  const clientName = options.clientName ?? 'Claude';
  const redirectUri = options.redirectUri ?? DEFAULT_REDIRECT_URI;
  const { clientId } = await registerAiClient(stack, { clientName, redirectUri });
  const { verifier, challenge } = await pkcePair();
  const { authorizationId } = await startAuthorization(stack, { clientId, redirectUri, challenge });

  const details = await userClient.auth.oauth.getAuthorizationDetails(authorizationId);
  if (details.error) {
    throw new Error(`Reading the authorization failed: ${details.error.message}`, {
      cause: details.error,
    });
  }
  if (!('authorization_id' in details.data)) {
    throw new Error('A new client was taken as already consented');
  }
  if (options.workspaceIds.length > 0) {
    // set_ai_client_workspaces arrives with Task 4's migration; until then the generated types
    // don't list it, so the call goes through the untyped client.
    const { error } = await (userClient as unknown as SupabaseClient).rpc(
      'set_ai_client_workspaces',
      {
        p_client_id: clientId,
        p_client_name: details.data.client.name,
        p_redirect_host: new URL(details.data.redirect_uri).host,
        p_workspace_ids: options.workspaceIds,
      },
    );
    if (error) {
      throw new Error(`Granting the workspaces failed: ${error.message}`, { cause: error });
    }
  }
  const approved = await userClient.auth.oauth.approveAuthorization(authorizationId, {
    skipBrowserRedirect: true,
  });
  if (approved.error) {
    throw new Error(`Approving the authorization failed: ${approved.error.message}`, {
      cause: approved.error,
    });
  }
  const redirectUrl = approved.data.redirect_url;
  const code = new URL(redirectUrl).searchParams.get('code');
  if (code === null || code === '') throw new Error('The approved redirect carries no code');

  const tokens = await exchangeCode(stack, { clientId, code, verifier, redirectUri });
  const sessionId = jwtClaims(tokens.accessToken).session_id;
  if (typeof sessionId !== 'string' || sessionId === '') {
    throw new Error('The AI access token has no session_id claim');
  }
  return { ...tokens, clientId, sessionId, redirectUrl };
}

const AUTH = '/auth/v1';

/** Auth's account endpoints, which must refuse an AI token (R6 layer 4, S4). */
export const AUTH_PROBES: readonly AuthProbe[] = [
  { name: 'PUT /user', method: 'PUT', path: () => `${AUTH}/user`, body: { data: { probe: true } } },
  { name: 'POST /logout', method: 'POST', path: () => `${AUTH}/logout` },
  { name: 'GET /user/oauth/grants', method: 'GET', path: () => `${AUTH}/user/oauth/grants` },
  {
    name: 'DELETE /user/oauth/grants',
    method: 'DELETE',
    path: ({ clientId }) => `${AUTH}/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`,
  },
  {
    name: 'GET /oauth/authorizations/{id}',
    method: 'GET',
    path: ({ authorizationId }) =>
      `${AUTH}/oauth/authorizations/${encodeURIComponent(authorizationId)}`,
  },
  {
    name: 'POST /oauth/authorizations/{id}/consent',
    method: 'POST',
    path: ({ authorizationId }) =>
      `${AUTH}/oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
    body: { action: 'approve' },
  },
  {
    name: 'POST /factors',
    method: 'POST',
    path: () => `${AUTH}/factors`,
    body: { factor_type: 'totp' },
  },
  { name: 'GET /reauthenticate', method: 'GET', path: () => `${AUTH}/reauthenticate` },
];

/** Sends one probe with the AI token and returns the HTTP status. */
export async function sendAuthProbe(
  stack: LocalStack,
  probe: AuthProbe,
  accessToken: string,
  ids: { clientId: string; authorizationId: string },
): Promise<number> {
  const headers: Record<string, string> = {
    apikey: stack.publishableKey,
    authorization: `Bearer ${accessToken}`,
  };
  if (probe.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${stack.apiUrl}${probe.path(ids)}`, {
    method: probe.method,
    headers,
    body: probe.body === undefined ? undefined : JSON.stringify(probe.body),
  });
  await response.body?.cancel();
  return response.status;
}
