import { Router, type IRouter } from "express";
import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db, friendRequestsTable, playerProfilesTable, usersTable } from "@workspace/db";
import { readUserPresence, touchUserPresence, type PresenceGame } from "../lib/presence";

const router: IRouter = Router();
const heartbeatBody = z.object({ game: z.enum(["Crossroads", "Rocket Arena", "Sword Fight on the Heights IV", "Dodge The Teapots of Doom!"]).nullable().optional() });

router.post("/presence/heartbeat", (req, res): void => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to update your presence." });
    return;
  }
  const parsed = heartbeatBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a supported game status." });
    return;
  }
  touchUserPresence(req.user.id, (parsed.data.game ?? null) as PresenceGame);
  res.status(204).end();
});

router.get("/friends/presence", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to view your friends." });
    return;
  }
  const rows = await db
    .select({ requesterId: friendRequestsTable.requesterId, recipientId: friendRequestsTable.recipientId })
    .from(friendRequestsTable)
    .where(and(
      eq(friendRequestsTable.status, "accepted"),
      or(eq(friendRequestsTable.requesterId, req.user.id), eq(friendRequestsTable.recipientId, req.user.id)),
    ));
  const friendIds = [...new Set(rows.map(row => row.requesterId === req.user.id ? row.recipientId : row.requesterId))];
  if (friendIds.length === 0) {
    res.json({ friends: [] });
    return;
  }
  const friends = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      firstName: usersTable.firstName,
      profileImageUrl: usersTable.profileImageUrl,
      displayName: playerProfilesTable.displayName,
    })
    .from(usersTable)
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, usersTable.id))
    .where(inArray(usersTable.id, friendIds));

  res.json({ friends: friends.flatMap(friend => {
    if (!friend.username) return [];
    const status = readUserPresence(friend.id);
    return [{
      username: friend.username,
      displayName: friend.displayName ?? friend.firstName ?? friend.username,
      profileImageUrl: friend.profileImageUrl,
      online: status.online,
      game: status.online ? status.game : null,
    }];
  }).sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName)) });
});

export default router;
