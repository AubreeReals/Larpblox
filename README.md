# Larpblox

Visit the single-player browser edition at **https://aubreereals.github.io/Larpblox/**. It runs locally in your browser: play Crossroads, Rocket Arena, or Sword Fight on the Heights IV against bots; use local in-game chat; and customize a guest display name, avatar, and theme. Catalog items are free. Your guest profile and inventory are saved in this browser's local storage and are not shared with other devices.

For temporary guest multiplayer without Neon, use the included GitHub Codespaces setup:

1. In this repository, click **Code** → **Codespaces** → **Create codespace on main**.
2. Wait for setup to finish. The Larpblox server starts automatically; open the forwarded **Larpblox multiplayer** port.
3. If other people need to join, set port **19867** to **Public** in the Codespaces **Ports** tab and share its URL.

This is guest-only: accounts, saved profiles, and private servers are unavailable, and game rooms reset whenever the Codespace stops. Codespaces stop after inactivity (30 minutes by default), have a 12-hour maximum lifetime, and personal GitHub Free accounts include 120 compute-hours per month (about 60 real hours on a 2-core machine). The multiplayer URL works only while the Codespace is running.

## For development

- `PORT=19867 BASE_PATH=/ pnpm --filter @workspace/crossroads-2006 run dev` — run the website locally.
- `pnpm --filter @workspace/crossroads-2006 run build` — build the frontend.
- `pnpm --filter @workspace/api-server run dev` — run the API; without `DATABASE_URL`, it starts in temporary guest-only mode.
