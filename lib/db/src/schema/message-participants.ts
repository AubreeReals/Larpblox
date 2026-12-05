import { integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { messageConversationsTable } from "./message-conversations";
import { usersTable } from "./users";

export const messageParticipantsTable = pgTable("message_participants", {
  conversationId: integer("conversation_id").notNull().references(() => messageConversationsTable.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.conversationId, table.userId] })]);
export type MessageParticipantRecord = typeof messageParticipantsTable.$inferSelect;
