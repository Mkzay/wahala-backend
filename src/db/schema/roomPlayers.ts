import { sql } from 'drizzle-orm'
import { pgTable, uuid, boolean, timestamp, unique } from 'drizzle-orm/pg-core'
import { rooms } from './rooms'
import { users } from './users'

export const roomPlayers = pgTable('room_players', {
  id: uuid('id').defaultRandom().primaryKey(),
  roomId: uuid('room_id').notNull().references(() => rooms.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  isReady: boolean('is_ready').notNull().default(false),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => ({
  uniqueRoomUser: unique().on(table.roomId, table.userId),
}))
