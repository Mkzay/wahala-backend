import { EventEmitter } from 'node:events'

type EventMap = {
  'game:started': { gameId: string; roomId: string }
  'game:card:played': { gameId: string; payload: unknown }
  'game:card:drawn': { gameId: string; userId: string; card: unknown }
  'game:turn:changed': { gameId: string; currentTurnPlayerId: string }
  'game:rule:activated': { gameId: string; rule: string }
  'game:rule:expired': { gameId: string; rule: string }
  'game:reaction:window:opened': { gameId: string; targetUserId: string; closesAtMs: number }
  'game:reaction:window:closed': { gameId: string; resolution: string }
  'game:combo:detected': { gameId: string; comboType: string; playerId: string }
  'round:class:selected': { gameId: string; userId: string; className: string }
  'round:ended': { gameId: string; roundNumber: number; result: unknown }
  'round:xp:awarded': { gameId: string; userId: string; xp: number; coins: number }
  'game:ended': { gameId: string; winnerId: string | null; finalStandings: unknown }
  'player:disconnected': { gameId: string; userId: string }
  'player:reconnected': { gameId: string; userId: string }
}

class EventBus {
  private emitter = new EventEmitter()

  emit<K extends keyof EventMap>(event: K, data: EventMap[K]): void {
    this.emitter.emit(event, data)
  }

  on<K extends keyof EventMap>(event: K, listener: (data: EventMap[K]) => void): void {
    this.emitter.on(event, listener)
  }

  off<K extends keyof EventMap>(event: K, listener: (data: EventMap[K]) => void): void {
    this.emitter.off(event, listener)
  }

  removeAllListeners(): void {
    this.emitter.removeAllListeners()
  }
}

export const eventBus = new EventBus()
