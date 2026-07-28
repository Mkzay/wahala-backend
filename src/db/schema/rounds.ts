import { sql } from 'drizzle-orm'
import { pgTable, uuid, integer, varchar, timestamp } from 'drizzle-orm/pg-core'
import { games } from './games'
import { users } from './users'

export const rounds = pgTable('rounds', {
  id: uuid('id').defaultRandom().primaryKey(),
  gameId: uuid('game_id').notNull().references(() => games.id, { onDelete: 'cascade' }),
  roundNumber: integer('round_number').notNull(),
  winnerId: uuid('winner_id').references(() => users.id),
  loserId: uuid('loser_id').references(() => users.id),
  endCondition: varchar('end_condition', { length: 30 }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().default(sql`now()`),
  endedAt: timestamp('ended_at', { withTimezone: true }),
})
