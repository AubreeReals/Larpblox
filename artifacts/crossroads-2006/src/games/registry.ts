import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LarpbloxGameId } from '@/game/toolMeta';

/**
 * One entry per game. To add a new game: create `src/games/<your-game>/index.tsx` (copy an existing one),
 * add its id to LarpbloxGameId in game/toolMeta.ts, and register it here. Each game is its own lazily
 * loaded entry, so a game's rules never ship to players who are not in that game.
 */
export interface GameModule { default: ComponentType<any> }
export const GAME_ENTRIES: Record<LarpbloxGameId, LazyExoticComponent<ComponentType<any>>> = {
  crossroads: lazy(() => import('./crossroads') as Promise<GameModule>),
  'rocket-arena': lazy(() => import('./rocket-arena') as Promise<GameModule>),
  sfoth: lazy(() => import('./sfoth') as Promise<GameModule>),
  'dodge-teapots': lazy(() => import('./dodge-teapots') as Promise<GameModule>),
};
