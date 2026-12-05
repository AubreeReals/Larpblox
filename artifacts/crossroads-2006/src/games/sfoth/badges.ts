/** Client copy of the SFOTH badge list (kept in sync with api-server/src/lib/sfothBadges.ts). Icons are drawn from `art`. */
export interface SfothBadgeDef { id: string; name: string; description: string; icon: string; art: string }
const badge = (id: string, name: string, description: string): SfothBadgeDef => ({ id, name, description, icon: '', art: id });
export const SFOTH_BADGE_DEFS: SfothBadgeDef[] = [
  badge('first-blood', 'First Blood', 'Knock out your first player or bot in Sword Fight on the Heights IV.'),
  badge('five-kos', 'Five Alive', 'Reach 5 total knockouts.'),
  badge('twenty-kos', 'Twenty Strong', 'Reach 20 total knockouts.'),
  badge('hundred-kos', 'No Limit to the Larp', 'Reach 100 total knockouts. Unlocks the Sword Wings back accessory.'),
  badge('triple-threat', 'Triple Threat', 'Knock out 3 opponents in a single life.'),
  badge('untouchable', 'Untouchable', 'Knock out 10 opponents in a single life.'),
  badge('ghost-master', "Ghostwalker's Haunt", 'Knock someone out with the Ghostwalker.'),
  badge('venom-master', 'Venom in the Veins', 'Knock someone out with the Venomshank.'),
  badge('wind-master', 'Blown Away', 'Knock someone out with the Windforce.'),
  badge('fire-master', 'Playing with Fire', 'Knock someone out with the Firebrand.'),
  badge('light-master', 'Let There Be Light', 'Knock someone out with the Illumina.'),
  badge('dark-master', 'Heart of Darkness', 'Knock someone out with the Darkheart.'),
  badge('frost-master', 'Cold as Ice', 'Freeze someone solid with the Ice Dagger and finish them off.'),
  badge('armed-and-dangerous', 'Armed and Dangerous', 'Pick up 3 different legendary swords in a single life.'),
  badge('battle-ready', 'Battle Ready', 'Claim Battle Armor.'),
  badge('safe-and-sound', 'Safe and Sound', 'Use the Touchstone to teleport to the SafePlate.'),
  badge('heights-reached', 'The Heights', 'Reach the secret badge plate high above the western tower.'),
  badge('star-slayer', 'Star Slayer', 'Knock out a 5-star bot.'),
  badge('shedletsky-slain', 'Get to the Point', 'Defeat the 6-star Shedletsky bot. Unlocks the SFOTH Top Hat.'),
  badge('shadow-strike', 'Shadow Strike', 'Knock someone out while cloaked by the ShadowSphere.'),
];
/** Extra reward text shown on a badge's own page. */
export const SFOTH_BADGE_REWARDS: Record<string, string> = {
  'hundred-kos': '10 Larpbux and the Sword Wings back accessory',
  'shedletsky-slain': '10 Larpbux and the SFOTH Top Hat',
};
export const SFOTH_ALL_BADGES_REWARD = 'Earn every SFOTH badge to unlock the Illumina Hair.';
