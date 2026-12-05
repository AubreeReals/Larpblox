import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const friendRequestsTable = pgTable(
  "friend_requests",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<"pending" | "accepted" | "declined">()
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("friend_requests_pair_unique").on(
      table.requesterId,
      table.recipientId,
    ),
    check(
      "friend_requests_no_self",
      sql`${table.requesterId} <> ${table.recipientId}`,
    ),
    check(
      "friend_requests_status_valid",
      sql`${table.status} in ('pending', 'accepted', 'declined')`,
    ),
  ],
);

export type FriendRequestRecord = typeof friendRequestsTable.$inferSelect;
