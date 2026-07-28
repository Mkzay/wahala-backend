import { z } from 'zod'

export const gameStateQuerySchema = z.object({
  gameId: z.string().uuid(),
})
