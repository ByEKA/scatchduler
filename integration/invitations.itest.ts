import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { connectAiClient } from './ai-client';
import { readLocalStack } from './local-stack';
import { waitForEmail } from './mailbox';

const stack = readLocalStack();
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(stack.apiUrl, stack.secretKey, options);
const url = `${stack.apiUrl}/functions/v1/invitations`;
const tag = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
let token = '';
let workspaceId = '';
let ownerClient: SupabaseClient;

async function call(body: unknown, auth: string | null = token, origin = 'http://localhost:5173') {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: stack.publishableKey,
      origin,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
    origin: response.headers.get('access-control-allow-origin'),
  };
}

beforeAll(async () => {
  const email = `owner.${tag}@example.com`;
  await admin.auth.admin.createUser({
    email,
    password: 'letters12345',
    email_confirm: true,
    user_metadata: { first_name: 'Olive', last_name: 'Owner' },
  });
  ownerClient = createClient(stack.apiUrl, stack.publishableKey, options);
  token = (await ownerClient.auth.signInWithPassword({ email, password: 'letters12345' })).data
    .session!.access_token;
  workspaceId = (
    (await ownerClient.rpc('create_team_workspace', { p_name: `Crew ${tag}` })).data as {
      id: string;
    }
  ).id;
});

describe('invitations function', () => {
  // P2 spec D24: the local Kong gateway adds `Access-Control-Allow-Origin: *` to every functions response and
  // answers preflights that carry Access-Control-Request-Method itself, so the test checks the function's own
  // status. The headers are checked on the hosted project (runbook, Task 18).
  it('answers CORS preflight for listed origins only', async () => {
    const preflight = (origin: string) => fetch(url, { method: 'OPTIONS', headers: { origin } });
    expect((await preflight('http://localhost:5173')).status).toBe(204);
    expect((await preflight('https://evil.example')).status).toBe(403);
  });

  it('needs a session', async () => {
    expect(
      (await call({ action: 'invite', workspaceId, email: 'a@example.com', role: 'editor' }, null))
        .status,
    ).toBe(401);
  });

  it('invites, then revoking deletes the never-activated account', async () => {
    const email = `invitee.${tag}@example.com`;
    const after = new Date();
    expect(await call({ action: 'invite', workspaceId, email, role: 'editor' })).toMatchObject({
      status: 200,
      body: { status: 'invited' },
    });
    expect((await waitForEmail(stack.mailUrl, email, { after })).html).toContain(
      `Olive Owner invited you to the Crew ${tag} workspace.`,
    );
    const { data: invitation } = await admin
      .from('workspace_invitations')
      .select('id')
      .eq('email', email)
      .is('revoked_at', null)
      .single();
    expect(await call({ action: 'revoke', invitationId: invitation!.id })).toMatchObject({
      status: 200,
      body: { status: 'revoked' },
    });
    expect((await admin.rpc('account_by_email', { p_email: email })).data).toEqual([]);
  });

  it('refuses an AI token on invite and revoke (R6 layer 3)', async () => {
    const ai = await connectAiClient(stack, ownerClient, { workspaceIds: [] });
    const invite = await call(
      { action: 'invite', workspaceId, email: `ai.${tag}@example.com`, role: 'owner' },
      ai.accessToken,
    );
    expect(invite).toMatchObject({ status: 401, body: { message: 'Please sign in again.' } });
    const revoke = await call(
      { action: 'revoke', invitationId: crypto.randomUUID() },
      ai.accessToken,
    );
    expect(revoke.status).toBe(401);
  });

  it('adds an existing account directly', async () => {
    const email = `member.${tag}@example.com`;
    await admin.auth.admin.createUser({ email, password: 'letters12345', email_confirm: true });
    expect(await call({ action: 'invite', workspaceId, email, role: 'viewer' })).toMatchObject({
      status: 200,
      body: { status: 'added' },
    });
  });
});
