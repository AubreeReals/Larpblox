import { db, forumRepliesTable, forumThreadsTable, playerProfilesTable, usersTable } from "@workspace/db";
import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { Router, type IRouter } from "express";

const router: IRouter = Router();
const CATEGORIES = ["General", "Help", "Ideas", "Bugs", "Showcase", "Off Topic"] as const;
const createCooldown = new Map<string, number>();
const replyCooldown = new Map<string, number>();

function userLabel(user: { username: string | null; firstName: string | null; displayName: string | null }, fallbackId: string) {
  return {
    username: user.username ?? `player-${fallbackId.slice(0, 8)}`,
    displayName: user.displayName ?? user.firstName ?? user.username ?? "Player",
  };
}

async function getThreadCardRows(status: string, query: string) {
  const predicates = [];
  if (status === "open" || status === "resolved") predicates.push(eq(forumThreadsTable.status, status));
  if (query) {
    const pattern = `%${query.replace(/[%_\\]/g, "\\$&")}%`;
    predicates.push(or(ilike(forumThreadsTable.title, pattern), ilike(forumThreadsTable.body, pattern))!);
  }
  const rows = await db.select({
    id: forumThreadsTable.id,
    authorId: forumThreadsTable.authorId,
    title: forumThreadsTable.title,
    body: forumThreadsTable.body,
    category: forumThreadsTable.category,
    status: forumThreadsTable.status,
    createdAt: forumThreadsTable.createdAt,
    updatedAt: forumThreadsTable.updatedAt,
    lastActivityAt: forumThreadsTable.lastActivityAt,
    username: usersTable.username,
    firstName: usersTable.firstName,
    displayName: playerProfilesTable.displayName,
    profileImageUrl: usersTable.profileImageUrl,
  }).from(forumThreadsTable)
    .innerJoin(usersTable, eq(usersTable.id, forumThreadsTable.authorId))
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, forumThreadsTable.authorId))
    .where(predicates.length ? and(...predicates) : undefined)
    .orderBy(desc(forumThreadsTable.lastActivityAt), desc(forumThreadsTable.id))
    .limit(60);

  const threadIds = rows.map((row) => row.id);
  const counts = threadIds.length ? await db.select({
    threadId: forumRepliesTable.threadId,
    count: count(),
  }).from(forumRepliesTable).where(inArray(forumRepliesTable.threadId, threadIds)).groupBy(forumRepliesTable.threadId) : [];
  const countByThread = new Map(counts.map((row) => [row.threadId, Number(row.count)]));
  return rows.map((row) => ({
    ...row,
    ...userLabel(row, row.authorId),
    replyCount: countByThread.get(row.id) ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    resolvedAt: null as string | null,
  }));
}

router.get("/forums", async (req, res): Promise<void> => {
  try {
    const rawStatus = typeof req.query.status === "string" ? req.query.status : "open";
    const status = ["open", "resolved", "all"].includes(rawStatus) ? rawStatus : "open";
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const threads = await getThreadCardRows(status, q);
    res.json({ threads });
  } catch (error) {
    req.log.error({ err: error }, "Could not load forum threads");
    res.status(500).json({ error: "Forums could not be loaded. Check that the Forums database migration has been applied." });
  }
});

router.post("/forums", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to start a forum thread." });
    return;
  }
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  const category = typeof req.body?.category === "string" && CATEGORIES.includes(req.body.category as typeof CATEGORIES[number]) ? req.body.category : "General";
  if (title.length < 6 || title.length > 100) {
    res.status(400).json({ error: "Thread titles must be between 6 and 100 characters." });
    return;
  }
  if (body.length < 20 || body.length > 5000) {
    res.status(400).json({ error: "Thread posts must be between 20 and 5,000 characters." });
    return;
  }
  const now = Date.now();
  if (now - (createCooldown.get(req.user.id) ?? 0) < 10_000) {
    res.status(429).json({ error: "Please wait a few seconds before starting another thread." });
    return;
  }
  try {
    const [created] = await db.insert(forumThreadsTable).values({
      authorId: req.user.id,
      title,
      body,
      category,
      status: "open",
      lastActivityAt: new Date(),
    }).returning({ id: forumThreadsTable.id });
    createCooldown.set(req.user.id, now);
    const threads = await getThreadCardRows("all", "");
    const thread = threads.find((row) => row.id === created.id);
    res.status(201).json({ thread });
  } catch (error) {
    req.log.error({ err: error, userId: req.user.id }, "Could not create forum thread");
    res.status(500).json({ error: "Thread could not be saved. Apply the Forums database migration and try again." });
  }
});

router.get("/forums/:threadId", async (req, res): Promise<void> => {
  const id = Number(req.params.threadId);
  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: "Invalid thread ID." });
    return;
  }
  try {
    const [row] = await db.select({
      id: forumThreadsTable.id,
      authorId: forumThreadsTable.authorId,
      title: forumThreadsTable.title,
      body: forumThreadsTable.body,
      category: forumThreadsTable.category,
      status: forumThreadsTable.status,
      createdAt: forumThreadsTable.createdAt,
      updatedAt: forumThreadsTable.updatedAt,
      lastActivityAt: forumThreadsTable.lastActivityAt,
      resolvedAt: forumThreadsTable.resolvedAt,
      username: usersTable.username,
      firstName: usersTable.firstName,
      displayName: playerProfilesTable.displayName,
      profileImageUrl: usersTable.profileImageUrl,
    }).from(forumThreadsTable)
      .innerJoin(usersTable, eq(usersTable.id, forumThreadsTable.authorId))
      .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, forumThreadsTable.authorId))
      .where(eq(forumThreadsTable.id, id)).limit(1);
    if (!row) {
      res.status(404).json({ error: "That thread could not be found." });
      return;
    }
    const replies = await db.select({
      id: forumRepliesTable.id,
      threadId: forumRepliesTable.threadId,
      authorId: forumRepliesTable.authorId,
      body: forumRepliesTable.body,
      createdAt: forumRepliesTable.createdAt,
      username: usersTable.username,
      firstName: usersTable.firstName,
      displayName: playerProfilesTable.displayName,
      profileImageUrl: usersTable.profileImageUrl,
    }).from(forumRepliesTable)
      .innerJoin(usersTable, eq(usersTable.id, forumRepliesTable.authorId))
      .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, forumRepliesTable.authorId))
      .where(eq(forumRepliesTable.threadId, id))
      .orderBy(forumRepliesTable.id).limit(300);
    const thread = {
      ...row,
      ...userLabel(row, row.authorId),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      lastActivityAt: row.lastActivityAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      replyCount: replies.length,
    };
    res.json({
      thread,
      replies: replies.map((reply) => ({
        id: reply.id,
        threadId: reply.threadId,
        authorId: reply.authorId,
        body: reply.body,
        createdAt: reply.createdAt.toISOString(),
        ...userLabel(reply, reply.authorId),
        profileImageUrl: reply.profileImageUrl ?? null,
      })),
    });
  } catch (error) {
    req.log.error({ err: error, threadId: id }, "Could not read forum thread");
    res.status(500).json({ error: "This forum thread could not be loaded." });
  }
});

router.post("/forums/:threadId/replies", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to reply to forum threads." });
    return;
  }
  const id = Number(req.params.threadId);
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!Number.isSafeInteger(id) || id < 1 || body.length < 1 || body.length > 2000) {
    res.status(400).json({ error: "Enter a reply between 1 and 2,000 characters." });
    return;
  }
  const now = Date.now();
  if (now - (replyCooldown.get(req.user.id) ?? 0) < 1500) {
    res.status(429).json({ error: "Please slow down before posting another reply." });
    return;
  }
  try {
    const [thread] = await db.select().from(forumThreadsTable).where(eq(forumThreadsTable.id, id)).limit(1);
    if (!thread) {
      res.status(404).json({ error: "That thread could not be found." });
      return;
    }
    if (thread.status !== "open") {
      res.status(409).json({ error: "This thread is resolved and no longer accepts replies." });
      return;
    }
    const [created] = await db.insert(forumRepliesTable).values({ threadId: id, authorId: req.user.id, body }).returning();
    await db.update(forumThreadsTable).set({ lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(forumThreadsTable.id, id));
    replyCooldown.set(req.user.id, now);
    const [user] = await db.select({ username: usersTable.username, firstName: usersTable.firstName, profileImageUrl: usersTable.profileImageUrl })
      .from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
    const [profile] = await db.select({ displayName: playerProfilesTable.displayName })
      .from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id)).limit(1);
    res.status(201).json({ reply: {
      id: created.id, threadId: created.threadId, authorId: created.authorId,
      body: created.body, createdAt: created.createdAt.toISOString(),
      ...userLabel({ username: user?.username ?? null, firstName: user?.firstName ?? null, displayName: profile?.displayName ?? null }, req.user.id),
      profileImageUrl: user?.profileImageUrl ?? null,
    } });
  } catch (error) {
    req.log.error({ err: error, userId: req.user.id, threadId: id }, "Could not add forum reply");
    res.status(500).json({ error: "Reply could not be saved." });
  }
});

router.patch("/forums/:threadId", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to manage your thread." });
    return;
  }
  const id = Number(req.params.threadId);
  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({ error: "Invalid thread ID." });
    return;
  }
  try {
    const [thread] = await db.select().from(forumThreadsTable).where(eq(forumThreadsTable.id, id)).limit(1);
    if (!thread) { res.status(404).json({ error: "That thread could not be found." }); return; }
    if (thread.authorId !== req.user.id) { res.status(403).json({ error: "Only the thread's author can edit or resolve it." }); return; }

    const updates: Record<string, unknown> = { updatedAt: new Date(), lastActivityAt: new Date() };
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, "title") || Object.prototype.hasOwnProperty.call(req.body ?? {}, "body") || Object.prototype.hasOwnProperty.call(req.body ?? {}, "category")) {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : thread.title;
      const body = typeof req.body?.body === "string" ? req.body.body.trim() : thread.body;
      const category = typeof req.body?.category === "string" ? req.body.category : thread.category;
      if (title.length < 6 || title.length > 100) { res.status(400).json({ error: "Thread titles must be between 6 and 100 characters." }); return; }
      if (body.length < 20 || body.length > 5000) { res.status(400).json({ error: "Thread posts must be between 20 and 5,000 characters." }); return; }
      if (!CATEGORIES.includes(category as typeof CATEGORIES[number])) { res.status(400).json({ error: "Choose a valid forum category." }); return; }
      Object.assign(updates, { title, body, category });
    }
    if (req.body?.status !== undefined) {
      const status = req.body.status;
      if (!["open", "resolved"].includes(status)) { res.status(400).json({ error: "Choose Open or Resolved." }); return; }
      Object.assign(updates, { status, resolvedAt: status === "resolved" ? new Date() : null });
    }
    const [updated] = await db.update(forumThreadsTable).set(updates).where(eq(forumThreadsTable.id, id)).returning({ id: forumThreadsTable.id, status: forumThreadsTable.status, title: forumThreadsTable.title, body: forumThreadsTable.body, category: forumThreadsTable.category });
    res.json({ thread: updated });
  } catch (error) {
    req.log.error({ err: error, userId: req.user.id, threadId: id }, "Could not update forum thread");
    res.status(500).json({ error: "Thread could not be updated." });
  }
});

router.delete("/forums/:threadId", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to delete your thread." }); return; }
  const id = Number(req.params.threadId);
  if (!Number.isSafeInteger(id) || id < 1) { res.status(400).json({ error: "Invalid thread ID." }); return; }
  const [thread] = await db.select({ id: forumThreadsTable.id, authorId: forumThreadsTable.authorId }).from(forumThreadsTable).where(eq(forumThreadsTable.id, id)).limit(1);
  if (!thread) { res.status(404).json({ error: "That thread could not be found." }); return; }
  if (thread.authorId !== req.user.id) { res.status(403).json({ error: "Only the thread's author can delete it." }); return; }
  await db.delete(forumThreadsTable).where(eq(forumThreadsTable.id, id));
  res.json({ ok: true, id });
});

router.patch("/forums/:threadId/replies/:replyId", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to edit your reply." }); return; }
  const threadId = Number(req.params.threadId); const replyId = Number(req.params.replyId);
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!Number.isSafeInteger(threadId) || threadId < 1 || !Number.isSafeInteger(replyId) || replyId < 1 || body.length < 1 || body.length > 2000) {
    res.status(400).json({ error: "Enter a reply between 1 and 2,000 characters." }); return;
  }
  const [reply] = await db.select().from(forumRepliesTable).where(and(eq(forumRepliesTable.id, replyId), eq(forumRepliesTable.threadId, threadId))).limit(1);
  if (!reply) { res.status(404).json({ error: "That reply could not be found." }); return; }
  if (reply.authorId !== req.user.id) { res.status(403).json({ error: "Only the reply's author can edit it." }); return; }
  const [updated] = await db.update(forumRepliesTable).set({ body, createdAt: reply.createdAt }).where(eq(forumRepliesTable.id, replyId)).returning();
  await db.update(forumThreadsTable).set({ updatedAt: new Date(), lastActivityAt: new Date() }).where(eq(forumThreadsTable.id, threadId));
  res.json({ reply: { id: updated.id, threadId: updated.threadId, authorId: updated.authorId, body: updated.body, createdAt: updated.createdAt.toISOString() } });
});

router.delete("/forums/:threadId/replies/:replyId", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to delete your reply." }); return; }
  const threadId = Number(req.params.threadId); const replyId = Number(req.params.replyId);
  if (!Number.isSafeInteger(threadId) || threadId < 1 || !Number.isSafeInteger(replyId) || replyId < 1) { res.status(400).json({ error: "Invalid reply ID." }); return; }
  const [reply] = await db.select().from(forumRepliesTable).where(and(eq(forumRepliesTable.id, replyId), eq(forumRepliesTable.threadId, threadId))).limit(1);
  if (!reply) { res.status(404).json({ error: "That reply could not be found." }); return; }
  if (reply.authorId !== req.user.id) { res.status(403).json({ error: "Only the reply's author can delete it." }); return; }
  await db.delete(forumRepliesTable).where(eq(forumRepliesTable.id, replyId));
  await db.update(forumThreadsTable).set({ updatedAt: new Date(), lastActivityAt: new Date() }).where(eq(forumThreadsTable.id, threadId));
  res.json({ ok: true, id: replyId });
});

export default router;
