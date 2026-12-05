import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { privateServersTable } from "./private-servers";
import { usersTable } from "./users";

export const privateServerInvitesTable = pgTable(
  "private_server_invites",
  {
    serverCode: text("server_code")
      .notNull()
      .references(() => privateServersTable.code, { onDelete: "cascade" }),
    invitedUserId: text("invited_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.serverCode, table.invitedUserId] }),
  ],
);

export type PrivateServerInviteRecord =
  typeof privateServerInvitesTable.$inferSelect;
