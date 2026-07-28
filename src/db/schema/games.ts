import { sql } from 'drizzle-orm'
import { pgTable, uuid, varchar, integer, timestamp } from 'drizzle-orm/pg-core'
import { rooms } from './rooms'
import { users } from './users'

export const games = pgTable('games', {
  id: uuid('id').defaultRandom().primaryKey(),
  roomId: uuid('room_id').notNull().references(() => rooms.id),
  gameMode: varchar('game_mode', { length: 20 }).notNull(),
  totalRounds: integer('total_rounds'),
  deckCount: integer('deck_count').notNull().default(1),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  winnerId: uuid('winner_id').references(() => users.id),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().default(sql`now()`),
  endedAt: timestamp('ended_at', { withTimezone: true }),
})
