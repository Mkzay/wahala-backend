import { db } from '../db/index'
import { users } from '../db/schema/users'
import { eq } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import { hashPassword, comparePassword } from '../utils/hash'
import type { Profile, PublicProfile } from '../types/user'
import type { PaginatedResult } from '../types/api'
import type { GameHistory } from '../types/game'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function toProfile(user: typeof users.$inferSelect): Profile {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    overallLevel: user.overallLevel,
    totalXp: user.totalXp,
    coins: user.coins,
    title: user.title ?? 'Newcomer',
    createdAt: user.createdAt.toISOString(),
  }
}

function toPublicProfile(user: typeof users.$inferSelect): PublicProfile {
  return {
    id: user.id,
    username: user.username,
    title: user.title ?? 'Newcomer',
    overallLevel: user.overallLevel,
  }
}

export async function getMyProfile(userId: string): Promise<Profile> {
  if (!UUID_REGEX.test(userId)) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  return toProfile(user)
}

export async function getPublicProfile(targetUserId: string): Promise<PublicProfile> {
  const isUuid = UUID_REGEX.test(targetUserId)
  let user: typeof users.$inferSelect | undefined

  if (isUuid) {
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1)
    user = found
  } else {
    // Allow lookup by username if targetUserId is a string handle like "preview-user"
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.username, targetUserId))
      .limit(1)
    user = found
  }

  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  return toPublicProfile(user)
}

export async function updateProfile(
  userId: string,
  data: { username?: string; email?: string },
): Promise<Profile> {
  if (!UUID_REGEX.test(userId)) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  if (data.username && data.username !== user.username) {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.username, data.username))
      .limit(1)

    if (existing.length > 0) {
      throw new AppError('USERNAME_TAKEN', 'This username is already taken.', 409)
    }
  }

  if (data.email && data.email !== user.email) {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, data.email))
      .limit(1)

    if (existing.length > 0) {
      throw new AppError('EMAIL_TAKEN', 'This email is already in use.', 409)
    }
  }

  const [updated] = await db
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning()

  return toProfile(updated)
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!UUID_REGEX.test(userId)) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user || !user.passwordHash) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  const valid = await comparePassword(currentPassword, user.passwordHash)

  if (!valid) {
    throw new AppError('INVALID_CREDENTIALS', 'Current password is incorrect.', 401)
  }

  const passwordHash = await hashPassword(newPassword)

  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, userId))
}

export async function getGameHistory(
  userId: string,
  page: number,
  limit: number,
): Promise<PaginatedResult<GameHistory>> {
  return {
    items: [],
    meta: { page, total: 0 },
  }
}
