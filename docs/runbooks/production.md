# Production runbook

How to put the app into production on Supabase Cloud and Cloudflare Workers static assets (P2 spec §10). §10 names Cloudflare Pages; the owner moved the app to Workers on 2026-12-12 because `*.pages.dev` is blocked in Turkey. Work through the checklist in order, then fill in the [Record](#record) section. Keep the project URL, publishable key and secret key in a password manager; the secret key never goes into a `VITE_*` variable, a committed file or Cloudflare.

Replace `<ref>` with the Supabase project ref and `<app origin>` with the app's origin (for example `https://app.example.com`, no trailing slash).

## Checklist

- [ ] **1. Create the Supabase project** in **Frankfurt (eu-central-1)**. Keep the URL, publishable key and secret key in a password manager.
  - If the dashboard offers the cloud equivalent of `[api] auto_expose_new_tables = false` (new tables get no API-role grants automatically), turn automatic API exposure of new tables off, so production matches local. The migrations revoke and grant explicitly either way.
- [ ] **2. Auth.**
  - Disable sign-ups.
  - Site URL = the canonical app URL.
  - Redirect URLs: `{app}/**` for every host the app is served from (the custom domain and, if it's used, the `workers.dev` host).
  - Email link lifetime: 86400 s.
  - Password: minimum 10 characters, letters and digits required.
  - **Google:** in Google Cloud, configure the OAuth consent screen (basic scopes `openid`, `email`, `profile`) and a Web client whose authorized redirect URI is the project's `/auth/v1/callback` URL (`https://<ref>.supabase.co/auth/v1/callback`). Paste its client ID and secret into the Google provider.
- [ ] **3. Email.** Set up custom SMTP with a sender domain that has SPF and DKIM. Paste the templates from `supabase/templates/*.html` and their subjects:
  - Invite (`invite.html`): "You're invited to Scatchduler"
  - Recovery (`recovery.html`): "Reset your Scatchduler password"
- [ ] **4. Database and Edge Function.**

  ```bash
  npx supabase link --project-ref <ref>
  npx supabase db push
  npx supabase functions deploy invitations
  npx supabase secrets set ALLOWED_ORIGINS=<app origin(s)>
  ```

  - Since Release 3 Task 3, `invitations` accepts only tokens signed with the project's asymmetric key (ES256 or RS256). Before deploying it, check on the dashboard's JWT signing keys page that the project signs with one; with the legacy HS256 secret, every invite and revoke answers "Please sign in again." Release 3 Task 13 adds the migration steps.
  - Check the storage settings. `p3_core_limits` raises the `schedule-imports` bucket to 50 MB per file. The project's global upload limit (Storage settings) must be at least 50 MB before it ships.
  - `p4_core_schedule_data` (`20261121121500_p4_core_schedule_data.sql`) adds the private `schedule-data` bucket (20 MB per file, `application/gzip`) with RLS policies granting read access to workspace members and share recipients while preventing editors from deleting active snapshots, plus `schedules` lock/revision/mode columns and 6 RPCs (15-minute idle lock TTL renewed every 2 minutes by the editor, with owner-only Force Unlock). After `npx supabase db push`, verify the private `schedule-data` bucket exists in Storage.
  - `p4_later_programs_folders_copy` (`20261123120000_p4_later_programs_folders_copy.sql`) adds `public.programs`, `public.folders` (up to 3 levels deep with sibling uniqueness and safe re-parenting on delete), `projects.program_id`, `schedules.folder_id`, `schedules.copied_from_id`, updated `project_summaries` and `schedule_items` views, and 8 RPCs (`create_program`, `rename_program`, `delete_program`, `create_folder`, `rename_folder`, `delete_folder`, `move_schedules_to_folder`, `copy_schedule`). Apply with `npx supabase db push` after merge; no extra Storage bucket or Edge Function changes are required.
  - `r1_schedule_updates` (`20261203120000_r1_schedule_updates.sql`) adds `public.start_schedule_update` (Release 1 R21): a security definer function, granted to `authenticated` only, that copies a schedule as the project's next update and, in the same transaction, sets its status date, update number and, when asked, the current flag. Apply with `npx supabase db push` after merge; no new Storage bucket or Edge Function.
  - Check CORS for the `invitations` function on the hosted project (P2 spec D24). The local stack can't check this: its Kong gateway adds `Access-Control-Allow-Origin: *` to every functions response and answers full preflights itself, so the local integration test only checks the preflight status (204 / 403, sent without `Access-Control-Request-Method`). On the hosted project:

    ```bash
    curl -i -X OPTIONS https://<ref>.supabase.co/functions/v1/invitations \
      -H 'Origin: <app origin>' -H 'Access-Control-Request-Method: POST'
    ```

    The response has `Access-Control-Allow-Origin: <app origin>`.

    ```bash
    curl -i -X OPTIONS https://<ref>.supabase.co/functions/v1/invitations \
      -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: POST'
    ```

    The response has no `Access-Control-Allow-Origin` header.

- [ ] **5. Cloudflare Workers (static assets).**
  - `wrangler.jsonc` serves the build in `dist` from the Worker `scatchduler`, with no Worker script.
  - Workers & Pages → `scatchduler` → Settings → Build: connect the GitHub repository. Build command `npm run build`, deploy command `npx wrangler deploy`.
  - Turn off builds for non-production branches, so no preview is built with the production variables (D9 keeps previews off production data).
  - Build variables: `NODE_VERSION=22`, `VITE_DATA_SOURCE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_GOOGLE_SIGN_IN=true`.
  - Custom domain: Settings → Domains & Routes → Add → Custom domain. The domain's DNS must be on Cloudflare.
  - `wrangler.jsonc` sets `assets.not_found_handling` to `single-page-application`, so unknown paths get `index.html` with status 200.
  - `public/_headers` sets `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy: camera=(), microphone=(), geolocation=()`. The policy allows no inline scripts, so the theme script is loaded from `/theme-init.js`.
- [ ] **6. GitHub.** Protect `main` so CI must pass before merging (Workers Builds deploys every push to its production branch).
- [ ] **7. First owner.** Dashboard → Authentication → Users → Invite user → your email; accept the invitation; create the team workspace; invite the others from the Members dialog.
- [ ] **8. Smoke test.**
  - Invite a second account and accept it.
  - Sign in with Google (an invited email signs in; an uninvited Google account is refused).
  - Create a project with a photo; check that another member sees it and a non-member doesn't.
  - Open a deep link such as `/home` directly and reload (SPA fallback).
  - Check the response headers, for example `curl -I <app origin>/home`, against `public/_headers`.
- [ ] **9. Plan limits.** Check pausing of inactive free projects and the backup policy before inviting pilot users.
- [ ] **10. Before inviting people outside the lab** (Release 1 R35).
  - The privacy notice (`src/content/privacy-notice.ts`, shown at `/privacy`) is approved after review by a lawyer of the owner's choosing (the owner is the data controller; it is a personal project, not İTÜ's or the lab's), the placeholders `{controller name and contact}` and `{contact email}` are filled in, and `PRIVACY_NOTICE_APPROVED` is `true`. The points to check are the [VERIFY] list in `docs/superpowers/plans/2026-12-03-update-cycle-report-verification.md`.
  - The Google OAuth consent screen is published (not left in testing).
  - The SMTP sender domain is verified (SPF and DKIM).
  - Backups are checked: the Supabase plan's backup policy (step 9) covers the production data.

## Migration rules

Never edit a migration that has reached production — add a new one. Run `npm run db:reset` and `npm run test:db` before pushing. Regenerate types with `npm run db:types` in the same commit. Production migrations are applied by hand with `npx supabase db push` after merging.

## Data protection

Data stays in the EU region; we store names, emails and work data only. Storing personal data of people in Turkey on EU servers is a cross-border transfer under KVKK, so before inviting people outside the lab, check the requirements with a lawyer (the owner is the data controller) and have the privacy notice at `/privacy` approved (step 10). This note is not legal advice.

Stored original schedule files in `schedule-imports` can hold third parties' personal data (resource names and rates, the exporting user, email addresses); every member of the workspace can read them, and they are kept until their schedule is deleted. Materialized `ScheduleDocument` snapshots in the private `schedule-data` bucket store gzipped JSON copies of schedule WBS nodes, activities, relationships, notes and settings (which can include planner notes or names entered in activity fields); workspace members and explicit share recipients can read them, replaced snapshots are removed on save, and the active snapshot is deleted together with its schedule or project.

## Record

The owner fills this in after the first deployment and copies V1(d) and V6 into `docs/superpowers/plans/2026-10-15-phase2-verification.md`.

| Check | What | Date | Result |
|---|---|---|---|
| S4 | Google sign-in works for an invited email and is refused for an uninvited one | | |
| V1(d) | Google sign-in with an invited email links to that account and confirms it; an uninvited Google account is refused with `error_code=signup_disabled` | | |
| V6 | The Cloudflare Worker (static assets) serves the SPA fallback and applies `public/_headers` | | |
| S8 | This runbook executed end to end | | |
