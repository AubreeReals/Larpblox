/**
 * Single source of truth for Dodge The Teapots of Doom! badges.
 * Used by the game server and portal so badge names and rules stay aligned.
 */
export const DODGE_TEAPOTS_BADGES = [
  { id: "teapot-first-win", name: "First Safety Check", description: "Reach the red win pad for the first time.", icon: "★" },
  { id: "teapot-level-10", name: "Level 10: Rattled", description: "Reach teapot level 10.", icon: "Ⅱ" },
  { id: "teapot-level-20", name: "Level 20: Brewing", description: "Reach teapot level 20.", icon: "Ⅲ" },
  { id: "teapot-level-30", name: "Level 30: Doom", description: "Reach level 30 as the teapots get more evil.", icon: "30" },
  { id: "teapot-five-wins", name: "Five Clear", description: "Win five times in Dodge The Teapots of Doom!.", icon: "◇" },
  { id: "teapot-ten-wins", name: "Ten Clear", description: "Win ten times in Dodge The Teapots of Doom!.", icon: "✦" },
  { id: "teapot-win-streak", name: "No-Spill Streak", description: "Reach the win pad three times without being knocked out.", icon: "→" },
  { id: "teapot-map-hopper", name: "Map Hopper", description: "Win on three different arenas.", icon: "◎" },
  { id: "teapot-world-tour", name: "Ten-Arena Tour", description: "Win on all ten arenas.", icon: "⌂" },
  { id: "teapot-close-call", name: "Close Call", description: "Survive a teapot hit with 30 health or less.", icon: "◉" },
  { id: "teapot-steady-hands", name: "Steady Hands", description: "Stay alive for five minutes without being knocked out.", icon: "⌛" },
  { id: "teapot-round-survivor", name: "Round Survivor", description: "Stay alive through a full 15-minute round.", icon: "✓" },
] as const;

export type DodgeTeapotsBadgeId = (typeof DODGE_TEAPOTS_BADGES)[number]["id"];
