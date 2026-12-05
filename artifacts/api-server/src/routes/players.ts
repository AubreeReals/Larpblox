import {
  GetPublicPlayerProfileParams,
  GetPublicPlayerProfileResponse,
  SearchPlayersQueryParams,
  SearchPlayersResponse,
} from "@workspace/api-zod";
import {
  db,
  friendRequestsTable,
  playerProfilesTable,
  usersTable,
} from "@workspace/db";
import { and, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";

const router: IRouter = Router();

const DEFAULT_APPEARANCE = {
  femaleBody: false,
  headColor: "#F5CD30",
  torsoColor: "#0D69AC",
  leftArmColor: "#F5CD30",
  rightArmColor: "#F5CD30",
  leftLegColor: "#287F47",
  rightLegColor: "#287F47",
};

function searchPattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, "\\$&")}%`;
}

async function ensureProfile(user: {
  id: string;
  username: string | null;
  firstName: string | null;
}) {
  await db
    .insert(playerProfilesTable)
    .values({
      userId: user.id,
      displayName: user.firstName ?? user.username ?? "Player",
      ...DEFAULT_APPEARANCE,
    })
    .onConflictDoNothing();

  const [profile] = await db
    .select()
    .from(playerProfilesTable)
    .where(eq(playerProfilesTable.userId, user.id));
  return profile;
}

router.get("/players/search", async (req, res): Promise<void> => {
  const parsed = SearchPlayersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a player name to search." });
    return;
  }

  const query = parsed.data.q.trim();
  if (!query) {
    res.status(400).json({ error: "Enter a player name to search." });
    return;
  }

  const pattern = searchPattern(query);
  const matches = await db
    .select({
      username: usersTable.username,
      firstName: usersTable.firstName,
      displayName: playerProfilesTable.displayName,
      profileImageUrl: usersTable.profileImageUrl,
    })
    .from(usersTable)
    .leftJoin(
      playerProfilesTable,
      eq(playerProfilesTable.userId, usersTable.id),
    )
    .where(
      and(
        isNotNull(usersTable.username),
        or(
          ilike(usersTable.username, pattern),
          ilike(playerProfilesTable.displayName, pattern),
          ilike(usersTable.firstName, pattern),
        ),
      ),
    )
    .limit(12);

  const results = matches
    .filter(
      (
        player,
      ): player is typeof player & { username: string } =>
        player.username !== null,
    )
    .map((player) => ({
      username: player.username,
      displayName: player.displayName ?? player.firstName ?? player.username,
      profileImageUrl: player.profileImageUrl,
    }));

  res.json(SearchPlayersResponse.parse(results));
});

router.get("/players/:username", async (req, res): Promise<void> => {
  const params = GetPublicPlayerProfileParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Enter a valid username." });
    return;
  }

  const username = params.data.username.trim();
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(sql<string>`lower(${usersTable.username})`, username.toLowerCase()))
    .limit(1);

  if (!user || !user.username) {
    res.status(404).json({ error: "Player not found." });
    return;
  }

  const profile = await ensureProfile(user);
  if (!profile) {
    res.status(500).json({ error: "Player profile could not be loaded." });
    return;
  }

  let relationship: "self" | "friends" | "incoming" | "outgoing" | "none" =
    "none";
  let friendRequestId: number | null = null;

  if (req.isAuthenticated()) {
    if (req.user.id === user.id) {
      relationship = "self";
    } else {
      const [request] = await db
        .select()
        .from(friendRequestsTable)
        .where(
          or(
            and(
              eq(friendRequestsTable.requesterId, req.user.id),
              eq(friendRequestsTable.recipientId, user.id),
            ),
            and(
              eq(friendRequestsTable.requesterId, user.id),
              eq(friendRequestsTable.recipientId, req.user.id),
            ),
          ),
        )
        .limit(1);

      if (request && request.status !== "declined") {
        friendRequestId = request.id;
        relationship =
          request.status === "accepted"
            ? "friends"
            : request.requesterId === req.user.id
              ? "outgoing"
              : "incoming";
      }
    }
  }

  res.json(
    GetPublicPlayerProfileResponse.parse({
      username: user.username,
      displayName: profile.displayName,
      profileImageUrl: user.profileImageUrl,
      pronouns: profile.pronouns,
      bio: profile.bio,
      appearance: {
        femaleBody: profile.femaleBody,
        headColor: profile.headColor,
        torsoColor: profile.torsoColor,
        leftArmColor: profile.leftArmColor,
        rightArmColor: profile.rightArmColor,
        leftLegColor: profile.leftLegColor,
        rightLegColor: profile.rightLegColor,
      },
      bannerPath: profile.bannerPath,
      backgroundPath: profile.backgroundPath,
      deathEffect: profile.deathEffect === "collapse" ? "collapse" : "bricks",
      relationship,
      friendRequestId,
      crossroadsBadges: Array.isArray(profile.crossroadsBadges) ? profile.crossroadsBadges : [],
    }),
  );
});

export default router;
