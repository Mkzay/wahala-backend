export type RoomStatus = 'waiting' | 'in_progress' | 'finished' | 'disbanded'
export type RoomVisibility = 'public' | 'private'

export interface Room {
  id: string
  code: string
  name: string
  hostId: string
  hostUsername: string
  gameMode: string
  visibility: RoomVisibility
  maxPlayers: number
  playerCount: number
  roundCount: number | null
  timerEnabled: boolean
  status: RoomStatus
  activeGameId?: string | null
}

export interface RoomPlayer {
  userId: string
  username: string
  isReady: boolean
  joinedAt: string
}

export interface RoomReadyState {
  roomId: string
  players: RoomPlayer[]
  allReady: boolean
}

export interface CreateRoomInput {
  name: string
  gameMode: string
  visibility: RoomVisibility
  maxPlayers: number
  roundCount?: number
  timerEnabled?: boolean
}

export interface UpdateRoomInput {
  name?: string
  visibility?: RoomVisibility
  maxPlayers?: number
  roundCount?: number
  timerEnabled?: boolean
}

export interface RoomFilterParams {
  query?: string
  status?: RoomStatus
  mode?: string
  page?: number
  limit?: number
}
