export interface SocketAuth {
  token: string
  gameId?: string
}

export interface CardPlayedPayload {
  timestamp: string
  playedBy: string
  card: CardData
  activeCard: CardData
  nextPlayerId: string
  timerSeconds: number
}

export interface CardData {
  id: string
  number: number
  suit: string
  type: string
}

export interface RoomReadyPayload {
  userId: string
  isReady: boolean
}

export interface ClassSelectPayload {
  gameId: string
  className: string
}

export interface ShopPurchasePayload {
  gameId: string
  itemId: string
}

export interface AbilityUsePayload {
  gameId: string
  abilityId: string
  targetId?: string
}

export interface ReactionRespondPayload {
  gameId: string
  action: 'reflect' | 'absorb'
  targetId?: string
}

export interface GameStateRequestPayload {
  gameId: string
}
