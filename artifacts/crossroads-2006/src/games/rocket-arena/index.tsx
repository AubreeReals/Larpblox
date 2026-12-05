import Engine from '@/game/CrossroadsGame';
import type { ComponentProps } from 'react';

/** Rocket Arena entry point. Rocket Arena rules (lava, badges, loadout) live in this folder. */
export default function RocketArenaGame(props: Omit<ComponentProps<typeof Engine>, 'gameId'>) {
  return <Engine {...props} gameId="rocket-arena" />;
}
