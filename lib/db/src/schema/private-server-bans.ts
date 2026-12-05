import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { privateServersTable } from "./private-servers";
import { usersTable } from "./users";

export const privateServerBansTable = pgTable(
  "private_server_bans",
  {
    serverCode: text("server_code").notNull().references(() => privateServersTable.code, { onDelete: "cascade" }),
    bannedUserId: text("banned_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    bannedByUserId: text("banned_by_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.serverCode, table.bannedUserId] })],
);

export type PrivateServerBanRecord = typeof privateServerBansTable.$inferSelect;
