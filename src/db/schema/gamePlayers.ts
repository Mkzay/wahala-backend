import { pgTable, uuid, varchar, integer, unique } from 'drizzle-orm/pg-core'
import { games } from './games'
import { users } from './users'

export const gamePlayers = pgTable('game_players', {
  id: uuid('id').defaultRandom().primaryKey(),
  gameId: uuid('game_id').notNull().references(() => games.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  finalPosition: integer('final_position'),
  totalXpEarned: integer('total_xp_earned').notNull().default(0),
  coinsEarned: integer('coins_earned').notNull().default(0),
}, (table) => ({
  uniqueGameUser: unique().on(table.gameId, table.userId),
}))
