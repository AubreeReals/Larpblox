export type PresenceGame = "Crossroads" | "Rocket Arena" | "Sword Fight on the Heights IV" | null;

interface PresenceRecord {
  lastSeenAt: number;
  game: PresenceGame;
  /** The server (room) the player is in, so friends can join them directly. */
  serverCode: string | null;
}

const PRESENCE_TTL_MS = 75_000;
const presenceByUserId = new Map<string, PresenceRecord>();

export function touchUserPresence(userId: string, game: PresenceGame, serverCode: string | null = null, now = Date.now()): void {
  presenceByUserId.set(userId, { lastSeenAt: now, game, serverCode: game ? serverCode : null });
  // Keep the process-local cache bounded if it ever sees a large number of users.
  if (presenceByUserId.size > 2_000) {
    for (const [id, entry] of presenceByUserId) {
      if (now - entry.lastSeenAt > PRESENCE_TTL_MS * 4) presenceByUserId.delete(id);
    }
  }
}

export function readUserPresence(userId: string, now = Date.now()): { online: boolean; game: PresenceGame; serverCode: string | null } {
  const entry = presenceByUserId.get(userId);
  if (!entry || now - entry.lastSeenAt > PRESENCE_TTL_MS) {
    if (entry) presenceByUserId.delete(userId);
    return { online: false, game: null, serverCode: null };
  }
  return { online: true, game: entry.game, serverCode: entry.serverCode };
}
