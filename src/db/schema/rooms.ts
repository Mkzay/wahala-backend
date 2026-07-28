import { sql } from 'drizzle-orm'
import { pgTable, uuid, varchar, integer, boolean, timestamp } from 'drizzle-orm/pg-core'
import { users } from './users'

export const rooms = pgTable('rooms', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 10 }).unique().notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  hostId: uuid('host_id').notNull().references(() => users.id),
  gameMode: varchar('game_mode', { length: 20 }).notNull(),
  visibility: varchar('visibility', { length: 10 }).notNull(),
  maxPlayers: integer('max_players').notNull().default(6),
  roundCount: integer('round_count'),
  timerEnabled: boolean('timer_enabled').notNull().default(false),
  status: varchar('status', { length: 20 }).notNull().default('waiting'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
})
