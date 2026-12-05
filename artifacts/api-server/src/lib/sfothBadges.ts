/**
 * Single source of truth for Sword Fight on the Heights IV badges (game id "sfoth").
 * Each badge pays 10 Larpbux. Icons are drawn by the client from the badge id (polygon art, no emoji).
 */
export const SFOTH_BADGES: ReadonlyArray<{ id: string; name: string; description: string; icon: string }> = [
  { id: "first-blood", name: "First Blood", description: "Knock out your first player or bot in Sword Fight on the Heights IV.", icon: "first-blood" },
  { id: "five-kos", name: "Five Alive", description: "Reach 5 total knockouts.", icon: "five-kos" },
  { id: "twenty-kos", name: "Twenty Strong", description: "Reach 20 total knockouts.", icon: "twenty-kos" },
  { id: "hundred-kos", name: "No Limit to the Larp", description: "Reach 100 total knockouts. Unlocks the Sword Wings back accessory.", icon: "hundred-kos" },
  { id: "triple-threat", name: "Triple Threat", description: "Knock out 3 opponents in a single life.", icon: "triple-threat" },
  { id: "untouchable", name: "Untouchable", description: "Knock out 10 opponents in a single life.", icon: "untouchable" },
  { id: "ghost-master", name: "Ghostwalker's Haunt", description: "Knock someone out with the Ghostwalker.", icon: "ghost-master" },
  { id: "venom-master", name: "Venom in the Veins", description: "Knock someone out with the Venomshank.", icon: "venom-master" },
  { id: "wind-master", name: "Blown Away", description: "Knock someone out with the Windforce.", icon: "wind-master" },
  { id: "fire-master", name: "Playing with Fire", description: "Knock someone out with the Firebrand.", icon: "fire-master" },
  { id: "light-master", name: "Let There Be Light", description: "Knock someone out with the Illumina.", icon: "light-master" },
  { id: "dark-master", name: "Heart of Darkness", description: "Knock someone out with the Darkheart.", icon: "dark-master" },
  { id: "frost-master", name: "Cold as Ice", description: "Freeze someone solid with the Ice Dagger and finish them off.", icon: "frost-master" },
  { id: "armed-and-dangerous", name: "Armed and Dangerous", description: "Pick up 3 different legendary swords in a single life.", icon: "armed-and-dangerous" },
  { id: "battle-ready", name: "Battle Ready", description: "Claim Battle Armor.", icon: "battle-ready" },
  { id: "safe-and-sound", name: "Safe and Sound", description: "Use the Touchstone to teleport to the SafePlate.", icon: "safe-and-sound" },
  { id: "heights-reached", name: "The Heights", description: "Reach the secret badge plate high above the western tower.", icon: "heights-reached" },
  { id: "star-slayer", name: "Star Slayer", description: "Knock out a 5-star bot.", icon: "star-slayer" },
  { id: "shedletsky-slain", name: "Get to the Point", description: "Defeat the 6-star Shedletsky bot. Unlocks the SFOTH Top Hat.", icon: "shedletsky-slain" },
  { id: "shadow-strike", name: "Shadow Strike", description: "Knock someone out while cloaked by the ShadowSphere.", icon: "shadow-strike" },
];
