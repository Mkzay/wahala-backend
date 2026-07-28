import { pgTable, uuid, varchar, integer, boolean } from 'drizzle-orm/pg-core'
import { rounds } from './rounds'
import { users } from './users'

export const roundResults = pgTable('round_results', {
  id: uuid('id').defaultRandom().primaryKey(),
  roundId: uuid('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  classUsed: varchar('class_used', { length: 20 }).notNull(),
  cardValueSum: integer('card_value_sum').notNull(),
  position: integer('position').notNull(),
  xpEarned: integer('xp_earned').notNull().default(0),
  coinsEarned: integer('coins_earned').notNull().default(0),
  wasEliminated: boolean('was_eliminated').notNull().default(false),
})
