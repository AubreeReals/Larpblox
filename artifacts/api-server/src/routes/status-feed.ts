import { db, friendRequestsTable, playerProfilesTable, statusPostsTable, usersTable } from "@workspace/db";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { Router, type IRouter } from "express";

const router: IRouter = Router();
const lastPostAt = new Map<string, number>();
const MAX_POSTS = 20;
const MAX_LENGTH = 140;

function present(post: { id: number; username: string | null; firstName: string | null; displayName: string | null; body: string; createdAt: Date }) {
  return { id: post.id, username: post.username ?? `player-${post.id}`, displayName: post.displayName ?? post.firstName ?? post.username ?? "Player", body: post.body, createdAt: post.createdAt.toISOString() };
}

router.get("/status-feed", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.json({ posts: [] }); return; }
  try {
    const friendships = await db.select({ requesterId: friendRequestsTable.requesterId, recipientId: friendRequestsTable.recipientId })
      .from(friendRequestsTable).where(and(eq(friendRequestsTable.status, "accepted"), or(eq(friendRequestsTable.requesterId, req.user.id), eq(friendRequestsTable.recipientId, req.user.id))));
    const friendIds = [...new Set(friendships.map((friendship) => friendship.requesterId === req.user.id ? friendship.recipientId : friendship.requesterId))];
    const authorIds = [req.user.id, ...friendIds];
    const rows = await db.select({ id: statusPostsTable.id, username: usersTable.username, firstName: usersTable.firstName, displayName: playerProfilesTable.displayName, body: statusPostsTable.body, createdAt: statusPostsTable.createdAt })
      .from(statusPostsTable).innerJoin(usersTable, eq(usersTable.id, statusPostsTable.userId))
      .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, statusPostsTable.userId))
      .where(inArray(statusPostsTable.userId, authorIds)).orderBy(desc(statusPostsTable.createdAt), desc(statusPostsTable.id)).limit(MAX_POSTS);
    res.json({ posts: rows.map(present) });
  } catch (error) {
    req.log.error({ err: error }, "Could not read friend status feed");
    res.status(500).json({ error: "The friend feed is unavailable." });
  }
});

router.post("/status-feed", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to post a status." }); return; }
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body) { res.status(400).json({ error: "Write a status before sharing." }); return; }
  if (body.length > MAX_LENGTH) { res.status(400).json({ error: `Statuses can be up to ${MAX_LENGTH} characters.` }); return; }
  const now = Date.now();
  if (now - (lastPostAt.get(req.user.id) ?? 0) < 5_000) { res.status(429).json({ error: "Please wait a few seconds before posting again." }); return; }
  try {
    const [created] = await db.insert(statusPostsTable).values({ userId: req.user.id, body }).returning();
    const [account] = await db.select({ username: usersTable.username, firstName: usersTable.firstName }).from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
    const [profile] = await db.select({ displayName: playerProfilesTable.displayName }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id)).limit(1);
    lastPostAt.set(req.user.id, now);
    res.status(201).json({ post: present({ id: created.id, username: account?.username ?? null, firstName: account?.firstName ?? null, displayName: profile?.displayName ?? null, body: created.body, createdAt: created.createdAt }) });
  } catch (error) {
    req.log.error({ err: error, userId: req.user.id }, "Could not create status post");
    res.status(500).json({ error: "Your status could not be saved." });
  }
});

export default router;
