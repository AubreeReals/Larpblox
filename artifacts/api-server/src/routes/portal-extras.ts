import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db, badgeAwardsTable, gameStatsTable, gameVisitorsTable, playerProfilesTable, usersTable, privateServersTable, privateServerInvitesTable } from "@workspace/db";
import { getCrossroadsServerSnapshot } from "../lib/multiplayer";
import { DODGE_TEAPOTS_BADGES } from "../lib/dodgeTeapotsBadges";

const router: IRouter = Router();
const BADGES = [
  { id: "first-kill", name: "First Kill", description: "Earn your first knockout.", icon: "⚔" },
  { id: "ten-kills", name: "Ten KOs", description: "Earn ten knockouts.", icon: "✦" },
  { id: "first-death", name: "First Death", description: "Fall in battle for the first time.", icon: "🪦" },
  { id: "battle-armor", name: "Battle Armor", description: "Claim the Battle Armor pickup.", icon: "🛡" },
  { id: "bomb-kill", name: "Bombs Away", description: "Earn a knockout with a Timebomb.", icon: "💣" },
  { id: "level-5-bot", name: "Bot Buster", description: "Defeat a level 5 bot.", icon: "🤖" },
  { id: "pussy-out", name: "Pussy Out", description: "Reset your character at 20 health or lower.", icon: "🚪" },
  { id: "potential-man", name: "Potential Man", description: "Steal three knockouts after someone else damaged the target.", icon: "🧤" },
  { id: "one-shot-wonder", name: "One Shot Wonder", description: "Leave an opponent with fewer than 5 health.", icon: "🎯" },
  { id: "sword-saint", name: "Sword Saint", description: "Score a knockout using the Classic Sword.", icon: "🗡" },
  { id: "paintball-pro", name: "Paintball Pro", description: "Score five knockouts with the Paintball Gun.", icon: "🔵" },
  { id: "rocket-ace", name: "Rocket Ace", description: "Score five knockouts with the Rocket Launcher.", icon: "🚀" },
  { id: "comeback-kid", name: "Comeback Kid", description: "Score a knockout while at 25 health or less.", icon: "❤️‍🔥" },
  { id: "avenger", name: "Avenger", description: "Knock out the player who last damaged you.", icon: "🔁" },
  { id: "double-trouble", name: "Double Trouble", description: "Score two knockouts without being defeated.", icon: "✌" },
  { id: "full-arsenal", name: "Full Arsenal", description: "Score knockouts with four different weapons.", icon: "🎖" },
  { id: "guardian", name: "Guardian", description: "Score a knockout while wearing Battle Armor.", icon: "🏆" },
  { id: "skybound", name: "Skybound", description: "Reach the high battlements above the arena.", icon: "☁" },
  { id: "survivor", name: "Survivor", description: "Stay alive in a round for two minutes.", icon: "⏱" },
  { id: "ruru-chan-slayer", name: "Ruru-chan Slayer", description: "Defeat the secret six-star bot.", icon: "👑" },
  { id: "herobrine-hunter", name: "Herobrine Hunter", description: "Defeat Herobrine.", icon: "⛏" },
] as const;

async function ensureProfile(user: Express.User) {
  await db.insert(playerProfilesTable).values({ userId: user.id, displayName: user.firstName ?? user.username ?? "Player", femaleBody: false, headColor: "#F5CD30", torsoColor: "#0D69AC", leftArmColor: "#F5CD30", rightArmColor: "#F5CD30", leftLegColor: "#287F47", rightLegColor: "#287F47" }).onConflictDoNothing();
  const [profile] = await db.select().from(playerProfilesTable).where(eq(playerProfilesTable.userId, user.id)).limit(1);
  if (!profile) throw new Error("Profile could not be loaded.");
  return profile;
}

router.get("/profile/preferences", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to load settings." }); return; }
  const p = await ensureProfile(req.user);
  res.json({ nameColor: p.nameColor ?? "#FFFFFF", showFavoriteGames: p.showFavoriteGames ?? true, favoriteGameIds: p.favoriteGameIds ?? [], favoriteBadgeIds: p.favoriteBadgeIds ?? [], removedBadgeIds: p.removedBadgeIds ?? [] });
});

router.patch("/profile/preferences", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to update settings." }); return; }
  const body = req.body ?? {};
  const update: Record<string, unknown> = { updatedAt: new Date() };
  if (body.nameColor !== undefined) {
    if (typeof body.nameColor !== "string" || !/^#[0-9a-f]{6}$/i.test(body.nameColor)) { res.status(400).json({ error: "Choose a valid name color." }); return; }
    update.nameColor = body.nameColor.toUpperCase();
  }
  if (body.showFavoriteGames !== undefined) {
    if (typeof body.showFavoriteGames !== "boolean") { res.status(400).json({ error: "Favorite-game visibility must be on or off." }); return; }
    update.showFavoriteGames = body.showFavoriteGames;
  }
  await ensureProfile(req.user);
  await db.update(playerProfilesTable).set(update).where(eq(playerProfilesTable.userId, req.user.id));
  const p = await ensureProfile(req.user);
  res.json({ nameColor: p.nameColor, showFavoriteGames: p.showFavoriteGames });
});

router.post("/games/:gameId/favorite", async (req, res): Promise<void> => {
  const gameId = String(req.params.gameId ?? "");
  if (gameId !== "crossroads" && gameId !== "rocket-arena" && gameId !== "sfoth" && gameId !== "dodge-teapots") { res.status(404).json({ error: "Game not found." }); return; }
  if (!req.isAuthenticated()) { res.status(401).json({ error: `Sign in to favorite ${gameId === "rocket-arena" ? "Rocket Arena" : gameId === "sfoth" ? "Sword Fight on the Heights IV" : gameId === "dodge-teapots" ? "Dodge The Teapots of Doom!" : "Crossroads"}.` }); return; }
  const p = await ensureProfile(req.user);
  const old = Array.isArray(p.favoriteGameIds) ? p.favoriteGameIds : [];
  const favorited = !old.includes(gameId);
  const next = favorited ? [...old, gameId] : old.filter((id) => id !== gameId);
  await db.update(playerProfilesTable).set({ favoriteGameIds: next, updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
  const profiles = await db.select({ favoriteGameIds: playerProfilesTable.favoriteGameIds }).from(playerProfilesTable);
  res.json({ favorited, favorites: profiles.filter((row) => Array.isArray(row.favoriteGameIds) && row.favoriteGameIds.includes(gameId)).length });
});

router.get("/players/:username/favorites", async (req, res): Promise<void> => {
  const username = String(req.params.username ?? "").trim().slice(0, 40);
  const [user] = await db.select({ id: usersTable.id }).from(usersTable).where(sql`lower(${usersTable.username}) = lower(${username})`).limit(1);
  if (!user) { res.status(404).json({ error: "Player not found." }); return; }
  const [profile] = await db.select({ favoriteGameIds: playerProfilesTable.favoriteGameIds, showFavoriteGames: playerProfilesTable.showFavoriteGames }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, user.id)).limit(1);
  res.json({ visible: profile?.showFavoriteGames !== false, favoriteGameIds: profile?.showFavoriteGames === false ? [] : profile?.favoriteGameIds ?? [] });
});

import { SFOTH_BADGES } from "../lib/sfothBadges";
import { ROCKET_ARENA_BADGES } from "../lib/rocketArenaBadges";

router.post("/badges/:badgeId/favorite", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to manage badges." }); return; }
  const badgeId = String(req.params.badgeId ?? "");
  const isCrossroadsBadge = BADGES.some((badge) => badge.id === badgeId);
  const isRocketArenaBadge = ROCKET_ARENA_BADGES.some((badge) => badge.id === badgeId);
  const isSfothBadge = SFOTH_BADGES.some((badge) => badge.id === badgeId);
  const isDodgeTeapotsBadge = DODGE_TEAPOTS_BADGES.some((badge) => badge.id === badgeId);
  if (!isCrossroadsBadge && !isRocketArenaBadge && !isSfothBadge && !isDodgeTeapotsBadge) { res.status(404).json({ error: "Badge not found." }); return; }
  const p = await ensureProfile(req.user);
  const earnedCrossroads = Array.isArray(p.crossroadsBadges) ? p.crossroadsBadges : [];
  const [rocketAward] = isRocketArenaBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "rocket-arena"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  const [sfothAward] = isSfothBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "sfoth"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  const [teapotAward] = isDodgeTeapotsBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "dodge-teapots"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  if (!(isCrossroadsBadge ? earnedCrossroads.includes(badgeId) : isRocketArenaBadge ? !!rocketAward : isSfothBadge ? !!sfothAward : !!teapotAward)) { res.status(409).json({ error: "You can only favorite a badge you have earned." }); return; }
  const old = Array.isArray(p.favoriteBadgeIds) ? p.favoriteBadgeIds : [];
  const next = old.includes(badgeId) ? old.filter((id) => id !== badgeId) : [...old, badgeId];
  await db.update(playerProfilesTable).set({ favoriteBadgeIds: next, updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
  res.json({ favorited: next.includes(badgeId), favoriteBadgeIds: next });
});

router.delete("/badges/:badgeId/inventory", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to manage badges." }); return; }
  const badgeId = String(req.params.badgeId ?? "");
  const isCrossroadsBadge = BADGES.some((badge) => badge.id === badgeId);
  const isRocketArenaBadge = ROCKET_ARENA_BADGES.some((badge) => badge.id === badgeId);
  const isSfothBadge = SFOTH_BADGES.some((badge) => badge.id === badgeId);
  const isDodgeTeapotsBadge = DODGE_TEAPOTS_BADGES.some((badge) => badge.id === badgeId);
  if (!isCrossroadsBadge && !isRocketArenaBadge && !isSfothBadge && !isDodgeTeapotsBadge) { res.status(404).json({ error: "Badge not found." }); return; }
  const p = await ensureProfile(req.user);
  const earnedCrossroads = Array.isArray(p.crossroadsBadges) ? p.crossroadsBadges : [];
  const [rocketAward] = isRocketArenaBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "rocket-arena"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  const [sfothAward] = isSfothBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "sfoth"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  const [teapotAward] = isDodgeTeapotsBadge ? await db.select({ id: badgeAwardsTable.id }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, req.user.id), eq(badgeAwardsTable.gameId, "dodge-teapots"), eq(badgeAwardsTable.badgeId, badgeId))).limit(1) : [];
  if (!(isCrossroadsBadge ? earnedCrossroads.includes(badgeId) : isRocketArenaBadge ? !!rocketAward : isSfothBadge ? !!sfothAward : !!teapotAward)) { res.status(409).json({ error: "This badge is not in your inventory." }); return; }
  const removed = [...new Set([...(p.removedBadgeIds ?? []), badgeId])];
  await db.update(playerProfilesTable).set({ removedBadgeIds: removed, favoriteBadgeIds: (p.favoriteBadgeIds ?? []).filter((id) => id !== badgeId), updatedAt: new Date() }).where(eq(playerProfilesTable.userId, req.user.id));
  res.json({ removedBadgeIds: removed });
});

router.get("/games/rocket-arena/badges", async (req, res): Promise<void> => {
  const requestedUsername = typeof req.query.username === "string" ? req.query.username.trim().slice(0, 40) : "";
  let badgeProfileUserId: string | null = req.isAuthenticated() ? req.user.id : null;
  if (requestedUsername) {
    const [badgeProfileUser] = await db.select({ id: usersTable.id }).from(usersTable).where(sql`lower(${usersTable.username}) = lower(${requestedUsername})`).limit(1);
    if (!badgeProfileUser) { res.status(404).json({ error: "Player not found." }); return; }
    badgeProfileUserId = badgeProfileUser.id;
  }
  const awards = await db.select({ userId: badgeAwardsTable.userId, badgeId: badgeAwardsTable.badgeId, awardedAt: badgeAwardsTable.awardedAt }).from(badgeAwardsTable).where(eq(badgeAwardsTable.gameId, "rocket-arena"));
  const total = new Map<string, number>();
  const yesterday = new Date(); yesterday.setHours(0, 0, 0, 0); yesterday.setDate(yesterday.getDate() - 1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterdayCounts = new Map<string, number>();
  for (const row of awards) {
    total.set(row.badgeId, (total.get(row.badgeId) ?? 0) + 1);
    if (row.awardedAt >= yesterday && row.awardedAt < today) yesterdayCounts.set(row.badgeId, (yesterdayCounts.get(row.badgeId) ?? 0) + 1);
  }
  const visitors = await db.select({ userId: gameVisitorsTable.userId }).from(gameVisitorsTable).where(eq(gameVisitorsTable.gameId, "rocket-arena"));
  const profiles = await db.select({ favorites: playerProfilesTable.favoriteGameIds }).from(playerProfilesTable);
  const statsRows = await db.select().from(gameStatsTable).where(eq(gameStatsTable.gameId, "rocket-arena")).limit(1);
  const stats = statsRows[0];
  const liveServers = getCrossroadsServerSnapshot().filter((server) => server.code.startsWith("RA-PB-") || /^RA-[A-F0-9]{8}$/.test(server.code));
  const visitorIds = new Set(visitors.map((row) => row.userId));
  const denominator = Math.max(visitorIds.size, 0);
  res.json({
    badges: ROCKET_ARENA_BADGES.map((badge) => ({ ...badge, gameId: "rocket-arena", gameName: "Rocket Arena", totalAwarded: total.get(badge.id) ?? 0, wonYesterday: yesterdayCounts.get(badge.id) ?? 0, rarityPercent: denominator ? Number(((total.get(badge.id) ?? 0) / denominator * 100).toFixed(1)) : 0 })),
    earnedBadgeIds: badgeProfileUserId ? [...new Set(awards.filter((award) => award.userId === badgeProfileUserId).map((award) => award.badgeId))] : [],
    stats: { active: liveServers.reduce((sum, server) => sum + server.players.length, 0), favorites: profiles.filter((profile) => Array.isArray(profile.favorites) && profile.favorites.includes("rocket-arena")).length, visits: stats?.totalVisits ?? 0, createdAt: stats?.createdAt.toISOString() ?? new Date().toISOString(), lastUpdatedAt: stats?.lastUpdatedAt.toISOString() ?? new Date().toISOString(), serverSize: 10, genre: "Action", subgenre: "Brickbattle" },
  });
});

router.get("/games/sfoth/badges", async (req, res): Promise<void> => {
  const requestedUsername = typeof req.query.username === "string" ? req.query.username.trim().slice(0, 40) : "";
  let badgeProfileUserId: string | null = req.isAuthenticated() ? req.user.id : null;
  if (requestedUsername) {
    const [badgeProfileUser] = await db.select({ id: usersTable.id }).from(usersTable).where(sql`lower(${usersTable.username}) = lower(${requestedUsername})`).limit(1);
    if (!badgeProfileUser) { res.status(404).json({ error: "Player not found." }); return; }
    badgeProfileUserId = badgeProfileUser.id;
  }
  const awards = await db.select({ userId: badgeAwardsTable.userId, badgeId: badgeAwardsTable.badgeId, awardedAt: badgeAwardsTable.awardedAt }).from(badgeAwardsTable).where(eq(badgeAwardsTable.gameId, "sfoth"));
  const total = new Map<string, number>();
  const yesterday = new Date(); yesterday.setHours(0, 0, 0, 0); yesterday.setDate(yesterday.getDate() - 1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterdayCounts = new Map<string, number>();
  for (const row of awards) {
    total.set(row.badgeId, (total.get(row.badgeId) ?? 0) + 1);
    if (row.awardedAt >= yesterday && row.awardedAt < today) yesterdayCounts.set(row.badgeId, (yesterdayCounts.get(row.badgeId) ?? 0) + 1);
  }
  const visitors = await db.select({ userId: gameVisitorsTable.userId }).from(gameVisitorsTable).where(eq(gameVisitorsTable.gameId, "sfoth"));
  const profiles = await db.select({ favorites: playerProfilesTable.favoriteGameIds }).from(playerProfilesTable);
  const statsRows = await db.select().from(gameStatsTable).where(eq(gameStatsTable.gameId, "sfoth")).limit(1);
  const stats = statsRows[0];
  const liveServers = getCrossroadsServerSnapshot().filter((server) => server.code.startsWith("SF-PB-") || /^SF-[A-F0-9]{8}$/.test(server.code));
  const visitorIds = new Set(visitors.map((row) => row.userId));
  const denominator = Math.max(visitorIds.size, 0);
  res.json({
    badges: SFOTH_BADGES.map((badge) => ({ ...badge, gameId: "sfoth", gameName: "Sword Fight on the Heights IV", totalAwarded: total.get(badge.id) ?? 0, wonYesterday: yesterdayCounts.get(badge.id) ?? 0, rarityPercent: denominator ? Number(((total.get(badge.id) ?? 0) / denominator * 100).toFixed(1)) : 0 })),
    earnedBadgeIds: badgeProfileUserId ? [...new Set(awards.filter((award) => award.userId === badgeProfileUserId).map((award) => award.badgeId))] : [],
    stats: { active: liveServers.reduce((sum, server) => sum + server.players.length, 0), favorites: profiles.filter((profile) => Array.isArray(profile.favorites) && profile.favorites.includes("sfoth")).length, visits: stats?.totalVisits ?? 0, createdAt: stats?.createdAt.toISOString() ?? new Date().toISOString(), lastUpdatedAt: stats?.lastUpdatedAt.toISOString() ?? new Date().toISOString(), serverSize: 10, genre: "Action", subgenre: "Brickbattle" },
  });
});

router.get("/games/dodge-teapots/badges", async (req, res): Promise<void> => {
  const requestedUsername = typeof req.query.username === "string" ? req.query.username.trim().slice(0, 40) : "";
  let badgeProfileUserId: string | null = req.isAuthenticated() ? req.user.id : null;
  if (requestedUsername) {
    const [badgeProfileUser] = await db.select({ id: usersTable.id }).from(usersTable).where(sql`lower(${usersTable.username}) = lower(${requestedUsername})`).limit(1);
    if (!badgeProfileUser) { res.status(404).json({ error: "Player not found." }); return; }
    badgeProfileUserId = badgeProfileUser.id;
  }
  const awards = await db.select({ userId: badgeAwardsTable.userId, badgeId: badgeAwardsTable.badgeId, awardedAt: badgeAwardsTable.awardedAt }).from(badgeAwardsTable).where(eq(badgeAwardsTable.gameId, "dodge-teapots"));
  const total = new Map<string, number>();
  const yesterday = new Date(); yesterday.setHours(0, 0, 0, 0); yesterday.setDate(yesterday.getDate() - 1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterdayCounts = new Map<string, number>();
  for (const row of awards) {
    total.set(row.badgeId, (total.get(row.badgeId) ?? 0) + 1);
    if (row.awardedAt >= yesterday && row.awardedAt < today) yesterdayCounts.set(row.badgeId, (yesterdayCounts.get(row.badgeId) ?? 0) + 1);
  }
  const visitors = await db.select({ userId: gameVisitorsTable.userId }).from(gameVisitorsTable).where(eq(gameVisitorsTable.gameId, "dodge-teapots"));
  const visitorIds = new Set(visitors.map((row) => row.userId));
  const profiles = await db.select({ favorites: playerProfilesTable.favoriteGameIds }).from(playerProfilesTable);
  const statsRows = await db.select().from(gameStatsTable).where(eq(gameStatsTable.gameId, "dodge-teapots")).limit(1);
  const stats = statsRows[0];
  const liveServers = getCrossroadsServerSnapshot().filter((server) => server.code.startsWith("DT-PB-") || /^DT-[A-F0-9]{8}$/.test(server.code));
  const denominator = visitorIds.size;
  res.json({
    badges: DODGE_TEAPOTS_BADGES.map((badge) => ({ ...badge, gameId: "dodge-teapots", gameName: "Dodge The Teapots of Doom!", totalAwarded: total.get(badge.id) ?? 0, wonYesterday: yesterdayCounts.get(badge.id) ?? 0, rarityPercent: denominator ? Number(((total.get(badge.id) ?? 0) / denominator * 100).toFixed(1)) : 0 })),
    earnedBadgeIds: badgeProfileUserId ? [...new Set(awards.filter((award) => award.userId === badgeProfileUserId).map((award) => award.badgeId))] : [],
    stats: { active: liveServers.reduce((sum, server) => sum + server.players.length, 0), favorites: profiles.filter((profile) => Array.isArray(profile.favorites) && profile.favorites.includes("dodge-teapots")).length, visits: stats?.totalVisits ?? 0, createdAt: stats?.createdAt.toISOString() ?? "2008-08-28T12:00:00.000Z", lastUpdatedAt: "2026-11-20T12:00:00.000Z", serverSize: 20, genre: "Obby & Platformer", subgenre: "" },
  });
});

router.get("/games/crossroads/badges", async (_req, res): Promise<void> => {
  const profiles = await db.select({ badges: playerProfilesTable.crossroadsBadges }).from(playerProfilesTable);
  const total = new Map<string, number>();
  for (const profile of profiles) for (const id of new Set(Array.isArray(profile.badges) ? profile.badges : [])) total.set(id, (total.get(id) ?? 0) + 1);
  const yesterday = new Date(); yesterday.setHours(0,0,0,0); yesterday.setDate(yesterday.getDate() - 1);
  const today = new Date(); today.setHours(0,0,0,0);
  const awards = await db.select({ badgeId: badgeAwardsTable.badgeId, awardedAt: badgeAwardsTable.awardedAt }).from(badgeAwardsTable).where(and(sql`${badgeAwardsTable.awardedAt} >= ${yesterday}`, sql`${badgeAwardsTable.awardedAt} < ${today}`));
  const wonYesterday = new Map<string, number>(); for (const award of awards) wonYesterday.set(award.badgeId, (wonYesterday.get(award.badgeId) ?? 0) + 1);
  const servers = getCrossroadsServerSnapshot().filter((server) => !server.code.startsWith("RA-") && !server.code.startsWith("SF-"));
  const stats = await db.select().from(gameStatsTable).where(eq(gameStatsTable.gameId, "crossroads")).limit(1);
  const totalVisits = stats[0]?.totalVisits ?? 0;
  const allProfiles = await db.select({ favorites: playerProfilesTable.favoriteGameIds, badges: playerProfilesTable.crossroadsBadges }).from(playerProfilesTable);
  const favoriteCount = allProfiles.filter((p) => Array.isArray(p.favorites) && p.favorites.includes("crossroads")).length;
  const visitorRows = await db.select({ userId: gameVisitorsTable.userId }).from(gameVisitorsTable).where(eq(gameVisitorsTable.gameId, "crossroads"));
  const visitorIds = new Set(visitorRows.map((row) => row.userId));
  // Older awards predate visitor tracking, so include all existing badge owners in the denominator.
  const legacyBadgeOwners = allProfiles.filter((p) => Array.isArray(p.badges) && p.badges.length > 0).length;
  const rarityDenominator = Math.max(visitorIds.size, legacyBadgeOwners);
  res.json({ badges: BADGES.map((badge) => ({ ...badge, totalAwarded: total.get(badge.id) ?? 0, wonYesterday: wonYesterday.get(badge.id) ?? 0, rarityPercent: rarityDenominator ? Number(((total.get(badge.id) ?? 0) / rarityDenominator * 100).toFixed(1)) : 0 })), stats: { active: servers.reduce((sum, server) => sum + server.players.length, 0), favorites: favoriteCount, favoritesAll: allProfiles.filter((p) => Array.isArray(p.favorites) && (p.favorites.includes("crossroads") || p.favorites.includes("rocket-arena"))).length, visits: totalVisits, createdAt: stats[0]?.createdAt.toISOString() ?? "2006-06-15T00:00:00.000Z", lastUpdatedAt: "2026-10-25T00:00:00.000Z", serverSize: 10, genre: "Adventure", subgenre: "Brickbattle" } });
});

router.get("/servers", async (req, res): Promise<void> => {
  const requestedGame = req.query.game === "rocket-arena" ? "rocket-arena" : req.query.game === "sfoth" ? "sfoth" : req.query.game === "dodge-teapots" ? "dodge-teapots" : "crossroads";
  const privatePrefix = requestedGame === "rocket-arena" ? "RA-" : requestedGame === "sfoth" ? "SF-" : requestedGame === "dodge-teapots" ? "DT-" : "XR-";
  const allLive = getCrossroadsServerSnapshot();
  const live = requestedGame === "dodge-teapots"
    ? allLive.filter((server) => server.code.startsWith("DT-PB-") || /^DT-[A-F0-9]{8}$/.test(server.code))
    : requestedGame === "sfoth"
    ? allLive.filter((server) => server.code.startsWith("SF-PB-") || /^SF-[A-F0-9]{8}$/.test(server.code))
    : requestedGame === "rocket-arena"
    ? allLive.filter((server) => server.code.startsWith("RA-PB-") || /^RA-[A-F0-9]{8}$/.test(server.code))
    : allLive.filter((server) => server.code.startsWith("PB-") || server.code === "PB-1" || /^XR-[A-F0-9]{8}$/.test(server.code));
  const publicServers = live.filter((server) => !server.isPrivate);
  if (!req.isAuthenticated()) { res.json({ publicServers, privateServers: [] }); return; }
  const owned = await db.select({ code: privateServersTable.code, createdAt: privateServersTable.createdAt }).from(privateServersTable).where(eq(privateServersTable.ownerId, req.user.id));
  const invited = await db.select({ code: privateServerInvitesTable.serverCode, createdAt: privateServersTable.createdAt }).from(privateServerInvitesTable).innerJoin(privateServersTable, eq(privateServersTable.code, privateServerInvitesTable.serverCode)).where(eq(privateServerInvitesTable.invitedUserId, req.user.id));
  const seen = new Set<string>();
  const allowed = [...owned, ...invited].filter((server) => server.code.startsWith(privatePrefix) && /^((XR|RA|SF|DT)-[A-F0-9]{8})$/.test(server.code)).filter((server) => { if (seen.has(server.code)) return false; seen.add(server.code); return true; });
  const liveByCode = new Map(live.map((server) => [server.code, server]));
  res.json({ publicServers, privateServers: allowed.map((server) => liveByCode.get(server.code) ?? { code: server.code, isPrivate: true, players: [], openedAt: server.createdAt.toISOString(), elapsedSeconds: null }) });
});

export default router;