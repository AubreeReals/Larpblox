import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const gameStatsTable = pgTable("game_stats", {
  gameId: text("game_id").primaryKey(),
  totalVisits: integer("total_visits").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUpdatedAt: timestamp("last_updated_at", { withTimezone: true }).notNull().defaultNow(),
});