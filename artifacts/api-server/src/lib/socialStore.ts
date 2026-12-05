import { pool } from '@workspace/db';

/**
 * Social graph beyond plain friends: blocking, following and best friends.
 *
 * Tables are created on first use (CREATE TABLE IF NOT EXISTS) so no schema push is needed.
 * All ids are the same text user ids used by users / friend_requests.
 */
let ready: Promise<void> | null = null;

export function ensureSocialTables(): Promise<void> {
  if (!ready) {
    const attempt: Promise<void> = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_blocks (
          blocker_id text NOT NULL,
          blocked_id text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (blocker_id, blocked_id)
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_follows (
          follower_id text NOT NULL,
          followed_id text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (follower_id, followed_id)
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS best_friend_requests (
          id serial PRIMARY KEY,
          requester_id text NOT NULL,
          recipient_id text NOT NULL,
          status text NOT NULL DEFAULT 'pending',
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (requester_id, recipient_id)
        )`);
      await pool.query('CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks (blocked_id)');
      await pool.query('CREATE INDEX IF NOT EXISTS user_follows_followed_idx ON user_follows (followed_id)');
      await pool.query('CREATE INDEX IF NOT EXISTS best_friend_recipient_idx ON best_friend_requests (recipient_id, status)');
    })().catch((error) => {
      ready = null;
      throw error;
    });
    ready = attempt;
  }
  return ready;
}

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  await ensureSocialTables();
  const result = await pool.query(
    'SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1',
    [a, b],
  );
  return (result.rowCount ?? 0) > 0;
}
