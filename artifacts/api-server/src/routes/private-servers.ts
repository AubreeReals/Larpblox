import { randomBytes } from "node:crypto";
import {
  CreatePrivateServerResponse,
  InvitePlayerToPrivateServerBody,
  InvitePlayerToPrivateServerParams,
  InvitePlayerToPrivateServerResponse,
} from "@workspace/api-zod";
import {
  db,
  playerProfilesTable,
  privateServerBansTable,
  privateServerInvitesTable,
  privateServersTable,
  usersTable,
} from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { kickPrivateServerMember, shutdownPrivateServer } from "../lib/multiplayer";

const router: IRouter = Router();
const normalizeCode = (value: string) => value.trim().toUpperCase();

router.get("/private-servers", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to manage private servers." });
    return;
  }
  const requestedGame = req.query.game === "rocket-arena" ? "rocket-arena" : req.query.game === "sfoth" ? "sfoth" : "crossroads";
  const expectedPrefix = requestedGame === "rocket-arena" ? "RA-" : requestedGame === "sfoth" ? "SF-" : "XR-";
  const servers = await db.select({ code: privateServersTable.code, createdAt: privateServersTable.createdAt })
    .from(privateServersTable).where(eq(privateServersTable.ownerId, req.user.id))
    .orderBy(desc(privateServersTable.createdAt));
  res.json({ servers: servers.filter((server) => server.code.startsWith(expectedPrefix)).map((server) => ({ code: server.code, createdAt: server.createdAt.toISOString() })) });
});

router.post("/private-servers", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to create a private server." });
    return;
  }
  const gameId = req.body?.gameId === "rocket-arena" ? "rocket-arena" : req.body?.gameId === "sfoth" ? "sfoth" : "crossroads";
  const prefix = gameId === "rocket-arena" ? "RA" : gameId === "sfoth" ? "SF" : "XR";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = `${prefix}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const [server] = await db.insert(privateServersTable).values({ code, ownerId: req.user.id }).onConflictDoNothing().returning();
    if (server) {
      res.status(201).json(CreatePrivateServerResponse.parse({ code: server.code, createdAt: server.createdAt.toISOString() }));
      return;
    }
  }
  res.status(503).json({ error: "A private server could not be created. Try again." });
});

router.post("/private-servers/:code/invites", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to invite a player." });
    return;
  }
  const params = InvitePlayerToPrivateServerParams.safeParse(req.params);
  const parsed = InvitePlayerToPrivateServerBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Enter a valid username and server code." });
    return;
  }
  const code = normalizeCode(params.data.code);
  const [server] = await db.select().from(privateServersTable).where(and(eq(privateServersTable.code, code), eq(privateServersTable.ownerId, req.user.id))).limit(1);
  if (!server) {
    res.status(404).json({ error: "Private server not found." });
    return;
  }
  const [target] = await db.select().from(usersTable)
    .where(eq(sql<string>`lower(${usersTable.username})`, parsed.data.username.trim().toLowerCase())).limit(1);
  if (!target?.username) {
    res.status(404).json({ error: "Player not found." });
    return;
  }
  if (target.id === req.user.id) {
    res.status(400).json({ error: "You already own this private server." });
    return;
  }
  const [ban] = await db.select({ bannedUserId: privateServerBansTable.bannedUserId }).from(privateServerBansTable)
    .where(and(eq(privateServerBansTable.serverCode, code), eq(privateServerBansTable.bannedUserId, target.id))).limit(1);
  if (ban) {
    res.status(409).json({ error: "This player is banned from the private server. Unban them before inviting." });
    return;
  }
  const [invite] = await db.insert(privateServerInvitesTable).values({ serverCode: code, invitedUserId: target.id }).onConflictDoNothing().returning();
  if (!invite) {
    res.status(200).json({ username: target.username, displayName: target.firstName ?? target.username, createdAt: new Date().toISOString(), alreadyInvited: true });
    return;
  }
  const [profile] = await db.select({ displayName: playerProfilesTable.displayName }).from(playerProfilesTable).where(eq(playerProfilesTable.userId, target.id)).limit(1);
  res.status(201).json(InvitePlayerToPrivateServerResponse.parse({ username: target.username, displayName: profile?.displayName ?? target.firstName ?? target.username, createdAt: invite.createdAt.toISOString() }));
});

router.post("/private-servers/:code/bans", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to manage private servers." });
    return;
  }
  const code = typeof req.params.code === "string" ? normalizeCode(req.params.code) : "";
  const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
  if (!/^(XR|RA)-[A-F0-9]{8}$/.test(code) || username.length < 1 || username.length > 40) {
    res.status(400).json({ error: "Enter a valid server and username." });
    return;
  }
  const [server] = await db.select().from(privateServersTable).where(and(eq(privateServersTable.code, code), eq(privateServersTable.ownerId, req.user.id))).limit(1);
  if (!server) {
    res.status(404).json({ error: "Private server not found." });
    return;
  }
  const [target] = await db.select().from(usersTable).where(eq(sql<string>`lower(${usersTable.username})`, username.toLowerCase())).limit(1);
  if (!target?.username) {
    res.status(404).json({ error: "Player not found." });
    return;
  }
  if (target.id === req.user.id) {
    res.status(400).json({ error: "You cannot ban yourself from your own server." });
    return;
  }
  await db.insert(privateServerBansTable).values({ serverCode: code, bannedUserId: target.id, bannedByUserId: req.user.id }).onConflictDoNothing();
  await db.delete(privateServerInvitesTable).where(and(eq(privateServerInvitesTable.serverCode, code), eq(privateServerInvitesTable.invitedUserId, target.id)));
  kickPrivateServerMember(code, target.id, "You were removed from this private server.");
  res.json({ ok: true, username: target.username });
});

router.delete("/private-servers/:code", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to shut down a private server." });
    return;
  }
  const code = typeof req.params.code === "string" ? normalizeCode(req.params.code) : "";
  if (!/^(XR|RA)-[A-F0-9]{8}$/.test(code)) {
    res.status(400).json({ error: "Invalid private server code." });
    return;
  }
  const [server] = await db.select().from(privateServersTable).where(and(eq(privateServersTable.code, code), eq(privateServersTable.ownerId, req.user.id))).limit(1);
  if (!server) {
    res.status(404).json({ error: "Private server not found or you are not its owner." });
    return;
  }
  shutdownPrivateServer(code, "The owner shut down this private server.");
  await db.delete(privateServersTable).where(eq(privateServersTable.code, code));
  res.json({ ok: true, code });
});

export default router;
