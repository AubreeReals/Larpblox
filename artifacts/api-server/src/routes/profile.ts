import {
  GetPlayerProfileResponse,
  UpdatePlayerProfileBody,
  UpdatePlayerProfileResponse,
} from "@workspace/api-zod";
import { db, playerProfilesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { Router, type IRouter } from "express";

const router: IRouter = Router();

// The theme list is enforced here too, so a stale generated schema can never reject a valid theme (Update 1.8 added Christmas).
const themeSchema = z.enum(["light", "dark", "halloween", "christmas"]);
const UpdateProfileBody = UpdatePlayerProfileBody.extend({ theme: themeSchema });
const GetProfileResponse = GetPlayerProfileResponse.extend({ theme: themeSchema });
const UpdateProfileResponse = UpdatePlayerProfileResponse.extend({ theme: themeSchema });

/**
 * Seasonal themes (Update 1.8). Each one is free until its end date, and can be bought for good afterwards.
 * Purchases are stored in the profile's existing catalogAccessoryColors JSON under "theme-owned:<theme>", so no
 * database migration is needed.
 */
const SEASONAL_THEME_PRICE = 300;
const SEASONAL_THEMES: Record<string, { label: string; freeUntil: number }> = {
  halloween: { label: "Halloween", freeUntil: Date.UTC(2026, 11, 1, 5) }, // free through November 30, 2026
  christmas: { label: "Christmas", freeUntil: Date.UTC(2027, 0, 2, 5) }, // free through January 1, 2027
};
const ownedThemeKey = (theme: string) => `theme-owned:${theme}`;
function themeIsOwned(colors: unknown, theme: string): boolean {
  return !!colors && typeof colors === "object" && (colors as Record<string, unknown>)[ownedThemeKey(theme)] === "1";
}
/** Light and Dark are always allowed; a seasonal theme needs to be inside its free window or bought. */
function themeIsAllowed(theme: string, colors: unknown, now = Date.now()): boolean {
  const seasonal = SEASONAL_THEMES[theme];
  if (!seasonal) return theme === "light" || theme === "dark";
  return now < seasonal.freeUntil || themeIsOwned(colors, theme);
}

const defaultAppearance = {
  femaleBody: false,
  headColor: "#F5CD30",
  torsoColor: "#0D69AC",
  leftArmColor: "#F5CD30",
  rightArmColor: "#F5CD30",
  leftLegColor: "#287F47",
  rightLegColor: "#287F47",
};

async function findOrCreateProfile(user: Express.User) {
  await db
    .insert(playerProfilesTable)
    .values({
      userId: user.id,
      displayName: user.firstName ?? user.username ?? "Player",
      ...defaultAppearance,
    })
    .onConflictDoNothing();

  const [profile] = await db
    .select()
    .from(playerProfilesTable)
    .where(eq(playerProfilesTable.userId, user.id));
  if (!profile) throw new Error("Unable to load player profile.");
  return {
    username: user.username,
    displayName: profile.displayName,
    appearance: {
      femaleBody: profile.femaleBody,
      headColor: profile.headColor,
      torsoColor: profile.torsoColor,
      leftArmColor: profile.leftArmColor,
      rightArmColor: profile.rightArmColor,
      leftLegColor: profile.leftLegColor,
      rightLegColor: profile.rightLegColor,
    },
    maxFramerate: profile.maxFramerate,
    pronouns: profile.pronouns,
    theme: themeIsAllowed(profile.theme, profile.catalogAccessoryColors) ? profile.theme : "light",
    bio: profile.bio,
    bannerPath: profile.bannerPath,
    backgroundPath: profile.backgroundPath,
    deathSoundPath: profile.deathSoundPath,
    deathSoundDuration: profile.deathSoundDuration,
    deathEffect: profile.deathEffect === "collapse" ? "collapse" : "bricks",
    crossroadsCurrency: profile.crossroadsCurrency ?? 0,
    crossroadsBadges: Array.isArray(profile.crossroadsBadges) ? profile.crossroadsBadges : [],
  };
}

router.get("/profile", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to load a saved profile." });
    return;
  }
  res.json(GetProfileResponse.parse(await findOrCreateProfile(req.user)));
});

router.patch("/profile", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to customize your player." });
    return;
  }
  const parsed = UpdateProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a display name and valid body colors." });
    return;
  }
  {
    const [current] = await db.select({ colors: playerProfilesTable.catalogAccessoryColors }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id));
    if (!themeIsAllowed(parsed.data.theme, current?.colors)) {
      res.status(403).json({ error: `The ${SEASONAL_THEMES[parsed.data.theme]?.label ?? "selected"} theme is no longer free. Buy it for ${SEASONAL_THEME_PRICE} L$ in Settings first.` });
      return;
    }
  }
  const displayName = parsed.data.displayName.trim();
  if (!displayName) {
    res.status(400).json({ error: "Display name cannot be empty." });
    return;
  }
  const appearance = parsed.data.appearance;
  const { bannerPath, backgroundPath, deathSoundPath, deathSoundDuration } =
    parsed.data;
  const deathEffect = parsed.data.deathEffect;
  const ownedPrefix = `/objects/uploads/${encodeURIComponent(req.user.id)}/`;
  const mediaPaths = [bannerPath, backgroundPath, deathSoundPath];
  if (mediaPaths.some((path) => path !== null && !path.startsWith(ownedPrefix))) {
    res.status(400).json({ error: "Profile media must belong to this account." });
    return;
  }
  if (
    (deathSoundPath === null && deathSoundDuration !== null) ||
    (deathSoundPath !== null &&
      (deathSoundDuration === null ||
        !Number.isFinite(deathSoundDuration) ||
        deathSoundDuration < 0 ||
        deathSoundDuration >= 4))
  ) {
    res.status(400).json({ error: "Death audio must be shorter than 4 seconds." });
    return;
  }
  await db
    .insert(playerProfilesTable)
    .values({
      userId: req.user.id,
      displayName,
      ...appearance,
      pronouns: parsed.data.pronouns.trim(),
      theme: parsed.data.theme,
      maxFramerate: parsed.data.maxFramerate,
      bio: parsed.data.bio.trim(),
      bannerPath,
      backgroundPath,
      deathSoundPath,
      deathSoundDuration,
      deathEffect,
    })
    .onConflictDoUpdate({
      target: playerProfilesTable.userId,
      set: {
        displayName,
        ...appearance,
        pronouns: parsed.data.pronouns.trim(),
        theme: parsed.data.theme,
        maxFramerate: parsed.data.maxFramerate,
        bio: parsed.data.bio.trim(),
        bannerPath,
        backgroundPath,
        deathSoundPath,
        deathSoundDuration,
        deathEffect,
        updatedAt: new Date(),
      },
    });
  const updatedProfile = await findOrCreateProfile(req.user);
  res.json(
    UpdateProfileResponse.parse({
      username: req.user.username,
      displayName,
      appearance,
      pronouns: parsed.data.pronouns.trim(),
      theme: parsed.data.theme,
      maxFramerate: parsed.data.maxFramerate,
      bio: parsed.data.bio.trim(),
      bannerPath,
      backgroundPath,
      deathSoundPath,
      deathSoundDuration,
      deathEffect,
      crossroadsCurrency: updatedProfile.crossroadsCurrency,
      crossroadsBadges: updatedProfile.crossroadsBadges,
    }),
  );
});

router.get("/profile/themes", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to see your themes." }); return; }
  await findOrCreateProfile(req.user);
  const [profile] = await db.select({ colors: playerProfilesTable.catalogAccessoryColors, currency: playerProfilesTable.crossroadsCurrency }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id));
  const now = Date.now();
  res.json({
    price: SEASONAL_THEME_PRICE,
    currency: Math.max(0, profile?.currency ?? 0),
    themes: Object.entries(SEASONAL_THEMES).map(([id, info]) => ({
      id, label: info.label,
      freeUntil: new Date(info.freeUntil).toISOString(),
      free: now < info.freeUntil,
      owned: themeIsOwned(profile?.colors, id),
      available: themeIsAllowed(id, profile?.colors, now),
    })),
  });
});

router.post("/profile/themes/purchase", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to buy a theme." }); return; }
  const parsed = z.object({ theme: z.string().min(1).max(30) }).safeParse(req.body);
  const seasonal = parsed.success ? SEASONAL_THEMES[parsed.data.theme] : undefined;
  if (!parsed.success || !seasonal) { res.status(400).json({ error: "Choose a seasonal theme to buy." }); return; }
  const theme = parsed.data.theme;
  await findOrCreateProfile(req.user);
  try {
    await db.transaction(async (tx) => {
      const [profile] = await tx.select({ colors: playerProfilesTable.catalogAccessoryColors, currency: playerProfilesTable.crossroadsCurrency }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id)).for("update").limit(1);
      if (!profile) throw new Error("PROFILE_MISSING");
      if (themeIsOwned(profile.colors, theme)) throw new Error("ALREADY_OWNED");
      if (Date.now() < seasonal.freeUntil) throw new Error("STILL_FREE");
      const balance = Math.max(0, profile.currency ?? 0);
      if (balance < SEASONAL_THEME_PRICE) throw new Error("INSUFFICIENT_FUNDS");
      const colors = profile.colors && typeof profile.colors === "object" ? profile.colors : {};
      await tx.update(playerProfilesTable).set({
        crossroadsCurrency: balance - SEASONAL_THEME_PRICE,
        catalogAccessoryColors: { ...colors, [ownedThemeKey(theme)]: "1" },
        updatedAt: new Date(),
      }).where(eq(playerProfilesTable.userId, req.user.id));
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PURCHASE_FAILED";
    if (message === "ALREADY_OWNED") { res.status(409).json({ error: `You already own the ${seasonal.label} theme.` }); return; }
    if (message === "STILL_FREE") { res.status(409).json({ error: `The ${seasonal.label} theme is still free right now.` }); return; }
    if (message === "INSUFFICIENT_FUNDS") { res.status(409).json({ error: `You need ${SEASONAL_THEME_PRICE} L$ to buy the ${seasonal.label} theme.` }); return; }
    if (message === "PROFILE_MISSING") { res.status(404).json({ error: "Your profile could not be found." }); return; }
    throw error;
  }
  const [after] = await db.select({ currency: playerProfilesTable.crossroadsCurrency }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id));
  res.json({ theme, owned: true, currency: Math.max(0, after?.currency ?? 0) });
});

export default router;
