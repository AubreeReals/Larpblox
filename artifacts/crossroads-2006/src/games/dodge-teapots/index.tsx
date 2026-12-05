import Engine from '@/game/CrossroadsGame';
import type { ComponentProps } from 'react';

/** Teapots uses the shared movement and multiplayer engine, without combat tools. */
export default function DodgeTeapotsGame(props: Omit<ComponentProps<typeof Engine>, 'gameId'>) {
  return <Engine {...props} gameId="dodge-teapots" />;
}
