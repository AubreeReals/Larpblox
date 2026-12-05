import { index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** First authenticated visit per user/game, used as the denominator for badge rarity. */
export const gameVisitorsTable = pgTable("game_visitors", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  gameId: text("game_id").notNull(),
  firstVisitedAt: timestamp("first_visited_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("game_visitors_user_game_uq").on(table.userId, table.gameId),
  index("game_visitors_game_idx").on(table.gameId),
]);

export type GameVisitor = typeof gameVisitorsTable.$inferSelect;