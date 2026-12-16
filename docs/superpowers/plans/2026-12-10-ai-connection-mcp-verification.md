# Release 3 — Verification notes

Plan: `docs/superpowers/plans/2026-12-10-ai-connection-mcp.md` · Spec: `docs/superpowers/specs/2026-12-10-ai-connection-mcp-design.md`

Task 1 created this file on 2026-12-16; Task 14 completes it. It holds:

- the spike results of Task 1 and Task 6 (spec §7 item 1);
- the results of the final run (S1–S6);
- the owner's checks (V1–V5);
- the plan's calls and the D-rows for the owner to check;
- the controller notes, kept as the tasks run.

No key, token, password or JWT appears here: only public key fields (`kty`, `alg`, `crv`, `kid`), claim names, issuers and HTTP statuses.

## Spike (Task 1)

Run on 2026-12-16 on the local stack: Windows 11, Docker Desktop, Supabase CLI 2.121.0, after `npm run db:stop && npm run db:start`, `npm run db:reset`, `npm run db:env` and `npm run db:types`. `integration/ai-auth.itest.ts` passed, 14 tests; the figures below come from the same calls (`integration/ai-client.ts`), printed without tokens.

| Check | Result |
|---|---|
| Auth version (`GET /auth/v1/health`) | GoTrue `v2.199.0`. It is the version in `supabase/.temp/gotrue-version`, which the CLI wrote when the repo was linked to the cloud project, so the local stack runs the hosted project's Auth version as of that link (`supabase services` on 2026-12-16: local and linked both `v2.199.0`). V5 still checks the hosted Auth. **Without that git-ignored pin, CLI 2.121.0 starts its default Auth `v2.197.0`**, as in CI and on a clone that isn't linked. v2.197.0 accepts AI tokens on the account endpoints (the v2.197.0 column below), so CI pins `v2.199.0` (see the Controller notes) |
| `supabase gen signing-key` | **Neither wrote nor printed the key when run from the repo root.** With `signing_keys_path` set in `config.toml`, CLI 2.121.0 first reads the configured file and, when it is missing, exits 1 with `GenSigningKeyReadError` ("failed to read signing keys: … NotFound"). It writes nothing. Run with `--workdir` on an empty folder (no `config.toml`, so no `signing_keys_path`), it prints one JWK object on stdout (`kty` EC, `alg` ES256, `crv` P-256, `kid`, `use`, `key_ops`, `ext` and the private part), writes nothing, exits 0, and its stderr says to save the key to `supabase/signing_keys.json`. So `npm run db:keys` runs it with `--workdir` on a fresh empty temp folder and writes the file from the printed key, as a one-element array (the printed-key path of `ensureSigningKey`). In an agent session the CLI reports errors as a JSON object on stdout; the script never prints stdout |
| JWKS without the key file | Before `signing_keys_path` was set, the CLI's default local stack already published one EC / ES256 key (another `kid`), so the local stack signs with ES256 by default on CLI 2.121.0 (research 5b left this open) |
| JWKS with the key file (`/auth/v1/.well-known/jwks.json`) | One key: `kty` EC, `alg` ES256, `crv` P-256, `use` sig, `kid` `60eeaed8-b889-4399-8b66-7bc282a8951e` (this machine's key; regenerating it changes the `kid`); no private part. First-party and AI access tokens carry header `alg` ES256 with that `kid` |
| `iss` of an AI token | `http://127.0.0.1:54321/auth/v1`, the same as first-party tokens (`GOTRUE_JWT_ISSUER`, the API's external URL plus `/auth/v1`). Inside the local Edge Runtime, `SUPABASE_URL` is `http://kong:8000`, so `${SUPABASE_URL}/auth/v1` doesn't match the local issuer: Task 6 needs `AUTH_ISSUER` locally (call 16) |
| AI token claims | `aal`, `amr`, `app_metadata`, `aud`, `client_id`, `email`, `exp`, `iat`, `is_anonymous`, `iss`, `phone`, `role`, `scope`, `session_id`, `sub`, `user_metadata`. `aud` and `role` are `authenticated`, `aal` is `aal1`, `is_anonymous` is false, and the lifetime (`exp - iat`) is 3,600 s. First-party tokens have the same claims without `client_id` and `scope` |
| Refresh (`grant_type=refresh_token` at `/auth/v1/oauth/token`) | The new access token keeps `client_id` and `session_id` |
| The OAuth refresh token at the first-party `/auth/v1/token` | HTTP 400 `invalid_client`; a first-party refresh token gets 200 there |
| **RFC 9207 `iss` in the authorization response (call 32)** | **Absent.** The `redirect_url` that `approveAuthorization` returns carries only `code` and `state`. The authorization server metadata (`/auth/v1/.well-known/oauth-authorization-server` and `/auth/v1/.well-known/openid-configuration`, issuer `http://127.0.0.1:54321/auth/v1`) doesn't advertise `authorization_response_iss_parameter_supported`. By call 32 this needs a D-row before Task 2 (see "Calls and D-rows to check") |
| Authorization server metadata locations | The path-appended locations above answer 200. The RFC 8414 path-inserted location `/.well-known/oauth-authorization-server/auth/v1` answers 404 on the local stack. Metadata also lists `code_challenge_methods_supported` S256 and plain, `token_endpoint_auth_methods_supported` `client_secret_basic`, `client_secret_post` and `none`, and `scopes_supported` `openid`, `profile`, `email`, `phone`, `offline_access`. Tasks 6 and 14 check how the MCP SDK client discovers it |
| `secure_password_change = true` | Applied: the Auth container gets `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true` |
| OAuth server and DCR | Applied: `GOTRUE_OAUTH_SERVER_ENABLED=true`, `GOTRUE_OAUTH_SERVER_ALLOW_DYNAMIC_REGISTRATION=true`, `GOTRUE_OAUTH_SERVER_AUTHORIZATION_PATH=/oauth/consent`. Before the restart took effect, registration answered 404 `feature_disabled` |
| `graphql_public` removed (D33) | Applied: PostgREST gets `PGRST_DB_SCHEMAS=public`, and `npm run db:types` drops `graphql_public` from `database.types.ts` |

**Auth probes with an AI token (R6 layer 4, launch gate D24).** Each probe used a fresh user and a fresh client. All eight answer **403** with `error_code` `no_authorization` ("OAuth client access tokens are not allowed to access this endpoint"), so Auth v2.199.0 includes supabase/auth PR #2898 and D24's gate passes on the local stack. The hosted check is V5.

The v2.197.0 column comes from the fixer of the quality review on 2026-12-16. A second Auth container ran image `gotrue:v2.197.0` next to the stack, with the stack's Auth settings and database. It got the same probes with real AI tokens issued by the stack's v2.199.0, one fresh user and client per probe. That image's binary also lacks the refusal message, which v2.199.0's contains. v2.197.0 accepts the token on every account endpoint it reaches. Its two non-2xx answers are not refusals of AI tokens: the consent call finds no authorization, and TOTP enrollment is off in `config.toml`.

| Probe | Status (v2.199.0, the local stack) | Status (v2.197.0, the CLI 2.121.0 default) |
|---|---|---|
| `PUT /auth/v1/user` (body `{ data: { probe: true } }`) | 403 | **200** |
| `POST /auth/v1/logout` | 403 | **204** |
| `GET /auth/v1/user/oauth/grants` | 403 | **200** |
| `DELETE /auth/v1/user/oauth/grants?client_id=…` | 403 | **204** |
| `GET /auth/v1/oauth/authorizations/{id}` | 403 | **200** |
| `POST /auth/v1/oauth/authorizations/{id}/consent` (body `{ action: 'approve' }`) | 403 | 404 `oauth_authorization_not_found` |
| `POST /auth/v1/factors` (body `{ factor_type: 'totp' }`) | 403 | 422 `mfa_totp_enroll_not_enabled` |
| `GET /auth/v1/reauthenticate` | 403 | **200** |
| `GET /auth/v1/user` (not a probe; the control) | 200, as supabase/auth PR #2926 allows for now. R6 layer 3 already says `auth.getUser()` is never an authorization check | 200 |

**`auth.sessions`** (`docker exec supabase_db_scatchduler psql -U postgres -c '\d auth.sessions'`): `id` uuid not null, `user_id` uuid not null, `created_at` timestamptz, `updated_at` timestamptz, `factor_id` uuid, `aal` auth.aal_level, `not_after` timestamptz, `refreshed_at` timestamp (without time zone), `user_agent` text, `ip` inet, `tag` text, `oauth_client_id` uuid (foreign key to `auth.oauth_clients(id)`, on delete cascade), `refresh_token_hmac_key` text, `refresh_token_counter` bigint, `scopes` text. RLS is enabled with no policies. `oauth_client_id` is a uuid, while the plan keeps client ids as text: Task 4's `ai.session_ok` compares it as text.

**`auth.oauth_clients`**: `id` uuid not null, `client_secret_hash` text, `registration_type` auth.oauth_registration_type not null, `redirect_uris` text not null, `grant_types` text not null, `client_name` text (at most 1,024 characters), `client_uri` text, `logo_uri` text, `created_at` timestamptz not null, `updated_at` timestamptz not null, `deleted_at` timestamptz, `client_type` auth.oauth_client_type not null (default `confidential`), `token_endpoint_auth_method` text not null (`client_secret_basic`, `client_secret_post` or `none`). `auth.oauth_authorizations`, `auth.oauth_consents` and `auth.sessions` reference it with on delete cascade.

## Spike (Task 6)

Task 6 fills this in: the engine bundle in the Edge Runtime, the S5 benchmark, `forceFunctionRegion`, the issuer the function sees, and the MCP SDK names.

## S results

Task 14 fills this in (S1–S6).

## Owner checks V1–V5

Spec §6. All open.

| # | Check | State |
|---|---|---|
| V1 | Assistants: Claude on the production URL, six questions from the guide; ChatGPT (Business) and VS Code if available | Open |
| V2 | The switch off: the next question gets the "not available to this connection" answer | Open |
| V3 | Revoking: the very next question fails | Open |
| V4 | Privacy: the owner's lawyer approves the AI section of the privacy notice (D34) | Open |
| V5 | Production boundary: REST (a table and an RPC), `/graphql/v1`, a storage download and `PUT /auth/v1/user` refuse an AI token, before the connector URL is shared (D24); it also notes whether the hosted Auth sends RFC 9207 `iss` (D35) | Open |

## Calls and D-rows to check

The plan's calls 1–33 are under "Calls this plan makes" in the plan; Task 14 lists them here with their results. Results so far:

- **Call 32 (RFC 9207 `iss`): answered by the owner on 2026-12-16, D35.** The local Auth v2.199.0 sends no `iss` in the authorization response and doesn't advertise `authorization_response_iss_parameter_supported` (Spike (Task 1)). The owner accepted it: mix-up protection rests on the exact redirect URI, PKCE and the consent page's redirect host, and V5 notes whether the hosted Auth sends it.
- **D36 (the share insert loop): answered by the owner on 2026-12-16.** Under the Phase 2 policies every insert into `schedule_shares` by a signed-in role stops with 42P17 before `no_ai_tokens` runs. The owner kept the policies: Task 2's row "AI claims share nothing" accepts exactly 42501 or 42P17, and the loop is a HANDOFF follow-up to fix before any sharing UI (Controller notes, Task 2).
- **Call 11 (local signing key):** holds, with the CLI run in an empty `--workdir` (Spike (Task 1)).
- **Call 12 (local OAuth server):** on locally; CI gets it from the same `config.toml`, and Auth `v2.199.0` from the CI step that writes `supabase/.temp/gotrue-version`. Production stays off until V5 (D24).
- **D24 (launch gate):** passes on the local stack with Auth v2.199.0 (all eight Auth probes 403). Auth v2.197.0, CLI 2.121.0's default, fails it (`PUT /user` 200), so the gate holds in CI and on unlinked clones only with the Auth pin. V5 checks the hosted Auth (v2.199.0 on 2026-12-16).

**Question (Task 1, call 32), answered 2026-12-16.** Supabase Auth doesn't send RFC 9207's `iss` in the authorization response. MCP 2026-07-28 clients must validate `iss` only when it is present, so connecting doesn't depend on it, but the spec §7 lists it as a spike check and call 32 makes its absence a D-row. Options: (a) accept: record a D-row that the authorization response carries no `iss`, so mix-up protection rests on the exact redirect URI and PKCE, and recheck when Supabase adds it; (b) wait for Supabase or ask them; (c) stop at Release 3's fallback (spec §3.1 B, our own authorization server). The recommendation is (a). The owner chose (a) ("kabul et, iss olmadan devam et"); spec D35 records it, and V5 now notes whether the hosted Auth sends `iss`.

## Controller notes

### Task 1 (2026-12-16)

- **Signing key, a deviation from the plan's command.** The plan runs `npx supabase gen signing-key --algorithm ES256` from the repo root. CLI 2.121.0 fails there once `signing_keys_path` is set and the file is missing (Spike (Task 1)), so `scripts/ensure-signing-key.mjs` adds `--workdir` on a fresh empty temp folder and removes the folder afterwards. The functions and their tests are as the plan pins them.
- **Restarting after a config change.** In this run the first `npm run db:stop`, right after the stack had come up, left the Auth and REST containers running, so `npm run db:start` found the stack up and the new `config.toml` settings weren't applied (registration answered 404 `feature_disabled`, and `secure_password_change` was still false). A second `npm run db:stop` stopped everything, and `npm run db:start` applied them. After a change to `config.toml`, check the container settings (for example `docker inspect supabase_auth_scatchduler` for `GOTRUE_OAUTH_SERVER_ENABLED`, names only) before testing.
- **The local issuer** differs from `${SUPABASE_URL}/auth/v1` inside the Edge Runtime (`http://kong:8000`), as recorded above; call 16's `AUTH_ISSUER` covers it in Task 6.
- **Auth version pin (quality review).** The local run passed only because of the git-ignored `supabase/.temp/gotrue-version` (v2.199.0) that `supabase link` wrote. CI and a clone that isn't linked get CLI 2.121.0's default Auth v2.197.0, which accepts AI tokens on the account endpoints (Spike (Task 1), the v2.197.0 column). So the CI supabase job now writes `v2.199.0` to `supabase/.temp/gotrue-version` before `npm run db:keys` and `npx supabase start`. v2.199.0 is the hosted project's version on 2026-12-16 and the oldest release known to refuse AI tokens; v2.198.0 wasn't checked. The pin wasn't run in CI here. Checked locally with `supabase services` in an unlinked scratch copy of `supabase/`: the CLI reads the file (a trailing newline is trimmed) and resolves Auth to v2.199.0 without it being linked; without the file it resolves v2.197.0. `README.md` (Local loop) tells a clone that isn't linked to write the same pin, and its scripts table now lists `db:keys`. Task 13 carries the pin into `docs/HANDOFF.md`'s setup steps. Raise the pin, or drop it, when the CLI is upgraded to a release whose default Auth refuses AI tokens.
- **Controls for the Auth probes (quality review).** Three tests join the plan's 14 in `integration/ai-auth.itest.ts`, so the file has 17:
  - `signs with the key in supabase/signing_keys.json (call 11)`: the JWKS serves the file's `kid` as ES256, and an AI token's header carries it. Only the public `kid` is read from the file.
  - `accepts the same AI token on GET /user, so the refusals come from the OAuth client check (R6 layer 3)`: one token gets 200 on `GET /user` and 403 on `PUT /user`.
  - `keeps the refused OAuth refresh token valid at the OAuth token endpoint`: the refresh token refused at `/auth/v1/token` still refreshes at `/auth/v1/oauth/token`.

  Mutation checks:
  - AI access and refresh tokens tampered in `connectAiClient`: the eight probe tests and the first-party refresh refusal still pass, so on their own they pass vacuously; the two new controls fail.
  - `supabase/signing_keys.json` swapped for a throwaway key while Auth kept the old one: the plan's JWKS test still passes; the new signing test fails.

  Both were restored.

  Checks after these fixes:
  - `tsc -b` clean.
  - Lint: 0 errors, 13 warnings.
  - `npx vitest run --maxWorkers=3`: 241 files, 1,705 tests passed.
  - Contrast OK and Engine TZ OK.
  - `npm run test:integration`: 12 files, 132 tests passed.
- **Checks.** `npx vitest run -c vitest.integration.config.ts integration/ai-auth.itest.ts`: 14 passed. `npm run check` as its five parts: `tsc -b` clean; lint 0 errors, 13 warnings (the known react-refresh ones); `npx vitest run --maxWorkers=3` 241 files, 1,705 tests passed; `Contrast OK: 69 checks passed`; `Engine TZ check OK: 4 time zones passed`. `npm run test:db`: 14 files, 408 tests, PASS. `npm run test:integration`: 12 files, 129 tests passed. `npm run test:e2e:supabase`: 11 passed, with the password sign-in and the invitation tests, so `secure_password_change = true` leaves the existing password flows working.
- **Mutation-check tests (test strength).** The first round left five mutations alive. The workflow's tests killed them: three in `scripts/ensure-signing-key.test.mjs` (a string `kid`, the rewrite of a key file the CLI wrote, the file deciding the source) and two in `integration/ai-auth.itest.ts` (`AUTH_PROBES`' eight endpoints in order, a non-default redirect URI). The second round left two alive, a fixed client name and no `redirect_uri` at the code exchange. The controller added `registers the client under the given name` (the user's grants list the client under "Other assistant") and `sends the redirect URI with the code, so a code approved for another redirect is refused`; both mutations fail them. So `integration/ai-auth.itest.ts` has 21 tests and `scripts/ensure-signing-key.test.mjs` 8.
- **Two Auth behaviours seen on the way, for Task 11.** Auth answers `approveAuthorization` with 404 `oauth_authorization_not_found` until the signed-in user has read the authorization details, so the consent page calls `getAuthorizationDetails` first, as `connectAiClient` does. Auth refuses a code exchanged with a redirect URI other than the approved one, which D35 relies on.
- **Checks after the controller's fixup** (only `integration/ai-auth.itest.ts` changed): `tsc -b` clean; lint 0 errors, 13 warnings; `npx vitest run scripts/ensure-signing-key.test.mjs` 8 passed; `npm run test:integration` 12 files, 136 tests passed. The last full unit run, on the workflow's second fixup, was 241 files, 1,708 tests passed. Task 1 is `809d5e8`.

### Task 2 (2026-12-16)

- **The share insert row (D36).** The plan's row "AI claims share nothing" expected 42501 and got 42P17, `infinite recursion detected in policy`. Phase 2's `shares_insert` (`20261025221812_rls.sql`) checks `schedules`, and `schedules_select` reads `schedule_shares`, so Postgres stops any insert into `schedule_shares` by a signed-in role while it expands the policies, before `no_ai_tokens` is evaluated. It predates Task 2: the implementer dropped the `no_ai_tokens` policies in a rolled-back transaction and a first-party insert still recursed, and the controller got 42P17 with first-party claims on the Task 2 database. The owner kept the Phase 2 policies (D36). The row now records the SQLSTATE with `tests.error_code(text)`, defined in `15_ai_boundary.test.sql` the way `01_schema` defines `tests.refuses_ai`, and `matches` it against `^(42501|42P17)$`. A statement that runs, `22012` and `42P01` fail it (checked in a rolled-back transaction). `01_schema` still pins `no_ai_tokens` on `schedule_shares`. The plan's Task 2 test block shows the same row. The bug itself (editors can't add shares, which the Phase 2 spec allows) is in HANDOFF, "Follow-ups from Release 3".
- **Volatility.** `app.refuse_ai_tokens` and `app.refuse_ai_token` are declared `stable`, like `app.is_ai_token`; the plan leaves it open. Both only read the request's claims and raise.
- **PostgREST** picked up the pre-request without a restart (`notify pgrst, 'reload config'`). Through Kong, `GET /rest/v1/projects` answered 403 `PT403` for an AI token, 200 for the same user's first-party token, 401 `42501` for anon (it has no table privileges) and 200 for the service role.
- **Checks (implementer, before D36).** `npm run test:db`: 15 files, 485 tests, one failure (this row). `npm run test:integration`: 12 files, 136 passed (`ai-auth` 21). `npm run test:e2e:supabase`: 11 passed. `npm run db:types`: no diff.
- **Checks (controller, after D36).** `npm run test:db`: 15 files, 485 tests, PASS. `npm run check` as its five parts: `tsc -b` clean; lint 0 errors, 13 warnings (the known react-refresh ones); `npx vitest run --maxWorkers=3` 241 files, 1,708 tests passed; `Contrast OK: 69 checks passed`; `Engine TZ check OK: 4 time zones passed`. `npm run format` has nothing to do here (Prettier ignores Markdown and doesn't read SQL).
- **Reviews.** The spec review approved with two notes: the notes file isn't in Task 2's Files list (it follows Task 1's convention), and the volatility above. The quality review approved with one minor finding: the migration's header said GraphQL answers 403, but `graphql_public` isn't exposed (D33), so PostgREST refuses `/graphql/v1` before the pre-request runs (406 locally). The migration hadn't been pushed, so the controller corrected the comment before the squash. Task 14's GraphQL check expects only a 4xx, so it holds.
- **Mutation-check tests (test strength).** Fifteen mutations of the migration over two rounds. One survived round 1: removing `hint = 'app'` from `app.refuse_ai_token()`, because the `throws_ok` rows pin no hint. The workflow added `tests.error_parts(text)` (SQLSTATE, hint and message joined with `|`) and a row that runs `create_team_workspace` under AI claims and expects `42501|app|AI connections can only use the MCP endpoint.`, so `15_ai_boundary.test.sql` has 68 assertions, one more than the plan's 67. The other fourteen failed the tests, among them an empty `client_id` counted as an AI token, the pre-request raising 42501 instead of PT403, a permissive `no_ai_tokens`, the guard moved below the first statement, the wrong pre-request function and the internal guard granted to the API roles.
- **Checks after the fixups** (the new row and the comment): `npm run db:reset`, then `npm run test:db` 15 files, 486 tests, PASS; `npm run test:integration` 12 files, 136 passed; `npm run test:e2e:supabase` 11 passed. Task 2 is `0356c0b`.

### Task 3 (2026-12-16)

- **`jose` (D32, call 26).** `jose` 6.2.19, published on npm on 2026-11-30 (18:06 UTC). It is the newest version published on or before 2026-12-02, 14 days before the install day (6.3.0 came out on 2026-12-05 and 6.3.1 on 2026-12-08). It is an exact devDependency in `package.json` and `npm:jose@6.2.19` in `supabase/functions/invitations/deno.json`; `_shared/deps.test.ts` ties the two together. The lock file already held `jose` 6.2.12 for the `supabase` CLI package; npm now dedupes it to 6.2.19. The `invitations` import of supabase-js is pinned to `npm:@supabase/supabase-js@2.118.0`, the installed version, published on 2026-10-15.
- **No `import_map` line was needed.** CLI 2.121.0 picks up the function folder's `deno.json` on its own: the Edge Runtime container's function config lists `invitations` with `verifyJWT` false and `importMapPath` `supabase/functions/invitations/deno.json`. So `[functions.invitations]` holds only `verify_jwt = false`.
- **Applied settings.** One `npm run db:stop` stopped every container this time; after `npm run db:start`, the Edge Runtime container's environment lists `AUTH_ISSUER` next to `ALLOWED_ORIGINS` (names checked with `docker inspect`), with the issuer recorded in Task 1.
- **The JWKS inside the runtime.** The function fetches `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, which is Kong at `http://kong:8000` locally, without an apikey. The existing invitations tests that need a session (invite, revoke, add) answer 200, so the key fetch, the ES256 signature check, `jose`'s resolution through `deno.json` and the `AUTH_ISSUER` issuer all work in the local Edge Runtime.
- **When the key set can't be loaded.** `verifySupabaseJwt` resolves with a reason for every fault of the token. When the JWKS can't be fetched or isn't a key set, it rejects with that error instead of calling the token malformed, so `invitations` answers 500 "Something went wrong. Try again." rather than 401: the plan's mapping covers `jose`'s errors, and a failed fetch isn't one. A failed fetch isn't cached: the next call tries again, and a failed refresh falls back to the keys it was to replace.
- **Edited function code needs a runtime restart on Windows.** With `policy = "per_worker"`, the local Edge Runtime didn't pick up an edited `_shared` file (file events don't cross the Windows bind mount). After editing function code, run `docker restart supabase_edge_runtime_scatchduler` (or `npm run db:stop` and `npm run db:start`) before the integration tests. Tasks 6–10 need this.
- **Mutation check.** With `authenticateFirstParty` no longer refusing tokens that carry `client_id`, and the runtime restarted, `refuses an AI token on invite and revoke (R6 layer 3)` failed: the AI token's invite answered 200. The helper was restored and the runtime restarted.
- **Checks.** `npx vitest run supabase/functions`: 5 files, 33 tests passed (24 new in `_shared`). `npm run check` as its five parts: `tsc -b` clean (it now covers `supabase/functions/**/*.ts` except `index.ts`); lint 0 errors, 13 warnings (the known react-refresh ones); `npx vitest run --maxWorkers=3` 245 files, 1,732 tests passed; `Contrast OK: 69 checks passed`; `Engine TZ check OK: 4 time zones passed`. After `npm run db:reset`: `npm run test:integration` 12 files, 137 tests passed; `npm run test:e2e:supabase` (not required by Task 3; the invitation flow uses the function) 11 passed.
