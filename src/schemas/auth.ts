import { z } from 'zod'

export const signupSchema = z.object({
  username: z.string().min(3).max(30),
  email: z.string().email().max(255),
  password: z.string().min(8),
})

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
})

export const refreshSchema = z.object({
  refreshToken: z.string(),
})

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

export const resetPasswordSchema = z.object({
  token: z.string(),
  password: z.string().min(8),
})

export const googleAuthSchema = z.object({
  idToken: z.string(),
})

export const appleAuthSchema = z.object({
  idToken: z.string(),
})
