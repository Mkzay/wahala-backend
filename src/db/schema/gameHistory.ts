import { sql } from 'drizzle-orm'
import { pgTable, uuid, varchar, integer, timestamp } from 'drizzle-orm/pg-core'
import { games } from './games'
import { users } from './users'

export const gameHistory = pgTable('game_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  gameId: uuid('game_id').notNull().references(() => games.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  position: integer('position').notNull(),
  gameMode: varchar('game_mode', { length: 20 }).notNull(),
  playerCount: integer('player_count').notNull(),
  xpEarned: integer('xp_earned').notNull().default(0),
  coinsEarned: integer('coins_earned').notNull().default(0),
  classMostUsed: varchar('class_most_used', { length: 20 }),
  playedAt: timestamp('played_at', { withTimezone: true }).notNull().default(sql`now()`),
})
