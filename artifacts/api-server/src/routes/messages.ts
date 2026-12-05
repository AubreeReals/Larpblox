import { db, conversationMessagesTable, friendRequestsTable, messageConversationsTable, messageParticipantsTable, playerProfilesTable, usersTable } from "@workspace/db";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";

const router: IRouter = Router();
const messageRate = new Map<string, number>();

async function findUserByUsername(username: string) {
  const [row] = await db.select().from(usersTable)
    .where(eq(sql<string>`lower(${usersTable.username})`, username.trim().toLowerCase())).limit(1);
  return row;
}

async function isFriend(a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const [row] = await db.select({ id: friendRequestsTable.id }).from(friendRequestsTable)
    .where(and(eq(friendRequestsTable.status, "accepted"), or(
      and(eq(friendRequestsTable.requesterId, a), eq(friendRequestsTable.recipientId, b)),
      and(eq(friendRequestsTable.requesterId, b), eq(friendRequestsTable.recipientId, a)),
    ))).limit(1);
  return !!row;
}

async function isParticipant(conversationId: number, userId: string) {
  const [membership] = await db.select({ userId: messageParticipantsTable.userId }).from(messageParticipantsTable)
    .where(and(eq(messageParticipantsTable.conversationId, conversationId), eq(messageParticipantsTable.userId, userId))).limit(1);
  return !!membership;
}

router.get("/messages/conversations", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to view messages." });
    return;
  }
  const memberships = await db.select({ conversationId: messageParticipantsTable.conversationId }).from(messageParticipantsTable)
    .where(eq(messageParticipantsTable.userId, req.user.id));
  const ids = [...new Set(memberships.map((item) => item.conversationId))];
  if (ids.length === 0) { res.json({ conversations: [] }); return; }
  const conversations = await db.select().from(messageConversationsTable).where(inArray(messageConversationsTable.id, ids)).orderBy(desc(messageConversationsTable.updatedAt));
  const participantRows = await db.select({ conversationId: messageParticipantsTable.conversationId, userId: usersTable.id, username: usersTable.username, firstName: usersTable.firstName, displayName: playerProfilesTable.displayName })
    .from(messageParticipantsTable)
    .innerJoin(usersTable, eq(usersTable.id, messageParticipantsTable.userId))
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, usersTable.id))
    .where(inArray(messageParticipantsTable.conversationId, ids));
  const messages = await db.select({ conversationId: conversationMessagesTable.conversationId, body: conversationMessagesTable.body, createdAt: conversationMessagesTable.createdAt })
    .from(conversationMessagesTable).where(inArray(conversationMessagesTable.conversationId, ids)).orderBy(desc(conversationMessagesTable.createdAt));
  res.json({ conversations: conversations.map((conversation) => ({
    id: conversation.id, title: conversation.title, isGroup: conversation.isGroup, updatedAt: conversation.updatedAt.toISOString(),
    participants: participantRows.filter((person) => person.conversationId === conversation.id).map((person) => ({ userId: person.userId, username: person.username ?? "player", displayName: person.displayName ?? person.firstName ?? person.username ?? "Player" })),
    lastMessage: messages.find((message) => message.conversationId === conversation.id)?.body ?? "No messages yet",
  })) });
});

router.post("/messages/conversations", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to start a conversation." });
    return;
  }
  const rawUsers = req.body?.usernames;
  if (!Array.isArray(rawUsers) || rawUsers.length < 1 || rawUsers.length > 9 || rawUsers.some((name: unknown) => typeof name !== "string" || name.trim().length < 1 || name.trim().length > 40)) {
    res.status(400).json({ error: "Enter between 1 and 9 friend usernames." });
    return;
  }
  const usernames = [...new Set((rawUsers as string[]).map((name) => name.trim()).filter(Boolean))];
  if (usernames.length === 0) { res.status(400).json({ error: "Add at least one friend." }); return; }
  const targets: NonNullable<Awaited<ReturnType<typeof findUserByUsername>>>[] = [];
  for (const username of usernames) {
    const target = await findUserByUsername(username);
    if (!target?.username) { res.status(404).json({ error: `Player @${username} was not found.` }); return; }
    if (target.id === req.user.id) { res.status(400).json({ error: "You don't need to add yourself to a conversation." }); return; }
    if (!(await isFriend(req.user.id, target.id))) { res.status(403).json({ error: `@${target.username} is not your friend. Add them as a friend first.` }); return; }
    if (targets.some((candidate) => candidate.id === target.id)) continue;
    targets.push(target);
  }
  const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 80) : "";
  const isGroup = targets.length > 1;
  try {
    const conversation = await db.transaction(async (tx) => {
      const [created] = await tx.insert(messageConversationsTable).values({ ownerId: req.user.id, title: title || null, isGroup }).returning();
      await tx.insert(messageParticipantsTable).values([req.user.id, ...targets.map((target) => target.id)].map((userId) => ({ conversationId: created.id, userId }))).onConflictDoNothing();
      return created;
    });
    res.status(201).json({ conversation: { id: conversation.id, title: conversation.title, isGroup: conversation.isGroup, createdAt: conversation.createdAt.toISOString() } });
  } catch (error) {
    req.log.error({ err: error }, "Could not create conversation");
    res.status(500).json({ error: "The conversation could not be created." });
  }
});

router.get("/messages/conversations/:id/messages", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to read messages." }); return; }
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !(await isParticipant(id, req.user.id))) { res.status(404).json({ error: "Conversation not found." }); return; }
  const rows = await db.select({ id: conversationMessagesTable.id, body: conversationMessagesTable.body, createdAt: conversationMessagesTable.createdAt, senderId: usersTable.id, username: usersTable.username, firstName: usersTable.firstName, displayName: playerProfilesTable.displayName })
    .from(conversationMessagesTable).innerJoin(usersTable, eq(usersTable.id, conversationMessagesTable.senderId))
    .leftJoin(playerProfilesTable, eq(playerProfilesTable.userId, usersTable.id))
    .where(eq(conversationMessagesTable.conversationId, id)).orderBy(asc(conversationMessagesTable.createdAt)).limit(100);
  res.json({ messages: rows.map((message) => ({ id: message.id, body: message.body, senderId: message.senderId, username: message.username ?? "player", displayName: message.displayName ?? message.firstName ?? message.username ?? "Player", createdAt: message.createdAt.toISOString() })) });
});

router.post("/messages/conversations/:id/messages", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in to send messages." }); return; }
  const id = Number(req.params.id);
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!Number.isSafeInteger(id) || id < 1 || !(await isParticipant(id, req.user.id))) { res.status(404).json({ error: "Conversation not found." }); return; }
  if (!body || body.length > 1500) { res.status(400).json({ error: "Messages must contain 1–1500 characters." }); return; }
  const now = Date.now();
  if (now - (messageRate.get(req.user.id) ?? 0) < 650) { res.status(429).json({ error: "Please slow down before sending another message." }); return; }
  const [created] = await db.insert(conversationMessagesTable).values({ conversationId: id, senderId: req.user.id, body }).returning();
  await db.update(messageConversationsTable).set({ updatedAt: new Date() }).where(eq(messageConversationsTable.id, id));
  messageRate.set(req.user.id, now);
  const [user] = await db.select({ username: usersTable.username, firstName: usersTable.firstName }).from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  const [profile] = await db.select({ displayName: playerProfilesTable.displayName }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, req.user.id)).limit(1);
  res.status(201).json({ message: { id: created.id, body: created.body, senderId: req.user.id, username: user?.username ?? "player", displayName: profile?.displayName ?? user?.firstName ?? user?.username ?? "Player", createdAt: created.createdAt.toISOString() } });
});

export default router;
