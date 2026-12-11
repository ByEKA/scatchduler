# Pilot runbook (friends and lab colleagues)

A trimmed version of `docs/runbooks/production.md` for a small first pilot. It leaves out Google sign-in and custom SMTP: the owner creates the accounts, so no email has to be sent. Use `production.md` once the app is opened to people beyond the pilot.

Replace `<ref>` with the Supabase project ref (the part before `.supabase.co`) and `<app origin>` with the Cloudflare Pages address, for example `https://appname.pages.dev`, with no trailing slash.

**Secrets.** Keep the database password and the secret key in a password manager. Neither goes into a `VITE_*` variable, a committed file or Cloudflare Pages. The publishable key may go into Pages: it is meant for the browser.

## Checklist

- [ ] **1. Supabase project (Frankfurt).**
  - Check the region: Settings → General → Region must be Frankfurt (eu-central-1).
  - Authentication → Sign In / Providers: turn sign-ups off. Keep the email provider on.
  - Authentication → URL Configuration: Site URL is `<app origin>`. Redirect URLs include `<app origin>/**`.
  - Password policy: minimum 10 characters, letters and digits required.
  - Storage settings: the global upload limit is at least 50 MB, which the `schedule-imports` bucket needs.

- [ ] **2. Database and Edge Function.** Run these in the owner's terminal, from the repository folder:

  ```bash
  npx supabase login
  npx supabase link --project-ref <ref>
  npx supabase db push
  npx supabase functions deploy invitations
  npx supabase secrets set ALLOWED_ORIGINS=<app origin>
  ```

  - `link` asks for the database password; type it yourself.
  - After `db push`, Storage lists the private buckets `project-covers`, `schedule-imports` and `schedule-data`.

- [ ] **3. Cloudflare Pages.**
  - Connect the GitHub repository and set the production branch to `production`.
  - Build: command `npm run build`, output directory `dist`, variable `NODE_VERSION=22`.
  - Production variables:
    - `VITE_DATA_SOURCE=supabase`
    - `VITE_SUPABASE_URL=https://<ref>.supabase.co`
    - `VITE_SUPABASE_PUBLISHABLE_KEY` (from Settings → API keys)
    - `VITE_GOOGLE_SIGN_IN=false`
  - Once the Pages address is known, put it in step 1's Site URL and in step 2's `ALLOWED_ORIGINS`.

- [ ] **4. Accounts.**
  - Create your own account first: Authentication → Users → Add user → Create new user, with your email, a password and Auto Confirm User.
  - Sign in to the app and create the team workspace.
  - Create each colleague's account the same way, then add them in the app from the workspace's Members dialog. An account that already exists is added at once, with no email.
  - Give each initial password privately. Password reset emails don't work until custom SMTP is set up (`production.md` step 3).

- [ ] **5. Privacy notice.** The owner is the data controller (Release 3 spec D34).
  - Fill `{controller name and contact}` and `{contact email}` in `src/content/privacy-notice.ts`, in both languages, with the name and contact you choose.
  - The "Draft" banner stays until a lawyer has reviewed the notice.

- [ ] **6. Smoke test.**
  - Sign in.
  - Create a project, import a schedule, and open it.
  - Sign in with a second account: it sees the team workspace, and not your personal one.
  - Open a deep link such as `<app origin>/home` directly and reload it.
  - Check the headers with `curl -I <app origin>/home` against `public/_headers`.

## Keeping the pilot up to date

- **Releases.** Pages deploys the `production` branch, so work in progress on `main` doesn't reach the pilot. When a release is complete, `production` is moved forward to `main`.
- **Database.** A release that adds migrations needs `npx supabase db push` before `production` moves.
- **Free plan.** The project pauses after a week without activity, and backups are limited. Check Supabase's plan page if the pilot data matters.
