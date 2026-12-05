import Engine from '@/game/CrossroadsGame';
import type { ComponentProps } from 'react';

/** Crossroads entry point. Game-specific rules and content for Crossroads belong in this folder. */
export default function CrossroadsGame(props: Omit<ComponentProps<typeof Engine>, 'gameId'>) {
  return <Engine {...props} gameId="crossroads" />;
}
