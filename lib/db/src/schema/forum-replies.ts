import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { forumThreadsTable } from "./forum-threads";
import { usersTable } from "./users";

export const forumRepliesTable = pgTable("forum_replies", {
  id: serial("id").primaryKey(),
  threadId: integer("thread_id").notNull().references(() => forumThreadsTable.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("forum_replies_thread_idx").on(table.threadId, table.id),
]);

export type ForumReply = typeof forumRepliesTable.$inferSelect;
