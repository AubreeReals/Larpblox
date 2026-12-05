# Larpblox

Visit the static site at **https://aubreereals.github.io/Larpblox/**.

GitHub Pages serves this site from the `main` branch. A GitHub Actions build publishes the frontend files whenever changes are pushed to `main`. This is a static preview: account sign-in, multiplayer, and other features that need the Larpblox server are unavailable.

## For development

- `PORT=19867 BASE_PATH=/ pnpm --filter @workspace/crossroads-2006 run dev` — run the website locally.
- `pnpm --filter @workspace/crossroads-2006 run build` — build the frontend.
- `pnpm --filter @workspace/api-server run dev` — run the API (requires a PostgreSQL `DATABASE_URL`).
