import { db } from '../db/index'
import { games } from '../db/schema/games'
import { eq } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import { eventBus } from './eventBus'
import type { GameState } from '../types/game'
import type { CardPlayedPayload, CardData } from '../types/socket'
import type { PurchaseResult } from './shopService'

const activeGames = new Map<string, GameState>()

export async function getGameState(gameId: string): Promise<GameState> {
  const inMemory = activeGames.get(gameId)

  if (inMemory) {
    return inMemory
  }

  const [game] = await db
    .select()
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1)

  if (!game) {
    throw new AppError('GAME_NOT_FOUND', 'The requested game does not exist.', 404)
  }

  throw new AppError('GAME_NOT_FOUND', 'Game state not available. Game may have ended.', 404)
}

export async function getGameResults(gameId: string): Promise<GameState> {
  const [game] = await db
    .select()
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1)

  if (!game) {
    throw new AppError('GAME_NOT_FOUND', 'The requested game does not exist.', 404)
  }

  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game results not available.', 404)
  }

  return state
}

export async function handleCardPlay(
  gameId: string,
  userId: string,
  cardId: string,
): Promise<CardPlayedPayload> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  if (state.phase !== 'roundActive') {
    throw new AppError('VALIDATION_ERROR', 'Cannot play a card right now.', 422)
  }

  // TODO: Validate card against engine and update state
  const payload: CardPlayedPayload = {
    timestamp: new Date().toISOString(),
    playedBy: userId,
    card: { id: cardId, number: 0, suit: '', type: '' },
    activeCard: { id: '', number: 0, suit: '', type: '' },
    nextPlayerId: '',
    timerSeconds: 20,
  }

  eventBus.emit('game:card:played', { gameId, payload })

  return payload
}

export async function handleCardDraw(gameId: string, userId: string): Promise<CardData> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  // TODO: Draw card from deck via engine
  return { id: '', number: 0, suit: '', type: '' }
}

export async function handleAbilityUse(
  gameId: string,
  userId: string,
  abilityId: string,
  targetId?: string,
): Promise<void> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  // TODO: Validate and apply ability via abilityEngine
}

export async function handleReactionResponse(
  gameId: string,
  userId: string,
  action: 'reflect' | 'absorb',
  targetId?: string,
): Promise<void> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.turnPhase !== 'reactionWindow') {
    throw new AppError('VALIDATION_ERROR', 'No active reaction window.', 422)
  }

  // TODO: Process reaction via engine
}

export async function handleClassSelection(
  gameId: string,
  userId: string,
  className: string,
): Promise<void> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.phase !== 'classSelection') {
    throw new AppError('VALIDATION_ERROR', 'Not in class selection phase.', 422)
  }

  // TODO: Apply class selection
  eventBus.emit('round:class:selected', { gameId, userId, className })
}

export async function handleShopPurchase(
  gameId: string,
  userId: string,
  itemId: string,
): Promise<PurchaseResult> {
  const state = activeGames.get(gameId)

  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.phase !== 'shop') {
    throw new AppError('VALIDATION_ERROR', 'Not in shop phase.', 422)
  }

  const { purchaseItem } = await import('./shopService')
  return purchaseItem(userId, gameId, itemId)
}

export function setGameState(gameId: string, state: GameState): void {
  activeGames.set(gameId, state)
}

export function removeGame(gameId: string): void {
  activeGames.delete(gameId)
}
