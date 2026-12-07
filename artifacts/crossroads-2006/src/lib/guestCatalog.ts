import {
  CATALOG_ITEM_BY_ID,
  DEFAULT_EQUIPPED_CATALOG_ITEMS,
  DEFAULT_OWNED_CATALOG_ITEMS,
  type CatalogSlot,
} from '@workspace/catalog/items';

export type GuestCatalogState = {
  currency: number;
  ownedItems: string[];
  equipped: Partial<Record<CatalogSlot, string | string[] | null>>;
  accessoryColors: Record<string, string>;
};

export const GUEST_CATALOG_STORAGE_KEY = 'larpblox:guest-catalog:v1';

export function createGuestCatalogState(): GuestCatalogState {
  return {
    currency: 0,
    ownedItems: [...DEFAULT_OWNED_CATALOG_ITEMS],
    equipped: { ...DEFAULT_EQUIPPED_CATALOG_ITEMS },
    accessoryColors: {},
  };
}

export function loadGuestCatalogState(): GuestCatalogState {
  try {
    const stored = window.localStorage.getItem(GUEST_CATALOG_STORAGE_KEY);
    if (!stored) return createGuestCatalogState();
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object') return createGuestCatalogState();
    const saved = value as Partial<GuestCatalogState>;
    const ownedItems = Array.isArray(saved.ownedItems)
      ? [...new Set(saved.ownedItems.filter((id): id is string => typeof id === 'string' && CATALOG_ITEM_BY_ID.has(id)))]
      : DEFAULT_OWNED_CATALOG_ITEMS;
    const owned = new Set(ownedItems);
    const equipped = { ...DEFAULT_EQUIPPED_CATALOG_ITEMS, ...(saved.equipped && typeof saved.equipped === 'object' ? saved.equipped : {}) };
    for (const [slot, value] of Object.entries(equipped)) {
      if (Array.isArray(value)) equipped[slot as CatalogSlot] = value.filter((id): id is string => typeof id === 'string' && owned.has(id) && CATALOG_ITEM_BY_ID.get(id)?.slot === slot);
      else if (typeof value === 'string' && (!owned.has(value) || CATALOG_ITEM_BY_ID.get(value)?.slot !== slot)) equipped[slot as CatalogSlot] = null;
    }
    const accessoryColors = saved.accessoryColors && typeof saved.accessoryColors === 'object'
      ? Object.fromEntries(Object.entries(saved.accessoryColors).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && /^#[0-9a-f]{6}$/i.test(entry[1])))
      : {};
    return { currency: 0, ownedItems, equipped, accessoryColors };
  } catch {
    return createGuestCatalogState();
  }
}

export function saveGuestCatalogState(state: GuestCatalogState): void {
  window.localStorage.setItem(GUEST_CATALOG_STORAGE_KEY, JSON.stringify({ ...state, currency: 0 }));
}
