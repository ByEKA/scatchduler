// Supabase JWT verification for the Edge Functions (Release 3 spec R2, R6 layer 3; plan calls 16
// and 26). `jose` checks the signature, the algorithms, `iss`, `aud`, `exp` and `nbf`; this module
// adds the claims jose doesn't know about. Node-compatible: no `npm:` specifiers and no `Deno`, so
// vitest runs it; each function's `deno.json` maps `jose` to the installed exact version.
import { errors, importJWK, jwtVerify, type CompactJWSHeaderParameters } from 'jose';

export interface Jwk {
  kty: 'EC' | 'RSA';
  kid: string;
  alg?: string;
  crv?: string;
  x?: string;
  y?: string;
  n?: string;
  e?: string;
}

export interface JwksSource {
  keys(options?: { refresh?: boolean }): Promise<Jwk[]>;
}

export interface VerifyOptions {
  jwks: JwksSource;
  issuer: string;
  nowSeconds: () => number;
}

export type VerifyFailure =
  | 'malformed'
  | 'algorithm'
  | 'unknown_key'
  | 'signature'
  | 'issuer'
  | 'audience'
  | 'role'
  | 'expired'
  | 'not_yet_valid'
  | 'subject'
  | 'anonymous'
  | 'session'
  | 'client';

export interface VerifiedClaims {
  sub: string;
  sessionId: string;
  clientId: string | null;
  raw: Record<string, unknown>;
}

const ALGORITHMS = ['ES256', 'RS256'];
const AUDIENCE = 'authenticated';
const CLOCK_TOLERANCE_SECONDS = 60;
const REFRESH_INTERVAL_MS = 30_000;
// A JWKS that hangs mustn't hold a request until the function's time limit.
const JWKS_TIMEOUT_MS = 5_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWK_FIELDS = ['alg', 'crv', 'x', 'y', 'n', 'e'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The public fields of a JWKS entry this module can use, or null (no `kid`, or another key type). */
function toJwk(value: unknown): Jwk | null {
  if (!isRecord(value)) return null;
  const { kty, kid } = value;
  if ((kty !== 'EC' && kty !== 'RSA') || typeof kid !== 'string' || kid === '') return null;
  const jwk: Jwk = { kty, kid };
  for (const field of JWK_FIELDS) {
    const fieldValue = value[field];
    if (typeof fieldValue === 'string') jwk[field] = fieldValue;
  }
  return jwk;
}

async function fetchJwks(url: string, fetchFn: typeof fetch): Promise<Jwk[]> {
  const response = await fetchFn(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(JWKS_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The JWKS answered HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!isRecord(body) || !Array.isArray(body.keys)) throw new Error('The JWKS has no keys array');
  return body.keys.map(toJwk).filter((jwk): jwk is Jwk => jwk !== null);
}

/** Fetches `url` once per worker; `refresh: true` fetches again, at most once every 30 s (later refreshes reuse the last result). */
export function createJwksSource(
  url: string,
  fetchFn: typeof fetch = fetch,
  nowMs: () => number = Date.now,
): JwksSource {
  // The last key set that loaded, and the fetch in flight, if any.
  let loaded: Jwk[] | null = null;
  let inFlight: Promise<Jwk[]> | null = null;
  let lastRefreshMs = Number.NEGATIVE_INFINITY;

  function load(): Promise<Jwk[]> {
    inFlight ??= fetchJwks(url, fetchFn)
      .then((keys) => {
        loaded = keys;
        return keys;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  return {
    async keys(options) {
      if (options?.refresh === true && nowMs() - lastRefreshMs >= REFRESH_INTERVAL_MS) {
        lastRefreshMs = nowMs();
        try {
          return await load();
        } catch (error) {
          // A failed refresh falls back to the key set it was meant to replace.
          if (loaded !== null) return loaded;
          throw error;
        }
      }
      // Callers never wait on a refresh when a key set has loaded; a failed first fetch isn't
      // kept, so the next call tries again.
      return loaded ?? load();
    },
  };
}

/** No key in the set has the token's `kid`, even after the refetch. */
class UnknownKey extends Error {}

function reasonFor(error: unknown): VerifyFailure {
  if (error instanceof UnknownKey) return 'unknown_key';
  if (error instanceof errors.JOSEAlgNotAllowed) return 'algorithm';
  if (error instanceof errors.JWSSignatureVerificationFailed) return 'signature';
  if (error instanceof errors.JWTExpired) return 'expired';
  if (error instanceof errors.JWTClaimValidationFailed) {
    switch (error.claim) {
      case 'iss':
        return 'issuer';
      case 'aud':
        return 'audience';
      case 'nbf':
        return 'not_yet_valid';
      case 'exp':
        return 'expired';
      case 'sub':
        return 'subject';
    }
  }
  // JWSInvalid, JWTInvalid, a JWK that won't import, a key set that can't be loaded (R2 refuses
  // with 401 whenever the token can't be verified), and any other claim jose refuses.
  return 'malformed';
}

/** The claim checks jose doesn't make, in the plan's order (R2). */
function checkClaims(
  payload: Record<string, unknown>,
): { ok: true; claims: VerifiedClaims } | { ok: false; reason: VerifyFailure } {
  const { aud, role, sub, is_anonymous: isAnonymous, session_id: sessionId } = payload;
  if (Array.isArray(aud) && aud.length !== 1) return { ok: false, reason: 'audience' };
  if (role !== 'authenticated') return { ok: false, reason: 'role' };
  if (typeof sub !== 'string' || !UUID.test(sub)) return { ok: false, reason: 'subject' };
  if (isAnonymous === true) return { ok: false, reason: 'anonymous' };
  if (typeof sessionId !== 'string' || sessionId === '') return { ok: false, reason: 'session' };
  let clientId: string | null = null;
  if (Object.hasOwn(payload, 'client_id')) {
    const value = payload.client_id;
    if (typeof value !== 'string' || value === '') return { ok: false, reason: 'client' };
    clientId = value;
  }
  return { ok: true, claims: { sub, sessionId, clientId, raw: payload } };
}

/**
 * Verifies a Supabase access token (R2): the signature against the JWKS (ES256 or RS256, with one
 * refetch for an unknown `kid`), `iss`, `aud`, `exp` and `nbf` with 60 s of tolerance, then the
 * claims of `checkClaims`. Every refusal resolves with its reason, a key set that can't be loaded
 * included ('malformed'), so callers answer 401 (R2).
 */
export async function verifySupabaseJwt(
  token: string,
  options: VerifyOptions,
): Promise<{ ok: true; claims: VerifiedClaims } | { ok: false; reason: VerifyFailure }> {
  const getKey = async (header: CompactJWSHeaderParameters) => {
    const find = (keys: Jwk[]) => keys.find((key) => key.kid === header.kid);
    const jwk = find(await options.jwks.keys()) ?? find(await options.jwks.keys({ refresh: true }));
    if (jwk === undefined) throw new UnknownKey();
    return importJWK(jwk, header.alg);
  };
  let payload: Record<string, unknown>;
  try {
    const result = await jwtVerify(token, getKey, {
      algorithms: ALGORITHMS,
      issuer: options.issuer,
      audience: AUDIENCE,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
      currentDate: new Date(options.nowSeconds() * 1000),
      requiredClaims: ['exp', 'sub'],
    });
    payload = result.payload as Record<string, unknown>;
  } catch (error) {
    return { ok: false, reason: reasonFor(error) };
  }
  return checkClaims(payload);
}
