import { z } from 'zod'

export const createRoomSchema = z.object({
  name: z.string().min(1).max(60),
  gameMode: z.enum(['classic', 'progression']),
  visibility: z.enum(['public', 'private']),
  maxPlayers: z.number().int().min(2).max(12).default(6),
  roundCount: z.number().int().positive().optional(),
  timerEnabled: z.boolean().default(false),
})

export const updateRoomSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  maxPlayers: z.number().int().min(2).max(12).optional(),
  roundCount: z.number().int().positive().optional(),
  timerEnabled: z.boolean().optional(),
})

export const roomQuerySchema = z.object({
  query: z.string().optional(),
  status: z.enum(['waiting', 'in_progress', 'finished', 'disbanded']).optional(),
  mode: z.enum(['classic', 'progression']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
})

export const kickPlayerSchema = z.object({
  targetId: z.string().uuid(),
})

export const joinRoomByCodeSchema = z.object({
  code: z.string().min(1).max(20),
})
