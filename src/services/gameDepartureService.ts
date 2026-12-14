import { and, eq } from 'drizzle-orm'
import { db } from '../db/index'
import { games } from '../db/schema/games'
import { gamePlayers } from '../db/schema/gamePlayers'
import { rooms } from '../db/schema/rooms'
import { getGameState, updateGameState } from '../game/state/gameState'
import { getNextActivePlayerId } from '../game/engine/turnEngine'
import { cancelReactionTimer, cancelTurnTimer, startTurnTimer } from '../game/engine/timerEngine'
import { handleTurnTimeout } from './gameService'
import { resolveRoundEnd, waitForRoundSettlement } from './roundService'
import { eventBus } from './eventBus'
import { AppError } from '../utils/appError'
import type { GameState } from '../types/game'

const departures = new Map<string, Promise<GameState>>()

/** An authenticated intentional exit, never a transport disconnect. */
export function leaveGame(gameId: string, userId: string, disconnectDeadline?: number): Promise<GameState> {
  const previous = departures.get(gameId)
  const operation = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(() => depart(gameId, userId, disconnectDeadline))
  departures.set(gameId, operation)
  const clear = () => { if (departures.get(gameId) === operation) departures.delete(gameId) }
  void operation.then(clear, clear)
  return operation
}

async function depart(gameId: string, userId: string, disconnectDeadline?: number): Promise<GameState> {
  // Never overwrite an in-flight round settlement with an older player list.
  await waitForRoundSettlement(gameId)
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  const player = state.players.find(p => p.userId === userId)
  if (!player) throw new AppError('FORBIDDEN', 'You are not a player at this table.', 403)
  if (state.status === 'finished') return state
  if (disconnectDeadline !== undefined && (player.connected !== false || player.hasLeft
    || player.reconnectUntilMs !== disconnectDeadline || Date.now() < disconnectDeadline)) return state

  const departed = new Set([userId])
  // Equal expired deadlines must not award victory to another disconnected, expired seat.
  if (disconnectDeadline !== undefined) for (const p of state.players) {
    if (p.status === 'active' && p.connected === false && p.reconnectUntilMs && p.reconnectUntilMs <= Date.now()) departed.add(p.userId)
  }
  let next = state.currentTurnPlayerId
  if (next && departed.has(next)) {
    for (let index = 0; index < state.turnOrder.length; index++) {
      next = getNextActivePlayerId(state, next)
      if (!departed.has(next)) break
    }
  }
  const targetLeft = Boolean(state.reactionWindow && departed.has(state.reactionWindow.targetUserId))
  const players = state.players.map(p => departed.has(p.userId)
    ? { ...p, hasLeft: true, connected: false, reconnectUntilMs: null, status: 'eliminated' as const } : p)
  const remaining = players.filter(p => p.status === 'active')
  if ((state.currentTurnPlayerId && departed.has(state.currentTurnPlayerId)) || remaining.length <= 1) cancelTurnTimer(gameId)
  if (targetLeft || remaining.length <= 1) cancelReactionTimer(gameId)
  const phase = state.phase === 'classSelection' && remaining.length > 1 && remaining.every(p => p.class !== null)
    ? 'roundActive' : state.phase
  updateGameState(gameId, { players, phase, currentTurnPlayerId: remaining.length ? next : null,
    ...(targetLeft || remaining.length <= 1 ? { reactionWindow: null, pendingPenalty: 0, pendingPenaltyType: null, turnPhase: 'turnStart' as const } : {}) })

  if (remaining.length <= 1) {
    const endReason = remaining.length === 1 ? 'last_player_remaining' : 'all_players_left'
    if (state.phase === 'roundActive' || state.phase === 'shop') {
      // Use the existing reward calculator and guarded settlement, not a second award path.
      await resolveRoundEnd(gameId, null, endReason)
    } else {
      // An already-settled round or an unstarted class draft earns no extra round rewards.
      const winnerId = remaining[0]?.userId ?? null
      updateGameState(gameId, { status: 'finished', phase: 'gameEnded', winnerId, endReason })
      await db.update(games).set({ status: 'finished', winnerId, endedAt: new Date() }).where(eq(games.id, gameId))
      await db.update(rooms).set({ status: 'finished', updatedAt: new Date() }).where(eq(rooms.id, state.roomId))
      eventBus.emit('game:ended', { gameId, winnerId, finalStandings: getGameState(gameId)!.players })
    }
  } else {
    const updated = getGameState(gameId)!
    if (updated.phase === 'roundActive' && !updated.reactionWindow && updated.timerSeconds && updated.currentTurnPlayerId
      && ((state.currentTurnPlayerId && departed.has(state.currentTurnPlayerId)) || phase !== state.phase)) {
      startTurnTimer(gameId, updated.currentTurnPlayerId, handleTurnTimeout, updated.timerSeconds * 1000)
    }
  }
  for (const departedId of departed) {
    await db.update(gamePlayers).set({ status: 'eliminated' })
      .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.userId, departedId)))
    eventBus.emit('player:disconnected', { gameId, userId: departedId })
  }
  return getGameState(gameId)!
}
