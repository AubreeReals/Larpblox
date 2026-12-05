import { randomUUID } from 'node:crypto';
import { pool } from '@workspace/db';

/**
 * Database-backed storage for profile media (banner, background, death sound).
 *
 * Why this exists: the previous implementation required a Replit Object Storage
 * bucket (PRIVATE_OBJECT_DIR + the Replit sidecar). When that bucket isn't
 * provisioned, or the sidecar token is rejected, every upload failed with
 * "The file could not be uploaded to profile storage."
 *
 * Files here are limited to 10 MB (images) / 4 MB (audio), so a bytea column in
 * the project's existing Postgres database is perfectly adequate, survives
 * redeploys/autoscale, and needs no extra setup. The table is created on first use
 * so no `drizzle-kit push` is required.
 *
 * The object path format (`/objects/uploads/<ownerId>/<uuid>`) is intentionally
 * identical to the old bucket paths, so profile validation and the client keep working.
 */

export interface StoredProfileMedia {
  objectPath: string;
  ownerId: string;
  contentType: string;
  size: number;
  isPublic: boolean;
  data: Buffer;
}

let tableReady: Promise<void> | null = null;

function ensureTable(): Promise<void> {
  if (!tableReady) {
    const attempt: Promise<void> = pool
      .query(`
        CREATE TABLE IF NOT EXISTS profile_media (
          object_path  text PRIMARY KEY,
          owner_id     text NOT NULL,
          content_type text NOT NULL,
          size         integer NOT NULL,
          is_public    boolean NOT NULL DEFAULT false,
          data         bytea NOT NULL,
          created_at   timestamptz NOT NULL DEFAULT now()
        )
      `)
      .then(() => pool.query('CREATE INDEX IF NOT EXISTS profile_media_owner_idx ON profile_media (owner_id)'))
      .then(() => undefined)
      .catch((error) => {
        tableReady = null; // allow a retry on the next request
        throw error;
      });
    tableReady = attempt;
  }
  return tableReady;
}

export async function saveProfileMedia(
  ownerId: string,
  contentType: string,
  contents: Buffer,
): Promise<string> {
  await ensureTable();
  const objectPath = `/objects/uploads/${encodeURIComponent(ownerId)}/${randomUUID()}`;
  await pool.query(
    'INSERT INTO profile_media (object_path, owner_id, content_type, size, data) VALUES ($1, $2, $3, $4, $5)',
    [objectPath, ownerId, contentType, contents.length, contents],
  );
  return objectPath;
}

export async function getProfileMedia(objectPath: string): Promise<StoredProfileMedia | null> {
  await ensureTable();
  const result = await pool.query(
    'SELECT object_path, owner_id, content_type, size, is_public, data FROM profile_media WHERE object_path = $1',
    [objectPath],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    objectPath: row.object_path,
    ownerId: row.owner_id,
    contentType: row.content_type,
    size: Number(row.size),
    isPublic: !!row.is_public,
    data: row.data as Buffer,
  };
}

export async function makeProfileMediaPublic(objectPath: string): Promise<void> {
  await ensureTable();
  await pool.query('UPDATE profile_media SET is_public = true WHERE object_path = $1', [objectPath]);
}
