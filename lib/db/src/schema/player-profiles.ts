import {
  pgTable,
  text,
  timestamp,
  boolean,
  real,
  integer,
  jsonb,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const playerProfilesTable = pgTable("player_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  femaleBody: boolean("female_body").notNull().default(false),
  headColor: text("head_color").notNull().default("#F5CD30"),
  torsoColor: text("torso_color").notNull().default("#0D69AC"),
  leftArmColor: text("left_arm_color").notNull().default("#F5CD30"),
  rightArmColor: text("right_arm_color").notNull().default("#F5CD30"),
  leftLegColor: text("left_leg_color").notNull().default("#287F47"),
  rightLegColor: text("right_leg_color").notNull().default("#287F47"),
  maxFramerate: integer("max_framerate").notNull().default(60),
  pronouns: text("pronouns").notNull().default(""),
  theme: text("theme").notNull().default("light"),
  bio: text("bio").notNull().default(""),
  bannerPath: text("banner_path"),
  backgroundPath: text("background_path"),
  deathSoundPath: text("death_sound_path"),
  deathSoundDuration: real("death_sound_duration"),
  crossroadsCurrency: integer("crossroads_currency").notNull().default(0),
  crossroadsBadges: jsonb("crossroads_badges").$type<string[]>().notNull().default([]),
  catalogOwnedItems: jsonb("catalog_owned_items").$type<string[]>().notNull().default([]),
  catalogEquipped: jsonb("catalog_equipped").$type<Record<string, string | string[] | null>>().notNull().default({ head: null, face: null, shirt: null, pants: null, hat: [], hair: [], emote: ["emote-point"], icon: "icon-player-avatar" }),
  catalogAccessoryColors: jsonb("catalog_accessory_colors").$type<Record<string, string>>().notNull().default({}),
  deathEffect: text("death_effect").notNull().default("bricks"),
  nameColor: text("name_color").notNull().default("#FFFFFF"),
  favoriteGameIds: jsonb("favorite_game_ids").$type<string[]>().notNull().default([]),
  showFavoriteGames: boolean("show_favorite_games").notNull().default(true),
  favoriteBadgeIds: jsonb("favorite_badge_ids").$type<string[]>().notNull().default([]),
  removedBadgeIds: jsonb("removed_badge_ids").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type PlayerProfileRecord = typeof playerProfilesTable.$inferSelect;
