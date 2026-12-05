import { Router, type IRouter } from "express";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, friendRequestsTable, playerProfilesTable, usersTable } from "@workspace/db";
import { pool } from "@workspace/db";
import { readUserPresence } from "../lib/presence";
import { ensureSocialTables, isBlockedEitherWay } from "../lib/socialStore";

/**
 * Blocking, following and best friends.
 *   GET    /social/overview
 *   POST   /social/block            { username }      DELETE /social/block/:username
 *   POST   /social/follow           { username }      DELETE /social/follow/:username
 *   POST   /social/best-friend      { username }      DELETE /social/best-friend/:username
 *   POST   /social/best-friend/:id/respond { accept }
 */
const router: IRouter = Router();
const usernameBody = z.object({ username: z.string().trim().min(1).max(64) });
const respondBody = z.object({ accept: z.boolean() });

type PublicUser = { id: string; username: string; displayName: string };

async function findUser(username: string): Promise<PublicUser | null> {
  const [row] = await db
    .select({ id: usersTable.id, username: usersTable.username, firstName: usersTable.firstName, displayName: playerProfilesTable.displayName })
    .from(usersTable)
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, usersTable.id))
    .where(eq(sql<string>`lower(${usersTable.username})`, username.trim().toLowerCase()))
    .limit(1);
  if (!row?.username) return null;
  return { id: row.id, username: row.username, displayName: row.displayName ?? row.firstName ?? row.username };
}

async function usersByIds(ids: string[]): Promise<Map<string, PublicUser>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: usersTable.id, username: usersTable.username, firstName: usersTable.firstName, displayName: playerProfilesTable.displayName })
    .from(usersTable)
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, usersTable.id))
    .where(inArray(usersTable.id, ids));
  return new Map(rows.flatMap((row) => row.username ? [[row.id, { id: row.id, username: row.username, displayName: row.displayName ?? row.firstName ?? row.username } as PublicUser] as const] : []));
}

async function areFriends(a: string, b: string): Promise<boolean> {
  const [row] = await db.select({ id: friendRequestsTable.id }).from(friendRequestsTable)
    .where(and(eq(friendRequestsTable.status, "accepted"), or(
      and(eq(friendRequestsTable.requesterId, a), eq(friendRequestsTable.recipientId, b)),
      and(eq(friendRequestsTable.requesterId, b), eq(friendRequestsTable.recipientId, a)),
    ))).limit(1);
  return !!row;
}

async function areBestFriends(a: string, b: string): Promise<boolean> {
  const result = await pool.query(
    "SELECT 1 FROM best_friend_requests WHERE status = 'accepted' AND ((requester_id = $1 AND recipient_id = $2) OR (requester_id = $2 AND recipient_id = $1)) LIMIT 1",
    [a, b],
  );
  return (result.rowCount ?? 0) > 0;
}

function presenceView(user: PublicUser) {
  const presence = readUserPresence(user.id);
  return { username: user.username, displayName: user.displayName, online: presence.online, game: presence.online ? presence.game : null };
}

router.get("/social/overview", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to view your social lists." });
    return;
  }
  try {
    await ensureSocialTables();
    const me = req.user.id;
    const [blocks, follows, bestRows, friendRows] = await Promise.all([
      pool.query("SELECT blocked_id AS id FROM user_blocks WHERE blocker_id = $1 ORDER BY created_at DESC LIMIT 200", [me]),
      pool.query("SELECT followed_id AS id FROM user_follows WHERE follower_id = $1 ORDER BY created_at DESC LIMIT 200", [me]),
      pool.query("SELECT id, requester_id, recipient_id, status FROM best_friend_requests WHERE (requester_id = $1 OR recipient_id = $1) AND status IN ('pending','accepted') LIMIT 200", [me]),
      db.select({ requesterId: friendRequestsTable.requesterId, recipientId: friendRequestsTable.recipientId }).from(friendRequestsTable)
        .where(and(eq(friendRequestsTable.status, "accepted"), or(eq(friendRequestsTable.requesterId, me), eq(friendRequestsTable.recipientId, me)))),
    ]);
    const friendIds = friendRows.map((row) => row.requesterId === me ? row.recipientId : row.requesterId);
    const bestFriendIds: string[] = [];
    const incoming: Array<{ id: number; userId: string }> = [];
    const outgoing: string[] = [];
    for (const row of bestRows.rows) {
      const other = row.requester_id === me ? row.recipient_id : row.requester_id;
      if (row.status === "accepted") bestFriendIds.push(other);
      else if (row.recipient_id === me) incoming.push({ id: row.id, userId: other });
      else outgoing.push(other);
    }
    const ids = [...new Set<string>([...blocks.rows.map((r) => r.id), ...follows.rows.map((r) => r.id), ...friendIds, ...bestFriendIds, ...incoming.map((r) => r.userId), ...outgoing])];
    const users = await usersByIds(ids);
    const named = (list: string[]) => list.flatMap((id) => { const user = users.get(id); return user ? [user] : []; });
    res.json({
      friends: named(friendIds).map((user) => user.username),
      bestFriends: named(bestFriendIds).map(presenceView),
      following: named(follows.rows.map((r) => r.id)).map(presenceView),
      blocked: named(blocks.rows.map((r) => r.id)).map((user) => ({ username: user.username, displayName: user.displayName })),
      incomingBestFriendRequests: incoming.flatMap((row) => { const user = users.get(row.userId); return user ? [{ id: row.id, username: user.username, displayName: user.displayName }] : []; }),
      outgoingBestFriendRequests: named(outgoing).map((user) => user.username),
    });
  } catch (error) {
    req.log?.error?.({ err: error }, "social overview failed");
    res.status(500).json({ error: "Your social lists could not be loaded." });
  }
});

router.post("/social/block", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to block players." }); return; }
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid username." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(parsed.data.username);
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    if (target.id === req.user.id) { res.status(400).json({ error: "You cannot block yourself." }); return; }
    await pool.query("INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.user.id, target.id]);
    // Blocking ends every other relationship between the two players.
    await pool.query("DELETE FROM user_follows WHERE (follower_id = $1 AND followed_id = $2) OR (follower_id = $2 AND followed_id = $1)", [req.user.id, target.id]);
    await pool.query("DELETE FROM best_friend_requests WHERE (requester_id = $1 AND recipient_id = $2) OR (requester_id = $2 AND recipient_id = $1)", [req.user.id, target.id]);
    await db.update(friendRequestsTable).set({ status: "declined", updatedAt: new Date() }).where(and(
      eq(friendRequestsTable.status, "accepted"),
      or(
        and(eq(friendRequestsTable.requesterId, req.user.id), eq(friendRequestsTable.recipientId, target.id)),
        and(eq(friendRequestsTable.requesterId, target.id), eq(friendRequestsTable.recipientId, req.user.id)),
      ),
    ));
    res.status(201).json({ username: target.username, blocked: true });
  } catch (error) {
    req.log?.error?.({ err: error }, "block failed");
    res.status(500).json({ error: "Could not block that player." });
  }
});

router.delete("/social/block/:username", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to unblock players." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(String(req.params.username ?? ""));
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    await pool.query("DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2", [req.user.id, target.id]);
    res.json({ username: target.username, blocked: false });
  } catch (error) {
    req.log?.error?.({ err: error }, "unblock failed");
    res.status(500).json({ error: "Could not unblock that player." });
  }
});

router.post("/social/follow", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to follow players." }); return; }
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid username." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(parsed.data.username);
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    if (target.id === req.user.id) { res.status(400).json({ error: "You cannot follow yourself." }); return; }
    if (await isBlockedEitherWay(req.user.id, target.id)) { res.status(403).json({ error: "You cannot follow this player." }); return; }
    await pool.query("INSERT INTO user_follows (follower_id, followed_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.user.id, target.id]);
    res.status(201).json({ ...presenceView(target), following: true });
  } catch (error) {
    req.log?.error?.({ err: error }, "follow failed");
    res.status(500).json({ error: "Could not follow that player." });
  }
});

router.delete("/social/follow/:username", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to unfollow players." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(String(req.params.username ?? ""));
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    await pool.query("DELETE FROM user_follows WHERE follower_id = $1 AND followed_id = $2", [req.user.id, target.id]);
    res.json({ username: target.username, following: false });
  } catch (error) {
    req.log?.error?.({ err: error }, "unfollow failed");
    res.status(500).json({ error: "Could not unfollow that player." });
  }
});

router.post("/social/best-friend", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to send best friend requests." }); return; }
  const parsed = usernameBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid username." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(parsed.data.username);
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    if (target.id === req.user.id) { res.status(400).json({ error: "You cannot best-friend yourself." }); return; }
    if (await isBlockedEitherWay(req.user.id, target.id)) { res.status(403).json({ error: "You cannot send this player a request." }); return; }
    if (!(await areFriends(req.user.id, target.id))) { res.status(409).json({ error: "You can only make a friend your best friend." }); return; }
    if (await areBestFriends(req.user.id, target.id)) { res.json({ username: target.username, status: "accepted" }); return; }
    // If they already asked us, sending a request back simply accepts theirs.
    const reverse = await pool.query("SELECT id FROM best_friend_requests WHERE requester_id = $1 AND recipient_id = $2 AND status = 'pending'", [target.id, req.user.id]);
    if (reverse.rows[0]) {
      await pool.query("UPDATE best_friend_requests SET status = 'accepted', updated_at = now() WHERE id = $1", [reverse.rows[0].id]);
      res.status(201).json({ username: target.username, status: "accepted" });
      return;
    }
    await pool.query(
      `INSERT INTO best_friend_requests (requester_id, recipient_id, status) VALUES ($1, $2, 'pending')
       ON CONFLICT (requester_id, recipient_id) DO UPDATE SET status = 'pending', updated_at = now()`,
      [req.user.id, target.id],
    );
    res.status(201).json({ username: target.username, status: "pending" });
  } catch (error) {
    req.log?.error?.({ err: error }, "best friend request failed");
    res.status(500).json({ error: "Could not send the best friend request." });
  }
});

router.post("/social/best-friend/:id/respond", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to respond." }); return; }
  const id = Number(req.params.id);
  const parsed = respondBody.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) { res.status(400).json({ error: "Choose whether to accept or decline." }); return; }
  try {
    await ensureSocialTables();
    const result = await pool.query(
      "UPDATE best_friend_requests SET status = $1, updated_at = now() WHERE id = $2 AND recipient_id = $3 AND status = 'pending' RETURNING requester_id",
      [parsed.data.accept ? "accepted" : "declined", id, req.user.id],
    );
    if (!result.rows[0]) { res.status(404).json({ error: "That best friend request is no longer available." }); return; }
    res.json({ id, status: parsed.data.accept ? "accepted" : "declined" });
  } catch (error) {
    req.log?.error?.({ err: error }, "best friend respond failed");
    res.status(500).json({ error: "Could not answer the request." });
  }
});

router.delete("/social/best-friend/:username", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to manage best friends." }); return; }
  try {
    await ensureSocialTables();
    const target = await findUser(String(req.params.username ?? ""));
    if (!target) { res.status(404).json({ error: "Player not found." }); return; }
    await pool.query("DELETE FROM best_friend_requests WHERE (requester_id = $1 AND recipient_id = $2) OR (requester_id = $2 AND recipient_id = $1)", [req.user.id, target.id]);
    res.json({ username: target.username, status: "none" });
  } catch (error) {
    req.log?.error?.({ err: error }, "remove best friend failed");
    res.status(500).json({ error: "Could not remove that best friend." });
  }
});

export default router;
