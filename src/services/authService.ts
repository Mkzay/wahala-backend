import { db } from '../db/index'
import { users } from '../db/schema/users'
import { refreshTokens } from '../db/schema/refreshTokens'
import { eq, and } from 'drizzle-orm'
import { hashPassword, comparePassword } from '../utils/hash'
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt'
import { AppError } from '../utils/appError'
import type { AuthResult } from '../types/user'

interface SignupInput {
  username: string
  email: string
  password: string
}

interface LoginInput {
  email: string
  password: string
}

export async function signupWithEmail(data: SignupInput): Promise<AuthResult> {
  const existingUser = await db
    .select()
    .from(users)
    .where(eq(users.email, data.email))
    .limit(1)

  if (existingUser.length > 0) {
    throw new AppError('EMAIL_TAKEN', 'An account with this email already exists.', 409)
  }

  const existingUsername = await db
    .select()
    .from(users)
    .where(eq(users.username, data.username))
    .limit(1)

  if (existingUsername.length > 0) {
    throw new AppError('USERNAME_TAKEN', 'This username is already taken.', 409)
  }

  const passwordHash = await hashPassword(data.password)

  const [user] = await db
    .insert(users)
    .values({
      username: data.username,
      email: data.email,
      passwordHash,
    })
    .returning()

  const accessToken = signAccessToken({ sub: user.id, username: user.username })
  const refreshToken = signRefreshToken({ sub: user.id, username: user.username })

  return {
    user: { id: user.id, username: user.username, email: user.email },
    accessToken,
    refreshToken,
  }
}

export async function loginWithEmail(data: LoginInput): Promise<AuthResult> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, data.email))
    .limit(1)

  if (!user || !user.passwordHash) {
    throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password.', 401)
  }

  const valid = await comparePassword(data.password, user.passwordHash)

  if (!valid) {
    throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password.', 401)
  }

  const accessToken = signAccessToken({ sub: user.id, username: user.username })
  const refreshToken = signRefreshToken({ sub: user.id, username: user.username })

  return {
    user: { id: user.id, username: user.username, email: user.email },
    accessToken,
    refreshToken,
  }
}

export async function logout(userId: string, refreshToken: string): Promise<void> {
  await db
    .delete(refreshTokens)
    .where(and(
      eq(refreshTokens.userId, userId),
      eq(refreshTokens.tokenHash, refreshToken),
    ))
}

export async function refreshAccessToken(token: string): Promise<{ accessToken: string }> {
  const payload = verifyRefreshToken(token)
  const accessToken = signAccessToken({ sub: payload.sub, username: payload.username })

  return { accessToken }
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1)

  if (!user) {
    return
  }

  // TODO: Integrate with Resend to send password reset email
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  // TODO: Verify reset token and update password
  const passwordHash = await hashPassword(newPassword)

  // TODO: Find user by reset token and update
}

export async function verifyGoogleToken(idToken: string): Promise<AuthResult> {
  // TODO: Verify Google OAuth token and create/find user
  throw new AppError('NOT_IMPLEMENTED', 'Google OAuth not yet implemented.', 501)
}

export async function verifyAppleToken(idToken: string): Promise<AuthResult> {
  // TODO: Verify Apple OAuth token and create/find user
  throw new AppError('NOT_IMPLEMENTED', 'Apple OAuth not yet implemented.', 501)
}
