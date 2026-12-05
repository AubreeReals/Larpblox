import {
  ListFriendRequestsResponse,
  RespondToFriendRequestBody,
  RespondToFriendRequestParams,
  RespondToFriendRequestResponse,
  SendFriendRequestBody,
  SendFriendRequestResponse,
} from "@workspace/api-zod";
import {
  db,
  friendRequestsTable,
  usersTable,
} from "@workspace/db";
import {
  and,
  desc,
  eq,
  inArray,
  or,
  sql,
} from "drizzle-orm";
import { Router, type IRouter } from "express";
import { isBlockedEitherWay } from "../lib/socialStore";

const router: IRouter = Router();

async function findUser(username: string) {
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(sql<string>`lower(${usersTable.username})`, username.toLowerCase()))
    .limit(1);
  return user;
}

function requestView(
  request: typeof friendRequestsTable.$inferSelect,
  currentUserId: string,
  otherUser: typeof usersTable.$inferSelect,
) {
  return {
    id: request.id,
    username: otherUser.username ?? "",
    displayName:
      otherUser.firstName ??
      otherUser.username ??
      "Player",
    profileImageUrl: otherUser.profileImageUrl,
    status: request.status,
    direction:
      request.status === "accepted"
        ? "friend"
        : request.requesterId === currentUserId
          ? "outgoing"
          : "incoming",
  };
}

router.get("/friend-requests", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to view friend requests." });
    return;
  }

  const requests = await db
    .select()
    .from(friendRequestsTable)
    .where(
      and(
        or(
          eq(friendRequestsTable.requesterId, req.user.id),
          eq(friendRequestsTable.recipientId, req.user.id),
        ),
        or(
          eq(friendRequestsTable.status, "pending"),
          eq(friendRequestsTable.status, "accepted"),
        ),
      ),
    )
    .orderBy(desc(friendRequestsTable.createdAt))
    .limit(50);

  const otherIds = [
    ...new Set(
      requests.map((request) =>
        request.requesterId === req.user.id
          ? request.recipientId
          : request.requesterId,
      ),
    ),
  ];
  const otherUsers =
    otherIds.length > 0
      ? await db
          .select()
          .from(usersTable)
          .where(inArray(usersTable.id, otherIds))
      : [];
  const usersById = new Map(otherUsers.map((user) => [user.id, user]));
  const response = requests.flatMap((request) => {
    const otherUser = usersById.get(
      request.requesterId === req.user.id
        ? request.recipientId
        : request.requesterId,
    );
    return otherUser ? [requestView(request, req.user.id, otherUser)] : [];
  });

  res.json(ListFriendRequestsResponse.parse(response));
});

router.post("/friend-requests", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to send a friend request." });
    return;
  }

  const parsed = SendFriendRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid username." });
    return;
  }

  const target = await findUser(parsed.data.username.trim());
  if (!target?.username) {
    res.status(404).json({ error: "Player not found." });
    return;
  }
  if (target.id === req.user.id) {
    res.status(400).json({ error: "You cannot friend yourself." });
    return;
  }

  if (await isBlockedEitherWay(req.user.id, target.id)) {
    res.status(403).json({ error: "You cannot send a friend request to this player." });
    return;
  }

  const pairLockKey = [req.user.id, target.id].sort().join(":");
  const result = await db.transaction(async (tx) => {
    // Serialize requests for this pair so a simultaneous reciprocal request
    // cannot create two pending rows.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${pairLockKey}, 0))`,
    );
    const [existingSame] = await tx
      .select()
      .from(friendRequestsTable)
      .where(
        and(
          eq(friendRequestsTable.requesterId, req.user.id),
          eq(friendRequestsTable.recipientId, target.id),
        ),
      )
      .limit(1);
    const [existingReverse] = await tx
      .select()
      .from(friendRequestsTable)
      .where(
        and(
          eq(friendRequestsTable.requesterId, target.id),
          eq(friendRequestsTable.recipientId, req.user.id),
        ),
      )
      .limit(1);

    if (existingSame?.status === "accepted") return { request: existingSame };
    if (existingReverse?.status === "accepted") return { request: existingReverse };
    if (existingSame?.status === "pending") {
      return { request: existingSame };
    }
    if (existingReverse?.status === "pending") {
      const [accepted] = await tx
        .update(friendRequestsTable)
        .set({ status: "accepted", updatedAt: new Date() })
        .where(eq(friendRequestsTable.id, existingReverse.id))
        .returning();
      return { request: accepted };
    }

    if (existingSame) {
      const [request] = await tx
        .update(friendRequestsTable)
        .set({ status: "pending", createdAt: new Date(), updatedAt: new Date() })
        .where(eq(friendRequestsTable.id, existingSame.id))
        .returning();
      return { request };
    }
    if (existingReverse) {
      const [request] = await tx
        .update(friendRequestsTable)
        .set({
          requesterId: req.user.id,
          recipientId: target.id,
          status: "pending",
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(friendRequestsTable.id, existingReverse.id))
        .returning();
      return { request };
    }

    const [request] = await tx
      .insert(friendRequestsTable)
      .values({ requesterId: req.user.id, recipientId: target.id })
      .returning();
    return { request };
  });

  if ("error" in result) {
    res.status(409).json({ error: result.error });
    return;
  }
  const request = result.request;

  if (!request) {
    res.status(500).json({ error: "Friend request could not be saved." });
    return;
  }

  res.status(201).json(
    SendFriendRequestResponse.parse(
      requestView(request, req.user.id, target),
    ),
  );
});

router.patch("/friend-requests/:id", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Sign in to respond to friend requests." });
    return;
  }

  const params = RespondToFriendRequestParams.safeParse(req.params);
  const parsed = RespondToFriendRequestBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose whether to accept or decline." });
    return;
  }

  const [request] = await db
    .update(friendRequestsTable)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(
      and(
        eq(friendRequestsTable.id, params.data.id),
        eq(friendRequestsTable.recipientId, req.user.id),
        eq(friendRequestsTable.status, "pending"),
      ),
    )
    .returning();

  if (!request) {
    res.status(404).json({ error: "Incoming friend request not found." });
    return;
  }

  const [otherUser] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, request.requesterId))
    .limit(1);
  if (!otherUser) {
    res.status(404).json({ error: "Player not found." });
    return;
  }

  res.json(
    RespondToFriendRequestResponse.parse(
      requestView(request, req.user.id, otherUser),
    ),
  );
});

export default router;
