import { sql } from 'drizzle-orm'
import { pgTable, uuid, varchar, integer, timestamp } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: varchar('username', { length: 30 }).unique().notNull(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  passwordHash: varchar('password_hash', { length: 255 }),
  googleId: varchar('google_id', { length: 255 }).unique(),
  appleId: varchar('apple_id', { length: 255 }).unique(),
  overallLevel: integer('overall_level').notNull().default(1),
  totalXp: integer('total_xp').notNull().default(0),
  coins: integer('coins').notNull().default(0),
  title: varchar('title', { length: 50 }).default('Newcomer'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(sql`now()`),
})
