import { db } from '../db/index'
import { rooms } from '../db/schema/rooms'
import { roomPlayers } from '../db/schema/roomPlayers'
import { games } from '../db/schema/games'
import { users } from '../db/schema/users'
import { eq, and, or, like, sql, desc } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import type { Room, CreateRoomInput, UpdateRoomInput, RoomFilterParams, RoomReadyState } from '../types/room'
import type { GameState } from '../types/game'
import { getAllActiveGames } from '../game/state/gameState'
import { leaveGame } from './gameDepartureService'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
    isReady: true,
  })

  const [host] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, hostId))
    .limit(1)

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    hostUsername: host?.username ?? '',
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
    .select({
      id: rooms.id,
      code: rooms.code,
      name: rooms.name,
      hostId: rooms.hostId,
      hostUsername: users.username,
      gameMode: rooms.gameMode,
      visibility: rooms.visibility,
      maxPlayers: rooms.maxPlayers,
      roundCount: rooms.roundCount,
      timerEnabled: rooms.timerEnabled,
      status: rooms.status,
      playerCount: sql<number>`
        (SELECT COUNT(*)::int FROM ${roomPlayers} WHERE ${roomPlayers.roomId} = ${rooms.id})
      `,
    })
    .from(rooms)
    .leftJoin(users, eq(rooms.hostId, users.id))
    .where(and(...conditions))
    .limit(params.limit ?? 20)
    .offset(((params.page ?? 1) - 1) * (params.limit ?? 20))

  return result.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    hostId: row.hostId,
    hostUsername: row.hostUsername ?? '',
    gameMode: row.gameMode,
    visibility: row.visibility as Room['visibility'],
    maxPlayers: row.maxPlayers,
    playerCount: row.playerCount,
    roundCount: row.roundCount,
    timerEnabled: row.timerEnabled,
    status: row.status as Room['status'],
  }))
}

export async function resolveRoomId(identifier: string): Promise<string> {
  if (!identifier) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }
  const clean = identifier.trim()

  // 1. Direct UUID match
  if (UUID_REGEX.test(clean)) {
    return clean
  }

  // 2. Keyword "latest", "active", "live" -> get the most recent active/in_progress room
  if (['latest', 'active', 'live'].includes(clean.toLowerCase())) {
    const [latest] = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(eq(rooms.status, 'in_progress'))
      .orderBy(desc(rooms.createdAt))
      .limit(1)
    if (latest) return latest.id

    const [waiting] = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(eq(rooms.status, 'waiting'))
      .orderBy(desc(rooms.createdAt))
      .limit(1)
    if (waiting) return waiting.id
  }

  // 3. Match by room code (e.g. WHL-EUDP or EUDP)
  const codeToMatch = clean.toUpperCase().startsWith('WHL-') ? clean.toUpperCase() : `WHL-${clean.toUpperCase()}`
  const [byCode] = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(or(eq(rooms.code, clean.toUpperCase()), eq(rooms.code, codeToMatch)))
    .limit(1)
  if (byCode) return byCode.id

  // 4. Fuzzy UUID prefix match (handles accidental typos/extra characters in last segment, e.g. 3cc3 vs 3c3)
  if (clean.length >= 20) {
    const prefix = clean.slice(0, 23) // e.g. "87f0afca-dbc4-4c37-90cc"
    const [byPrefix] = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(sql`${rooms.id}::text LIKE ${prefix + '%'}`)
      .orderBy(desc(rooms.createdAt))
      .limit(1)
    if (byPrefix) return byPrefix.id
  }

  throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
}

export async function getRoom(identifier: string): Promise<Room> {
  const roomId = await resolveRoomId(identifier)

  const [result] = await db
    .select({
      id: rooms.id,
      code: rooms.code,
      name: rooms.name,
      hostId: rooms.hostId,
      hostUsername: users.username,
      gameMode: rooms.gameMode,
      visibility: rooms.visibility,
      maxPlayers: rooms.maxPlayers,
      roundCount: rooms.roundCount,
      timerEnabled: rooms.timerEnabled,
      status: rooms.status,
      playerCount: sql<number>`
        (SELECT COUNT(*)::int FROM ${roomPlayers} WHERE ${roomPlayers.roomId} = ${rooms.id})
      `,
    })
    .from(rooms)
    .leftJoin(users, eq(rooms.hostId, users.id))
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!result) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  let activeGameId: string | null = null
  if (result.status === 'in_progress') {
    const [activeGame] = await db
      .select({ id: games.id })
      .from(games)
      .where(eq(games.roomId, roomId))
      .orderBy(desc(games.startedAt))
      .limit(1)
    if (activeGame) {
      activeGameId = activeGame.id
    }
  }

  return {
    id: result.id,
    code: result.code,
    name: result.name,
    hostId: result.hostId,
    hostUsername: result.hostUsername ?? '',
    gameMode: result.gameMode,
    visibility: result.visibility as Room['visibility'],
    maxPlayers: result.maxPlayers,
    playerCount: result.playerCount,
    roundCount: result.roundCount,
    timerEnabled: result.timerEnabled,
    status: result.status as Room['status'],
    activeGameId,
  }
}

export async function updateRoom(roomId: string, hostId: string, data: UpdateRoomInput): Promise<Room> {
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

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
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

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
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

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
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

  const game = [...getAllActiveGames().values()].find(state => state.roomId === roomId)
  if (game) await leaveGame(game.gameId, userId)

  await db
    .delete(roomPlayers)
    .where(and(
      eq(roomPlayers.roomId, roomId),
      eq(roomPlayers.userId, userId),
    ))

  if (room.hostId === userId && room.status === 'waiting') {
    await db
      .update(rooms)
      .set({ status: 'disbanded' })
      .where(eq(rooms.id, roomId))
  }
}

export async function kickPlayer(roomId: string, hostId: string, targetId: string): Promise<void> {
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'The requested room does not exist.', 404)
  }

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

async function getRoomPlayers(roomId: string) {
  if (!UUID_REGEX.test(roomId)) return []
  return db
    .select({
      userId: roomPlayers.userId,
      username: users.username,
      isReady: roomPlayers.isReady,
      joinedAt: roomPlayers.joinedAt,
    })
    .from(roomPlayers)
    .leftJoin(users, eq(roomPlayers.userId, users.id))
    .where(eq(roomPlayers.roomId, roomId))
}

export async function setReady(roomId: string, userId: string): Promise<RoomReadyState> {
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404)
  }

  const [room] = await db
    .select({ hostId: rooms.hostId })
    .from(rooms)
    .where(eq(rooms.id, roomId))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404)
  }

  if (room.hostId === userId) {
    const players = await getRoomPlayers(roomId)
    return {
      roomId,
      players: players.map((p) => ({
        userId: p.userId,
        username: p.username ?? '',
        isReady: p.isReady,
        joinedAt: p.joinedAt.toISOString(),
      })),
      allReady: players.length > 0 && players.every((p) => p.isReady),
    }
  }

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

  const players = await getRoomPlayers(roomId)

  return {
    roomId,
    players: players.map((p) => ({
      userId: p.userId,
      username: p.username ?? '',
      isReady: p.isReady,
      joinedAt: p.joinedAt.toISOString(),
    })),
    allReady: players.length > 0 && players.every((p) => p.isReady),
  }
}

export async function getReadyState(identifier: string): Promise<RoomReadyState> {
  const roomId = await resolveRoomId(identifier)

  const players = await getRoomPlayers(roomId)

  return {
    roomId,
    players: players.map((p) => ({
      userId: p.userId,
      username: p.username ?? '',
      isReady: p.isReady,
      joinedAt: p.joinedAt.toISOString(),
    })),
    allReady: players.length > 0 && players.every((p) => p.isReady),
  }
}

export async function joinRoomByCode(code: string, userId: string): Promise<Room> {
  const [room] = await db
    .select()
    .from(rooms)
    .where(eq(rooms.code, code))
    .limit(1)

  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'No room found with that code.', 404)
  }

  await joinRoom(room.id, userId)

  return getRoom(room.id)
}

export async function startGame(roomId: string, hostId: string): Promise<GameState> {
  if (!UUID_REGEX.test(roomId)) {
    throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404)
  }

  const { initializeGame } = await import('./gameService')
  return initializeGame(roomId, hostId)
}
