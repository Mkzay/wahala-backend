import { db } from '../db/index'
import { rooms } from '../db/schema/rooms'
import { roomPlayers } from '../db/schema/roomPlayers'
import { eq, and, like, ne } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import type { Room, CreateRoomInput, UpdateRoomInput, RoomFilterParams, RoomReadyState } from '../types/room'
import type { GameState } from '../types/game'

function generateRoomCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let code = 'WHL-'

  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }

  return code
}

export async function createRoom(hostId: string, data: CreateRoomInput): Promise<Room> {
  const code = generateRoomCode()

  const [room] = await db
    .insert(rooms)
    .values({
      code,
      name: data.name,
      hostId,
      gameMode: data.gameMode,
      visibility: data.visibility,
      maxPlayers: data.maxPlayers,
      roundCount: data.roundCount ?? null,
      timerEnabled: data.timerEnabled ?? false,
    })
    .returning()

  await db.insert(roomPlayers).values({
    roomId: room.id,
    userId: hostId,
    isReady: false,
  })

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    hostUsername: '',
    gameMode: room.gameMode,
    visibility: room.visibility as Room['visibility'],
    maxPlayers: room.maxPlayers,
    playerCount: 1,
    roundCount: room.roundCount,
    timerEnabled: room.timerEnabled,
    status: room.status as Room['status'],
  }
}

export async function getRooms(params: RoomFilterParams): Promise<Room[]> {
  const conditions = [eq(rooms.status, 'waiting'), eq(rooms.visibility, 'public')]

  if (params.query) {
    conditions.push(like(rooms.name, `%${params.query}%`))
  }

  if (params.mode) {
    conditions.push(eq(rooms.gameMode, params.mode))
  }

  const result = await db
    .select()
    .from(rooms)
    .where(and(...conditions))
    .limit(params.limit ?? 20)
    .offset(((params.page ?? 1) - 1) * (params.limit ?? 20))

  return result.map((room) => ({
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    hostUsername: '',
    gameMode: room.gameMode,
    visibility: room.visibility as Room['visibility'],
    maxPlayers: room.maxPlayers,
    playerCount: 0,
    roundCount: room.roundCount,
    timerEnabled: room.timerEnabled,
    status: room.status as Room['status'],
  }))
}

export async function getRoom(roomId: string): Promise<Room> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    hostUsername: '',
    gameMode: room.gameMode,
    visibility: room.visibility as Room['visibility'],
    maxPlayers: room.maxPlayers,
    playerCount: 0,
    roundCount: room.roundCount,
    timerEnabled: room.timerEnabled,
    status: room.status as Room['status'],
  }
}

export async function updateRoom(roomId: string, hostId: string, data: UpdateRoomInput): Promise<Room> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  if (room.hostId !== hostId) {
    throw new AppError('FORBIDDEN', 'Only the host can update room settings.', 403)
  }

  const [updated] = await db
    .update(rooms)
    .set(data)
    .where(eq(rooms.id, roomId))
    .returning()

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    hostId: updated.hostId,
    hostUsername: '',
    gameMode: updated.gameMode,
    visibility: updated.visibility as Room['visibility'],
    maxPlayers: updated.maxPlayers,
    playerCount: 0,
    roundCount: updated.roundCount,
    timerEnabled: updated.timerEnabled,
    status: updated.status as Room['status'],
  }
}

export async function disbandRoom(roomId: string, hostId: string): Promise<void> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  if (room.hostId !== hostId) {
    throw new AppError('FORBIDDEN', 'Only the host can disband the room.', 403)
  }

  await db
    .update(rooms)
    .set({ status: 'disbanded' })
    .where(eq(rooms.id, roomId))
}

export async function joinRoom(roomId: string, userId: string): Promise<void> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  if (room.status !== 'waiting') {
    throw new AppError('ROOM_ALREADY_STARTED', 'Game already in progress.', 409)
  }

  const players = await db
    .select()
    .from(roomPlayers)
    .where(eq(roomPlayers.roomId, roomId))

  if (players.length >= room.maxPlayers) {
    throw new AppError('ROOM_FULL', 'This room is at maximum capacity.', 409)
  }

  const alreadyJoined = players.find((p) => p.userId === userId)

  if (alreadyJoined) {
    return
  }

  await db.insert(roomPlayers).values({
    roomId,
    userId,
    isReady: false,
  })
}

export async function leaveRoom(roomId: string, userId: string): Promise<void> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  await db
    .delete(roomPlayers)
    .where(and(
      eq(roomPlayers.roomId, roomId),
      eq(roomPlayers.userId, userId),
    ))

  if (room.hostId === userId) {
    await db
      .update(rooms)
      .set({ status: 'disbanded' })
      .where(eq(rooms.id, roomId))
  }
}

export async function kickPlayer(roomId: string, hostId: string, targetId: string): Promise<void> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  if (room.hostId !== hostId) {
    throw new AppError('FORBIDDEN', 'Only the host can kick players.', 403)
  }

  await db
    .delete(roomPlayers)
    .where(and(
      eq(roomPlayers.roomId, roomId),
      eq(roomPlayers.userId, targetId),
    ))
}

export async function setReady(roomId: string, userId: string): Promise<RoomReadyState> {
  const [player] = await db
    .select()
    .from(roomPlayers)
    .where(and(
      eq(roomPlayers.roomId, roomId),
      eq(roomPlayers.userId, userId),
    ))
    .limit(1)

  if (!player) {
    throw new AppError('NOT_FOUND', 'Player is not in this room.', 404)
  }

  await db
    .update(roomPlayers)
    .set({ isReady: !player.isReady })
    .where(eq(roomPlayers.id, player.id))

  const players = await db
    .select()
    .from(roomPlayers)
    .where(eq(roomPlayers.roomId, roomId))

  const allReady = players.length > 0 && players.every((p) => p.isReady)

  return {
    roomId,
    players: players.map((p) => ({
      userId: p.userId,
      username: '',
      isReady: p.isReady,
      joinedAt: p.joinedAt.toISOString(),
    })),
    allReady,
  }
}

export async function startGame(roomId: string, hostId: string): Promise<GameState> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  if (room.hostId !== hostId) {
    throw new AppError('FORBIDDEN', 'Only the host can start the game.', 403)
  }

  if (room.status !== 'waiting') {
    throw new AppError('ROOM_ALREADY_STARTED', 'Game already in progress.', 409)
  }

  const players = await db
    .select()
    .from(roomPlayers)
    .where(eq(roomPlayers.roomId, roomId))

  if (players.length < 2) {
    throw new AppError('VALIDATION_ERROR', 'Need at least 2 players to start.', 400)
  }

  // TODO: Create game in DB and initialize in-memory game state via gameService
  // For now, placeholder return
  return {
    gameId: '',
    roomId,
    mode: room.gameMode as 'classic' | 'progression',
    round: 1,
    totalRounds: room.roundCount,
    phase: 'classSelection',
    turnPhase: 'turnStart',
    status: 'active',
    currentTurnPlayerId: null,
    turnOrder: [],
    players: [],
    activeRules: [],
    marketCount: 0,
    deckCount: 1,
    timerSeconds: null,
    reactionWindowEndsAtMs: null,
    comboChainLength: 0,
    winnerId: null,
  }
}
