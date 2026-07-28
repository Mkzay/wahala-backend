import { pgTable, uuid, varchar, integer, unique } from 'drizzle-orm/pg-core'
import { users } from './users'

export const classXP = pgTable('class_xp', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  className: varchar('class_name', { length: 20 }).notNull(),
  xp: integer('xp').notNull().default(0),
  level: integer('level').notNull().default(1),
  timesUsed: integer('times_used').notNull().default(0),
}, (table) => ({
  uniqueUserClass: unique().on(table.userId, table.className),
}))
