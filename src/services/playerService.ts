import { db } from '../db/index'
import { gamePlayers } from '../db/schema/gamePlayers'
import { eq, and } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import type { PlayerStatus } from '../types/game'

export async function getPlayerState(gameId: string, userId: string) {
  const [player] = await db
    .select()
    .from(gamePlayers)
    .where(and(
      eq(gamePlayers.gameId, gameId),
      eq(gamePlayers.userId, userId),
    ))
    .limit(1)

  return player ?? null
}

export async function updatePlayerStatus(
  gameId: string,
  userId: string,
  status: PlayerStatus,
): Promise<void> {
  await db
    .update(gamePlayers)
    .set({ status })
    .where(and(
      eq(gamePlayers.gameId, gameId),
      eq(gamePlayers.userId, userId),
    ))
}

export async function eliminatePlayer(gameId: string, userId: string): Promise<void> {
  await updatePlayerStatus(gameId, userId, 'eliminated')
}

export async function reconnectPlayer(gameId: string, userId: string): Promise<void> {
  await updatePlayerStatus(gameId, userId, 'active')
}
