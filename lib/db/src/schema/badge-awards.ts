import { index, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const badgeAwardsTable = pgTable("badge_awards", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  gameId: text("game_id").notNull().default("crossroads"),
  badgeId: text("badge_id").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("badge_awards_user_game_badge_uq").on(table.userId, table.gameId, table.badgeId),
  index("badge_awards_awarded_at_idx").on(table.awardedAt),
  index("badge_awards_badge_idx").on(table.badgeId),
]);

export type BadgeAward = typeof badgeAwardsTable.$inferSelect;
