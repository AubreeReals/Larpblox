import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const sessionsTable = pgTable("sessions", {
  sid: text("sid").primaryKey(),
  sess: jsonb("sess").$type<Record<string, unknown>>().notNull(),
  expire: timestamp("expire", { withTimezone: true }).notNull(),
});

export type Session = typeof sessionsTable.$inferSelect;
