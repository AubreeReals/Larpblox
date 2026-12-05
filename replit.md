# Larpblox

A browser-playable multiplayer platform built around a classic-inspired Crossroads experience.

## Run & Operate

- `pnpm --filter @workspace/crossroads-2006 run dev` — run the game preview
- `pnpm --filter @workspace/crossroads-2006 run typecheck` — typecheck the game
- Build the game with `PORT` and `BASE_PATH` set, as required by its Vite config.

## Stack

- pnpm workspaces, React, TypeScript, Vite, and Three.js
- The game renderer and predicted movement run in the browser. The API server owns room lifecycle, bot simulations, authoritative damage/KO accounting, kill-feed/chat events, and private-server admin authorization.

## Where things live

- `attached_assets/Crossroads_1791745887238.rbxl` is the corrected source place file.
- `scripts/convert-crossroads.py` converts a decoded XML place export into `artifacts/crossroads-2006/public/game/crossroads-place.json`.
- `artifacts/crossroads-2006/src/game/CrossroadsGame.tsx` contains browser-side controls, physics, weapons, and rendering.
- `artifacts/crossroads-2006/src/components/LegacyHud.tsx` and `LegacyMenu.tsx` contain the classic-style HUD and pause/settings menu.

## Architecture decisions

- Keep place geometry, dimensions, transforms, and colors sourced from the corrected `.rbxl` export; don't use the earlier mistaken upload as a baseline.
- Original place Lua scripts are not executed by the browser port; corresponding local game behavior is reimplemented in TypeScript.

## Product

- A multiplayer Larpblox Crossroads experience with hotbar weapons, chat, respawning, room-scoped bots, Catalog-based avatar customization, and room-scoped administration.

## User preferences

- Prioritize fidelity to the corrected place file over a generic Crossroads-inspired redesign.
- Preserve the requested controls and tool behavior: invert horizontal mouse look, swap A/D strafe, allow the selected hotbar slot to toggle off, rate-limit sword swings, use spherical slingshot pellets, make timebombs physical, keep rockets straight, and place each single-color Trowel wall in front of the player.
- Clicking outside chat must return focus to the game; maintain the imported map's regeneration and pickup behaviors.

## Gotchas

- The converter input must be decoded Roblox XML (`.rbxlx`); it does not decode a binary `.rbxl` directly.
- This is not a full Roblox runtime, and place scripts, networking, and original platform services are not automatically portable.

## Pointers

- See the `pnpm-workspace` skill for workspace structure and package details.
