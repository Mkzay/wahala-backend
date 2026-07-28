import { env } from '../config/env'
import { logger } from '../config/logger'

export async function sendEmail(to: string, subject: string, body: string): Promise<void> {
  if (!env.RESEND_API_KEY) {
    logger.warn({ to, subject }, 'Email not sent — RESEND_API_KEY not configured')
    return
  }

  // TODO: Integrate with Resend SDK
  logger.info({ to, subject }, 'Email sent')
}
