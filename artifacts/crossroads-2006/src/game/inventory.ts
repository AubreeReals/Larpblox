import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOADOUTS, type LarpbloxGameId } from './toolMeta';

/**
 * Roblox-style tool inventory.
 *
 *  - The hotbar ("toolbar") has NO empty slots: every tool the player is carrying is a slot,
 *    so gaining a tool literally adds a slot and losing one removes it. Maximum 10 (keys 1-9, 0).
 *  - Anything beyond that (or anything the player stows) lives in the backpack, which opens with
 *    the ` key. Tools can be moved between the backpack and the hotbar.
 */
export const MAX_HOTBAR_SLOTS = 10;

export interface ToolInventory {
  hotbar: readonly string[];
  backpack: readonly string[];
}

export const createInventory = (tools: readonly string[]): ToolInventory => ({
  hotbar: tools.slice(0, MAX_HOTBAR_SLOTS),
  backpack: tools.slice(MAX_HOTBAR_SLOTS),
});

const has = (inv: ToolInventory, tool: string) => inv.hotbar.includes(tool) || inv.backpack.includes(tool);

export function giveTool(inv: ToolInventory, tool: string): ToolInventory {
  if (has(inv, tool)) return inv;
  return inv.hotbar.length < MAX_HOTBAR_SLOTS
    ? { hotbar: [...inv.hotbar, tool], backpack: inv.backpack }
    : { hotbar: inv.hotbar, backpack: [...inv.backpack, tool] };
}

export function removeTool(inv: ToolInventory, tool: string): ToolInventory {
  if (!has(inv, tool)) return inv;
  return { hotbar: inv.hotbar.filter(item => item !== tool), backpack: inv.backpack.filter(item => item !== tool) };
}

/** Move a tool onto the hotbar (optionally at a position). Returns the same object if the hotbar is full. */
export function moveToHotbar(inv: ToolInventory, tool: string, index?: number): ToolInventory {
  if (inv.hotbar.includes(tool)) {
    if (index === undefined) return inv;
    return reorderHotbar(inv, inv.hotbar.indexOf(tool), index);
  }
  if (!inv.backpack.includes(tool) || inv.hotbar.length >= MAX_HOTBAR_SLOTS) return inv;
  const hotbar = [...inv.hotbar];
  hotbar.splice(index === undefined ? hotbar.length : Math.max(0, Math.min(hotbar.length, index)), 0, tool);
  return { hotbar, backpack: inv.backpack.filter(item => item !== tool) };
}

export function moveToBackpack(inv: ToolInventory, tool: string): ToolInventory {
  if (!inv.hotbar.includes(tool)) return inv;
  return { hotbar: inv.hotbar.filter(item => item !== tool), backpack: [...inv.backpack, tool] };
}

export function reorderHotbar(inv: ToolInventory, from: number, to: number): ToolInventory {
  if (from === to || from < 0 || from >= inv.hotbar.length) return inv;
  const hotbar = [...inv.hotbar];
  const [moved] = hotbar.splice(from, 1);
  hotbar.splice(Math.max(0, Math.min(hotbar.length, to)), 0, moved!);
  return { hotbar, backpack: inv.backpack };
}

/** Games and private-server scripts can drive the inventory with a window event:
 *  window.dispatchEvent(new CustomEvent('larpblox:tool', { detail: { action: 'give' | 'take', tool: 'ClassicSword' } })) */
export interface ToolEventDetail { action: 'give' | 'take'; tool: string }

export function useToolInventory(gameId: LarpbloxGameId) {
  const [inventory, setInventory] = useState<ToolInventory>(() => createInventory(DEFAULT_LOADOUTS[gameId]));

  useEffect(() => {
    setInventory(createInventory(DEFAULT_LOADOUTS[gameId]));
  }, [gameId]);

  useEffect(() => {
    const onToolEvent = (event: Event) => {
      const detail = (event as CustomEvent<ToolEventDetail>).detail;
      if (!detail || typeof detail.tool !== 'string') return;
      setInventory(current => detail.action === 'take' ? removeTool(current, detail.tool) : giveTool(current, detail.tool));
    };
    window.addEventListener('larpblox:tool', onToolEvent);
    return () => window.removeEventListener('larpblox:tool', onToolEvent);
  }, []);

  const give = useCallback((tool: string) => setInventory(current => giveTool(current, tool)), []);
  const take = useCallback((tool: string) => setInventory(current => removeTool(current, tool)), []);
  const toHotbar = useCallback((tool: string, index?: number) => setInventory(current => moveToHotbar(current, tool, index)), []);
  const toBackpack = useCallback((tool: string) => setInventory(current => moveToBackpack(current, tool)), []);
  const reorder = useCallback((from: number, to: number) => setInventory(current => reorderHotbar(current, from, to)), []);

  return useMemo(() => ({ inventory, give, take, toHotbar, toBackpack, reorder }), [inventory, give, take, toHotbar, toBackpack, reorder]);
}
