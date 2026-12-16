// The first-party (app) caller of an Edge Function (Release 3 spec R6 layer 3). Every function
// other than `mcp` authenticates through this helper: it verifies the JWT as R2 does and refuses
// AI tokens, the ones that carry `client_id`. Auth's `GET /user` accepts OAuth tokens, so asking
// Auth for the user is never an authorization check.
import { verifySupabaseJwt, type VerifyOptions } from './jwt.ts';

export interface FirstPartyCaller {
  userId: string;
  sessionId: string;
}

const BEARER = /^Bearer\s+(\S+)$/i;

/** The caller of a first-party (app) token; null for no token, a bad token or an AI token (R6 layer 3). */
export async function authenticateFirstParty(
  request: Request,
  options: VerifyOptions,
): Promise<FirstPartyCaller | null> {
  const token = BEARER.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (token === undefined) return null;
  const result = await verifySupabaseJwt(token, options);
  if (!result.ok || result.claims.clientId !== null) return null;
  return { userId: result.claims.sub, sessionId: result.claims.sessionId };
}
