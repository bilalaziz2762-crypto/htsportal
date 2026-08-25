# HSE Training Section Assessment Portal

Production package for the single-page HSE assessment portal. The original browser workflows, assessment UI, exports, backup/restore, candidate links, and responsive layout are preserved. Assessment records and administrator-published home-page posts/media now synchronize to PostgreSQL when hosted; the browser cache remains an offline fallback.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `DATABASE_URL` and a long `ADMIN_SESSION_SECRET`.
4. Run `npm start`, then open `http://localhost:3000`.

The database user must be allowed to create a table. The server creates `hse_portal_records` on first start and never drops or resets existing data. The existing administrator username is `admin`; use the password already configured for this portal.

## Deploy on Replit

Create a PostgreSQL database (or use a managed PostgreSQL provider), set `DATABASE_URL` and `ADMIN_SESSION_SECRET` as server-side Secrets, and run `npm install && npm start`. Do not put either value in `index.html` or commit a `.env` file.

## Deploy on Vercel

Use a Node-compatible deployment with a managed PostgreSQL provider. Set the same environment variables in the deployment settings. The included `vercel.json` routes the Express API and static portal through the Vercel Node function. Do not use a local SQLite file or ephemeral JSON file. `DATABASE_URL` must point to a network-accessible PostgreSQL instance.

## Persistence and security

- Records are stored centrally as JSONB in PostgreSQL and survive refreshes, browser changes, restarts, and redeployments.
- The API requires a short-lived HttpOnly, SameSite admin cookie.
- The server validates login and payload shape; browser localStorage is not treated as the production source of truth.
- Security headers, same-origin API calls, bounded JSON input, connection pooling, and parameterized SQL are enabled.
- Legacy public submission records remain available in the browser-local backup workflow. New administrator posts and training media use the online content API and are visible to every visitor after refresh.

## Included files

- `index.html` — preserved portal UI and assessment workflows
- `hse-logo.png` — portal branding
- `server.js` — Express server, authentication, and PostgreSQL API
- `package.json` — runtime dependencies and start command
- `.env.example` — variable names only