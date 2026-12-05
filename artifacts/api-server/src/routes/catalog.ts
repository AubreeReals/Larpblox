import { Router, type IRouter } from "express";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db, playerProfilesTable, usersTable } from "@workspace/db";
import { CATALOG_ITEM_BY_ID, DEFAULT_EQUIPPED_CATALOG_ITEMS, DEFAULT_OWNED_CATALOG_ITEMS } from "@workspace/catalog/items";
import type { CatalogSlot } from "@workspace/catalog/items";

const router: IRouter = Router();
const slotSchema = z.enum(["head", "face", "shirt", "tshirt", "pants", "hat", "hair", "front", "back", "waist", "shoulder", "death", "emote", "pack", "icon"]);
const idSchema = z.string().min(1).max(90).regex(/^[a-z0-9-]+$/);
const equipSchema = z.object({ slot: slotSchema, itemId: idSchema.nullable(), action: z.enum(["equip", "unequip"]).optional() });
const purchaseSchema = z.object({ itemId: idSchema });
const colorSchema = z.object({ itemId: idSchema, color: z.string().regex(/^#[0-9a-f]{6}$/i) });

function defaultAppearance() {
  return { femaleBody: false, headColor: "#F5CD30", torsoColor: "#0D69AC", leftArmColor: "#F5CD30", rightArmColor: "#F5CD30", leftLegColor: "#287F47", rightLegColor: "#287F47" };
}

const MULTI_SLOT_LIMITS: Partial<Record<CatalogSlot, number>> = { hat: 3, hair: 3, front: 2, back: 2, waist: 2, shoulder: 2, emote: 8 };
const MULTI_SLOTS = new Set<CatalogSlot>(["hat", "hair", "front", "back", "waist", "shoulder", "emote"]);
type EquippedJson = Record<string, string | string[] | null>;

function normalizeEquipped(raw: unknown, owned: Set<string>): EquippedJson {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const normalized = { ...DEFAULT_EQUIPPED_CATALOG_ITEMS } as EquippedJson;
  for (const slot of ["head", "face", "shirt", "tshirt", "pants", "hat", "hair", "front", "back", "waist", "shoulder", "death", "emote", "pack", "icon"] as CatalogSlot[]) {
    const value = input[slot];
    if (MULTI_SLOTS.has(slot)) {
      const candidates = Array.isArray(value) ? value : typeof value === "string" ? [value] : Array.isArray(normalized[slot]) ? normalized[slot] as string[] : [];
      const valid = [...new Set(candidates.filter((id): id is string => typeof id === "string" && owned.has(id) && CATALOG_ITEM_BY_ID.get(id)?.slot === slot))];
      normalized[slot] = valid.slice(0, MULTI_SLOT_LIMITS[slot] ?? 1);
    } else {
      const id = typeof value === "string" ? value : value === null ? (slot === "head" ? "head-pill" : null) : typeof normalized[slot] === "string" ? normalized[slot] as string : null;
      normalized[slot] = id && owned.has(id) && CATALOG_ITEM_BY_ID.get(id)?.slot === slot ? id : null;
    }
  }
  return normalized;
}

async function ensureCatalogProfile(user: Express.User) {
  await db.insert(playerProfilesTable).values({
    userId: user.id,
    displayName: user.firstName ?? user.username ?? "Player",
    ...defaultAppearance(),
  }).onConflictDoNothing();
  const [profile] = await db.select().from(playerProfilesTable).where(eq(playerProfilesTable.userId, user.id)).limit(1);
  if (!profile) throw new Error("The catalog profile could not be loaded.");
  const owned = Array.isArray(profile.catalogOwnedItems) ? profile.catalogOwnedItems : [];
  const seeded = [...new Set([...owned, ...DEFAULT_OWNED_CATALOG_ITEMS])].filter(id => CATALOG_ITEM_BY_ID.has(id));
  const ownedSet = new Set(seeded);
  const equipped = normalizeEquipped(profile.catalogEquipped, ownedSet);
  const colors = profile.catalogAccessoryColors && typeof profile.catalogAccessoryColors === "object" ? profile.catalogAccessoryColors : {};
  if (seeded.length !== owned.length || !profile.catalogEquipped || JSON.stringify(profile.catalogEquipped) !== JSON.stringify(equipped) || !profile.catalogAccessoryColors) {
    await db.update(playerProfilesTable).set({ catalogOwnedItems: seeded, catalogEquipped: equipped, catalogAccessoryColors: colors, updatedAt: new Date() }).where(eq(playerProfilesTable.userId, user.id));
  }
  return { ...profile, catalogOwnedItems: seeded, catalogEquipped: equipped, catalogAccessoryColors: colors };
}

function state(profile: Awaited<ReturnType<typeof ensureCatalogProfile>>) {
  const validOwned = [...new Set(profile.catalogOwnedItems)].filter((id) => CATALOG_ITEM_BY_ID.has(id));
  const owned = new Set(validOwned);
  const equipped = normalizeEquipped(profile.catalogEquipped, owned);
  return { currency: Math.max(0, profile.crossroadsCurrency ?? 0), ownedItems: validOwned, equipped, accessoryColors: profile.catalogAccessoryColors ?? {} };
}

async function currentState(user: Express.User) {
  return state(await ensureCatalogProfile(user));
}

router.get("/catalog/profile-icon/:username", async (req, res): Promise<void> => {
  const username = String(req.params.username ?? "").trim().slice(0, 64);
  if (!username) { res.status(400).json({ error: "A username is required." }); return; }
  const [account] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(sql`lower(${usersTable.username}) = lower(${username})`).limit(1);
  if (!account) { res.json({ iconId: "icon-player-avatar" }); return; }
  const [profile] = await db.select({ equipped: playerProfilesTable.catalogEquipped, owned: playerProfilesTable.catalogOwnedItems })
    .from(playerProfilesTable).where(eq(playerProfilesTable.userId, account.id)).limit(1);
  const rawId = profile?.equipped && typeof profile.equipped === "object" ? (profile.equipped as Record<string, unknown>).icon : null;
  const item = typeof rawId === "string" ? CATALOG_ITEM_BY_ID.get(rawId) : undefined;
  const owned = [...(profile?.owned ?? []), ...DEFAULT_OWNED_CATALOG_ITEMS];
  res.json({ iconId: item?.slot === "icon" && owned.includes(item.id) ? item.id : "icon-player-avatar" });
});

router.get("/catalog/avatar/:username", async (req, res): Promise<void> => {
  const username = String(req.params.username ?? "").trim().slice(0, 64);
  if (!username) { res.status(400).json({ error: "A username is required." }); return; }
  const [account] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(sql`lower(${usersTable.username}) = lower(${username})`).limit(1);
  const [profile] = account
    ? await db.select().from(playerProfilesTable).where(eq(playerProfilesTable.userId, account.id)).limit(1)
    : [undefined];
  const ownedItems = [...new Set([...(profile?.catalogOwnedItems ?? []), ...DEFAULT_OWNED_CATALOG_ITEMS])]
    .filter((id) => CATALOG_ITEM_BY_ID.has(id));
  const owned = new Set(ownedItems);
  const equipped = normalizeEquipped(profile?.catalogEquipped, owned);
  const rawIconId = equipped.icon;
  const iconItem = typeof rawIconId === "string" ? CATALOG_ITEM_BY_ID.get(rawIconId) : undefined;
  const appearance = {
    femaleBody: profile?.femaleBody ?? false,
    headColor: profile?.headColor ?? defaultAppearance().headColor,
    torsoColor: profile?.torsoColor ?? defaultAppearance().torsoColor,
    leftArmColor: profile?.leftArmColor ?? defaultAppearance().leftArmColor,
    rightArmColor: profile?.rightArmColor ?? defaultAppearance().rightArmColor,
    leftLegColor: profile?.leftLegColor ?? defaultAppearance().leftLegColor,
    rightLegColor: profile?.rightLegColor ?? defaultAppearance().rightLegColor,
  };
  res.json({
    iconId: iconItem?.slot === "icon" && owned.has(iconItem.id) ? iconItem.id : "icon-player-avatar",
    appearance,
    look: {
      equipped,
      accessoryColors: profile?.catalogAccessoryColors && typeof profile.catalogAccessoryColors === "object" ? profile.catalogAccessoryColors : {},
      ownedItems,
    },
  });
});

router.get("/catalog/diagnostics", (_req, res): void => {
  const expectedIds = ["head-pill", "head-sphere", "headless-head", "head-big", "head-peabrain", "head-rhombid", "hat-nurse", "hat-cat-ears", "hat-apple", "hat-hunter-snow-cap", "hat-chessboard", "hat-winter-cap", "hat-propeller", "hat-teapot", "back-angel-wings", "back-flandre-wings", "back-double-shotgun", "back-royal-cape", "back-skateboard", "back-grey-block", "back-mini-me", "death-ragdoll", "death-fade-out", "death-explosion", "death-solidification", "death-ascension", "death-minecraft"] ;
  res.json({
    catalogItemCount: CATALOG_ITEM_BY_ID.size,
    requiredUpdate16Ids: Object.fromEntries(expectedIds.map((id) => [id, CATALOG_ITEM_BY_ID.has(id)])),
    buildMode: process.env.NODE_ENV ?? "unknown",
    checkedAt: new Date().toISOString(),
  });
});

router.get("/catalog/state", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to use the Catalog." }); return; }
  res.json(await currentState(req.user));
});

router.post("/catalog/purchase", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to buy catalog items." }); return; }
  const parsed = purchaseSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose a valid catalog item." }); return; }
  const item = CATALOG_ITEM_BY_ID.get(parsed.data.itemId);
  if (!item) { console.error("[catalog] Unknown purchase item ID", { requestedItemId: parsed.data.itemId, catalogItemCount: CATALOG_ITEM_BY_ID.size }); res.status(404).json({ error: `Catalog item \"${parsed.data.itemId}\" is not registered in the running API catalog.`, requestedItemId: parsed.data.itemId, catalogItemCount: CATALOG_ITEM_BY_ID.size, hint: "Open /api/catalog/diagnostics. If the expected item is false, rebuild and restart @workspace/api-server; if every expected item is true, reload Catalog and retry." }); return; }
  if (item.rewardOnly) { res.status(403).json({ error: "This item is unlocked by defeating Herobrine in Crossroads." }); return; }
  try {
    // Legacy accounts may predate Catalog: provision and seed their profile first.
    await ensureCatalogProfile(req.user);
    await db.transaction(async (tx) => {
      const [profile] = await tx.select({ currency: playerProfilesTable.crossroadsCurrency, owned: playerProfilesTable.catalogOwnedItems }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id)).for("update").limit(1);
      if (!profile) throw new Error("PROFILE_MISSING");
      const owned = [...new Set([...(profile.owned ?? []), ...DEFAULT_OWNED_CATALOG_ITEMS])];
      if (owned.includes(item.id)) throw new Error("ALREADY_OWNED");
      const balance = Math.max(0, profile.currency ?? 0);
      if (balance < item.price) throw new Error("INSUFFICIENT_FUNDS");
      await tx.update(playerProfilesTable).set({ crossroadsCurrency: balance - item.price, catalogOwnedItems: [...owned, item.id], updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PURCHASE_FAILED";
    if (message === "ALREADY_OWNED") { res.status(409).json({ error: "You already own this item." }); return; }
    if (message === "INSUFFICIENT_FUNDS") { res.status(409).json({ error: "You don't have enough Larpbux for this item." }); return; }
    if (message === "PROFILE_MISSING") { res.status(404).json({ error: "Your profile could not be found." }); return; }
    throw error;
  }
  res.json({ ...(await currentState(req.user)), purchasedItemId: item.id });
});

router.post("/catalog/equip", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to customize your character." }); return; }
  const parsed = equipSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose a valid item slot." }); return; }
  const { slot, itemId, action } = parsed.data;
  const profile = await ensureCatalogProfile(req.user);
  const owned = new Set(profile.catalogOwnedItems);
  const current = normalizeEquipped(profile.catalogEquipped, owned);
  if (itemId) {
    const item = CATALOG_ITEM_BY_ID.get(itemId);
    if (!item || item.slot !== slot) { res.status(400).json({ error: "That item cannot be equipped in this slot." }); return; }
    if (!owned.has(itemId)) { res.status(403).json({ error: "Buy this item before equipping it." }); return; }
  }
  const equipped: EquippedJson = { ...current };
  if (MULTI_SLOTS.has(slot)) {
    const ids = Array.isArray(current[slot]) ? [...current[slot] as string[]] : typeof current[slot] === "string" ? [current[slot] as string] : [];
    if (action === "unequip" && itemId) {
      equipped[slot] = ids.filter(id => id !== itemId);
    } else if (action === "equip" && itemId) {
      if (!ids.includes(itemId)) {
        const limit = MULTI_SLOT_LIMITS[slot] ?? 1;
        if (ids.length >= limit) { res.status(409).json({ error: `You can equip up to ${limit} ${slot} items at once.` }); return; }
        ids.push(itemId);
      }
      equipped[slot] = ids;
    } else if (itemId === null) {
      equipped[slot] = [];
    } else {
      const limit = MULTI_SLOT_LIMITS[slot] ?? 1;
      if (!ids.includes(itemId)) {
        if (ids.length >= limit) { res.status(409).json({ error: `You can equip up to ${limit} ${slot} items at once.` }); return; }
        ids.push(itemId);
      }
      equipped[slot] = ids;
    }
  } else {
    if (action === "unequip") {
      if (current[slot] === itemId || itemId === null) equipped[slot] = null;
    } else equipped[slot] = itemId;
  }
  await db.update(playerProfilesTable).set({ catalogEquipped: equipped, updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
  res.json(await currentState(req.user));
});

router.post("/catalog/accessory-color", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to recolor accessories." }); return; }
  const parsed = colorSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose a valid accessory color." }); return; }
  const item = CATALOG_ITEM_BY_ID.get(parsed.data.itemId);
  const profile = await ensureCatalogProfile(req.user);
  if (!item || !item.customizable) { res.status(400).json({ error: "This accessory does not support custom colors." }); return; }
  if (!profile.catalogOwnedItems.includes(item.id)) { res.status(403).json({ error: "You must own this accessory before recoloring it." }); return; }
  const colorKey = item.customizable === "inner" ? `${item.id}:inner` : item.id;
  const accessoryColors = { ...(profile.catalogAccessoryColors ?? {}), [colorKey]: parsed.data.color.toUpperCase() };
  await db.update(playerProfilesTable).set({ catalogAccessoryColors: accessoryColors, updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
  res.json(await currentState(req.user));
});

export default router;
