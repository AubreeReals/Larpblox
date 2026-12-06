# Larpblox

Visit the static site at **https://aubreereals.github.io/Larpblox/**.

GitHub Pages serves a static preview. To enable the multiplayer server, this repository includes a Render Blueprint:

1. Sign in to Render with GitHub and create a Blueprint from this repository.
2. When Render asks for `DATABASE_URL`, paste the connection string for your existing Neon database. Keep it private; do not put it in GitHub or send it in chat.
3. Deploy. Render will show you the live app address when the service is ready. Guests can play without signing in.

The free server may sleep when idle, so its first visit afterward can take a little longer. Account sign-in is optional and needs separate identity-provider credentials; it is not required for guest play.

## For development

- `PORT=19867 BASE_PATH=/ pnpm --filter @workspace/crossroads-2006 run dev` — run the website locally.
- `pnpm --filter @workspace/crossroads-2006 run build` — build the frontend.
- `pnpm --filter @workspace/api-server run dev` — run the API (requires a PostgreSQL `DATABASE_URL`).
