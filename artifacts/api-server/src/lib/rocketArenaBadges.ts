/**
 * Single source of truth for Rocket Arena badges. Used by the game server (awarding) and the
 * portal API (catalog, rarity, profile display) so names and rules can never drift apart.
 */
export const ROCKET_ARENA_BADGES = [
  { id: "arena-first-ko", name: "First Blood", description: "Score your first knockout in Rocket Arena.", icon: "🎯" },
  { id: "first-rocket-ko", name: "Rocket Rookie", description: "Score a knockout with the Rocket Launcher or Multi-Launcher.", icon: "🚀" },
  { id: "arena-builder", name: "Field Engineer", description: "Build a Trowel wall in Rocket Arena.", icon: "🧱" },
  { id: "demolition-crew", name: "Wrecking Crew", description: "Detonate a rocket in the destructible arena.", icon: "🧨" },
  { id: "arena-timebomb", name: "Ticking Away", description: "Score a knockout with the Time Bomb.", icon: "💣" },
  { id: "multi-blast", name: "Cluster Bomber", description: "Score a knockout with the Multi-Launcher.", icon: "💥" },
  { id: "multi-five", name: "Multi Mayhem", description: "Score five knockouts with the Multi-Launcher in one visit.", icon: "🌋" },
  { id: "arena-streak", name: "Unstoppable", description: "Score three knockouts in a row without being knocked out.", icon: "🔥" },
  { id: "rocket-ten", name: "Rocket Veteran", description: "Earn ten knockouts in a single visit to Rocket Arena.", icon: "🏆" },
  { id: "arena-survivor", name: "Hold the Line", description: "Stay alive in Rocket Arena for two minutes.", icon: "🛡️" },
  { id: "boots-airtime", name: "Jet Pilot", description: "Fly with the Rocket Boots high above the tallest towers.", icon: "🛩️" },
  { id: "air-to-ground", name: "Skyfall", description: "Score a knockout while flying high above the arena.", icon: "☁️" },
] as const;

export type RocketArenaBadgeId = (typeof ROCKET_ARENA_BADGES)[number]["id"];

/** Height (studs) that counts as "high above the arena": the tallest towers top out near y 83. */
export const ROCKET_ARENA_SKY_Y = 100;
