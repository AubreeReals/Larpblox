import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { messageConversationsTable } from "./message-conversations";
import { usersTable } from "./users";

export const conversationMessagesTable = pgTable("conversation_messages", {
  id: integer("id").generatedByDefaultAsIdentity().primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => messageConversationsTable.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export type ConversationMessageRecord = typeof conversationMessagesTable.$inferSelect;
