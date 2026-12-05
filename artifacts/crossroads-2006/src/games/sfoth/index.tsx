import Engine from '@/game/CrossroadsGame';
import type { ComponentProps } from 'react';

/** Sword Fight on the Heights IV entry point. SFOTH's world mechanics live in this folder (world.ts). */
export default function SfothGame(props: Omit<ComponentProps<typeof Engine>, 'gameId'>) {
  return <Engine {...props} gameId="sfoth" />;
}
