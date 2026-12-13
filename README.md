# ReachOut: Student Contact Initiation (prototype v0.2)

This is a Chrome extension (Manifest V3) that opens ReachOut check-ins on a student's screen. An admin console and a serverless API on Vercel drive it, with Postgres on Neon.

| Path | What |
|---|---|
| `extension/` | Chrome extension: plain JS, no build step |
| `server/src/` | API: Express on TypeScript, run as one Vercel function (`api/index.ts`) |
| `admin/` | Admin console: React and Vite, deployed as static files |
| `vercel.json` | Build, rewrites, daily maintenance cron |

## How presence works (serverless, no sockets)

1. The extension proves who the student is once with `POST /api/ext/session` and receives a 12-hour device token. In production this uses the student's Google token; dev mode uses email plus an enrollment key.
2. Every **30 seconds** (`chrome.alarms`), and whenever Chrome's idle state changes, it sends `POST /api/ext/heartbeat` with the idle state.
3. The heartbeat records presence, starts any automatic program the student is due for (ProActive), and returns any pending conversation. The extension opens it as a popup.
4. A conversation a counselor starts opens on the student's next heartbeat, within about 30 seconds.

A student is "available" when their last heartbeat is under 75 seconds old, Chrome reports them as active, they're inside their contact window (in their own time zone), and they have no open conversation.

## Deploy on Vercel

1. **Import the repo:** in Vercel, go to Add New → Project → `jeffpatterson-gaggle/reachout-contact-extension`. Keep the defaults, since `vercel.json` sets the build. The first build succeeds and skips the database step.
2. **Add Postgres:** go to Project → Storage → Create Database → **Neon**, then connect it to the project. This sets `DATABASE_URL`.
3. **Environment variables** (Project → Settings → Environment Variables):

   | Variable | Value |
   |---|---|
   | `SESSION_SECRET` | 64+ random characters (`openssl rand -hex 32`) |
   | `CRON_SECRET` | random string |
   | `BOOTSTRAP_ADMIN_EMAIL` | your @gaggle.net email (first admin) |
   | `ALLOWED_HOSTED_DOMAIN` | `gaggle.net` |
   | `GOOGLE_CLIENT_ID` | OAuth **Web** client ID (step 5). Until then, use `DEV_LOGIN=true` |
   | `DEV_LOGIN` | `true` for first setup only. Turn it off once Google sign-in works |
   | `EXT_AUTH_MODE` | `dev` for the pilot setup; `google` in production |
   | `ENROLLMENT_KEY` | random string; the extension needs it in dev mode |
   | `SEED_DEMO` | `true` to add 3 **fictional** demo students (optional) |

4. **Redeploy.** The build creates the tables, seeds the programs, and creates your admin account.
5. **Google sign-in:** in Google Cloud Console, go to APIs & Services → Credentials → OAuth client (Web). Set Authorized JavaScript origins to `https://<your-project>.vercel.app` (plus any custom domain). Set `GOOGLE_CLIENT_ID`, redeploy, then set `DEV_LOGIN=false`.

## Load the extension

Go to `chrome://extensions`, turn on Developer mode, choose Load unpacked, and select `extension/`. Open the extension's **Options**:
- **Server URL:** `https://<your-project>.vercel.app`
- **Auth mode:** `dev`
- **Enrollment key:** the value of `ENROLLMENT_KEY`
- **Test student email:** a student you added in the console, or `avery.testcase@demo-district.example` if you set `SEED_DEMO`

If you use a custom domain, add it to `host_permissions` in `extension/manifest.json`. `*.vercel.app` and `*.gaggle.services` are already there.

**Managed rollout (production):** force-install the extension through Google Admin and push the following as managed policy. Policy settings override the Options page.
```json
{ "serverUrl": { "Value": "https://reachout.gaggle.services" }, "authMode": { "Value": "google" } }
```
For `authMode: google`, create an OAuth client of type *Chrome extension*. Put its ID in `manifest.json → oauth2.client_id` and in `EXT_OAUTH_CLIENT_ID`.

## Local development

```bash
docker compose up -d                 # Postgres (or set DATABASE_URL to a Neon branch)
cp .env.example .env                 # set BOOTSTRAP_ADMIN_EMAIL
npm install
npm run db:seed-demo                 # tables, programs, admin, fictional students
npm run build:admin && npm run dev   # http://localhost:8080
npm run smoke                        # 25-step end-to-end test against the running server
```

## Before a pilot

- `server/src/safety.ts` is a placeholder keyword screen. Student free text has to route into Gaggle's PSS / human-review pipeline.
- Turn off `DEV_LOGIN` and switch `EXT_AUTH_MODE` to `google`.
- Rate-limit `/api/ext/*`, using Vercel Firewall or middleware.
- Planned Phase 2: live counselor chat over a realtime channel (for example Ably) while a chat window is open. Heartbeats stay on HTTPS.
