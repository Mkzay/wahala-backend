import { z } from 'zod'

const isTest = process.env.NODE_ENV === 'test'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3001),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().default(isTest ? 'postgres://postgres:postgres@localhost:5432/wahala_test' : ''),
  JWT_ACCESS_SECRET: z.string().default(isTest ? 'test_access_secret_32_characters_long_key' : ''),
  JWT_REFRESH_SECRET: z.string().default(isTest ? 'test_refresh_secret_32_characters_long_key' : ''),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),
  FRONTEND_URL: z.string().default(isTest ? 'http://localhost:3000' : ''),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().email().default('noreply@wahala.gg'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX_AUTH: z.coerce.number().default(10),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success && !isTest) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data ?? {
  NODE_ENV: 'test',
  PORT: 3001,
  LOG_LEVEL: 'info',
  DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/wahala_test',
  JWT_ACCESS_SECRET: 'test_access_secret_32_characters_long_key',
  JWT_REFRESH_SECRET: 'test_refresh_secret_32_characters_long_key',
  JWT_ACCESS_EXPIRY: '15m',
  JWT_REFRESH_EXPIRY: '7d',
  FRONTEND_URL: 'http://localhost:3000',
  EMAIL_FROM: 'noreply@wahala.gg',
  RATE_LIMIT_WINDOW_MS: 900000,
  RATE_LIMIT_MAX_AUTH: 10,
}
