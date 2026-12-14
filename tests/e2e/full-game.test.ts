import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import { io as ioc, Socket as ClientSocket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import type { Server as HttpServer } from 'node:http'
import type { Server as SocketServer } from 'socket.io'

let httpServer: HttpServer
let socketServer: SocketServer
let port: number
let baseUrl: string

const waitForEvent = (socket: ClientSocket, event: string, timeout = 10000): Promise<any> => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for '${event}' (${timeout}ms)`)), timeout)
    socket.once(event, (data: any) => {
      clearTimeout(timer)
      resolve(data)
    })
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const E2E_TIMEOUT = 180000

describe('Full Game E2E', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test'
    process.env.LOG_LEVEL = 'silent'
    await import('dotenv/config')

    const http = await import('node:http')
    const { app } = await import('../../src/app')
    const { initializeSocket } = await import('../../src/config/socket')

    httpServer = http.createServer(app)
    socketServer = initializeSocket(httpServer)

    await new Promise<void>((resolve, reject) => {
      httpServer.listen(0, () => {
        port = (httpServer.address() as AddressInfo).port
        baseUrl = `http://localhost:${port}`
        resolve()
      })
      httpServer.once('error', reject)
    })
  }, 30000)

  afterAll(async () => {
    if (socketServer) await new Promise<void>(resolve => socketServer.close(() => resolve()))
    if (httpServer?.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    }
  }, 15000)

  it(
    'completes a full game: signup → room → socket → class selection → card play → game end',
    async () => {
      // ========== 1. Register 4 users ==========
      const ts = Date.now()
      const users: { username: string; email: string; password: string; token: string; userId: string }[] = []

      for (let i = 0; i < 4; i++) {
        const userData = {
          username: `e2e_${ts}_${i}`,
          email: `e2e_${ts}_${i}@test.whahala`,
          password: 'testpass123',
        }

        const signupRes = await fetch(`${baseUrl}/v1/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(userData),
        })
        expect(signupRes.status).toBe(201)

        const signupBody: any = await signupRes.json()
        expect(signupBody.success).toBe(true)
        expect(signupBody.data.accessToken).toBeDefined()
        expect(signupBody.data.user.id).toBeDefined()

        users.push({
          ...userData,
          token: signupBody.data.accessToken,
          userId: signupBody.data.user.id,
        })
      }

      expect(users).toHaveLength(4)

      // ========== 2. Host creates a room ==========
      const host = users[0]
      const createRoomRes = await fetch(`${baseUrl}/v1/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${host.token}`,
        },
        body: JSON.stringify({
          name: `E2E Test Room ${ts}`,
          gameMode: 'classic',
          visibility: 'private',
          maxPlayers: 6,
          timerEnabled: false,
        }),
      })
      expect(createRoomRes.status).toBe(201)

      const roomBody: any = await createRoomRes.json()
      expect(roomBody.success).toBe(true)
      const roomId: string = roomBody.data.id
      expect(roomId).toBeDefined()

      // ========== 3. Other 3 users join the room ==========
      for (let i = 1; i < 4; i++) {
        const joinRes = await fetch(`${baseUrl}/v1/rooms/${roomId}/join`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${users[i].token}` },
        })
        expect(joinRes.status).toBe(200)
      }

      // ========== 4. Set ready for all players ==========
      for (const user of users) {
        const readyRes = await fetch(`${baseUrl}/v1/rooms/${roomId}/ready`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${user.token}` },
        })
        expect(readyRes.status).toBe(200)
      }

      // ========== 5. Host starts the game ==========
      const startRes = await fetch(`${baseUrl}/v1/rooms/${roomId}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${host.token}` },
      })
      expect(startRes.status).toBe(200)

      const startBody: any = await startRes.json()
      expect(startBody.success).toBe(true)
      const gameId: string = startBody.data.gameId
      expect(gameId).toBeDefined()

      // ========== 6. Connect Socket.io clients ==========
      const sockets: ClientSocket[] = []
      const classNames = ['striker', 'wall', 'joker', 'mastermind']

      for (let i = 0; i < 4; i++) {
        const socket = ioc(`http://localhost:${port}`, {
          auth: { token: users[i].token },
          query: { gameId },
          transports: ['websocket'],
          forceNew: true,
        })

        await new Promise<void>((resolve, reject) => {
          socket.on('connect', () => resolve())
          socket.on('connect_error', (err) => reject(err))
          setTimeout(() => reject(new Error(`Socket ${i} connect timeout`)), 5000)
        })

        sockets.push(socket)
      }

      // ========== 7. Select classes ==========
      const classSelectPromises = sockets.map((socket, i) => {
        const eventPromise = waitForEvent(socket, 'round:class:selected')
        socket.emit('round:class:select', { gameId, className: classNames[i] })
        return eventPromise
      })

      const classSelectResults = await Promise.all(classSelectPromises)
      for (const result of classSelectResults) {
        expect(result.gameId).toBe(gameId)
        expect(classNames).toContain(result.className)
      }

      await sleep(300)

      // ========== 8. Move from 'shop' phase → 'roundActive' phase ==========
      const { setGamePhase, setTurnPhase, setCurrentTurn, getGameState, updatePlayerHand, updateGameState } = await import('../../src/game/state/gameState')
      setGamePhase(gameId, 'roundActive')
      setTurnPhase(gameId, 'turnStart')
      setCurrentTurn(gameId, host.userId)
      // This transport test needs an ordinary legal play, not a lucky random deal.
      // Control only the test fixture; production shuffle and rules stay unchanged.
      const fixture = getGameState(gameId)!
      const hand = fixture.playerHands[host.userId]
      updatePlayerHand(gameId, host.userId, [{ ...hand[0], number: 3, suit: 'Circle', type: 'normal' }, ...hand.slice(1)])
      updateGameState(gameId, { activeCard: { id: 'e2e-top', number: 3, suit: 'Circle', type: 'normal' }, declaredSuit: null })

      // ========== 9. Request state as current turn player to see their hand ==========
      const currentPlayerSocket = sockets[0]
      const statePromise = waitForEvent(currentPlayerSocket, 'game:stateSnapshot')
      currentPlayerSocket.emit('game:state:request', { gameId })
      const state: any = await statePromise

      expect(state.gameId).toBe(gameId)
      expect(state.phase).toBe('roundActive')

      // Get the current player's actual hand
      const currentPlayerHand: any[] = state.playerHands[host.userId]
      expect(currentPlayerHand).toBeDefined()
      expect(currentPlayerHand.length).toBeGreaterThan(0)

      // Check that cards are real (not hidden)
      expect(currentPlayerHand[0].id).not.toBe('hidden')

      // ========== 10. Play a valid card via socket ==========
      const activeCard: any = state.activeCard
      const declaredSuit: string | null = state.declaredSuit

      const playableCard = currentPlayerHand.find((card: any) => {
        if (!activeCard) return true
        const currentSuit = declaredSuit ?? activeCard.suit
        return card.suit === currentSuit || card.number === activeCard.number || card.number >= 20 || card.suit === 'Wild'
      })

      expect(playableCard).toBeDefined()

      const playedPromise = waitForEvent(currentPlayerSocket, 'game:card:played')
      currentPlayerSocket.emit('game:card:play', { gameId, cardId: playableCard.id })

      const playedResult = await playedPromise
      expect(playedResult.playedBy).toBe(host.userId)
      expect(playedResult.card.id).toBe(playableCard.id)

      await sleep(200)

      // ========== 11. Draw a card from the market ==========
      const drawStatePromise = waitForEvent(currentPlayerSocket, 'game:stateSnapshot')
      currentPlayerSocket.emit('game:state:request', { gameId })
      const drawState: any = await drawStatePromise

      const nextUserId: string = drawState.currentTurnPlayerId
      const playerIdx = users.findIndex((u) => u.userId === nextUserId)
      const drawSocket = sockets[playerIdx >= 0 ? playerIdx : 1]

      if (drawState.market && drawState.market.length > 0) {
        const drawPromise = waitForEvent(drawSocket, 'game:card:drawn')
        drawSocket.emit('game:card:draw', { gameId })
        const drawResult = await drawPromise
        expect(drawResult.card).toBeDefined()
        expect(drawResult.card.id).toBeDefined()
        expect(drawResult.card.id).not.toBe('hidden')
      }

      // ========== 12. Verify final game state via REST ==========
      const finalStateRes = await fetch(`${baseUrl}/v1/games/${gameId}/state`, {
        headers: { Authorization: `Bearer ${host.token}` },
      })
      expect(finalStateRes.status).toBe(200)
      const finalStateBody: any = await finalStateRes.json()
      expect(finalStateBody.success).toBe(true)
      expect(finalStateBody.data.gameId).toBe(gameId)

      // Presence is delivered to peers and never turns a disconnect into elimination.
      const disconnected = waitForEvent(sockets[1], 'player:disconnected')
      sockets[0].disconnect()
      expect(await disconnected).toEqual({ gameId, playerId: host.userId })
      expect(getGameState(gameId)?.players.find(p => p.userId === host.userId)).toMatchObject({ status: 'active', connected: false })
      const reconnected = waitForEvent(sockets[1], 'player:reconnected')
      const connected = waitForEvent(sockets[0], 'connect')
      sockets[0].connect()
      await connected
      sockets[0].emit('game:state:request', { gameId })
      expect(await reconnected).toEqual({ gameId, userId: host.userId })

      // Intentional exits use the existing HTTP API and update every remaining client.
      const waitForSnapshot = (socket: ClientSocket, matches: (state: any) => boolean, timeoutMs = 10000): Promise<any> => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { socket.off('game:stateSnapshot', receive); reject(new Error('Departure snapshot timed out')) }, timeoutMs)
        const receive = (payload: any) => {
          const snapshot = payload.game ?? payload
          if (!matches(snapshot)) return
          clearTimeout(timer); socket.off('game:stateSnapshot', receive); resolve(snapshot)
        }
        socket.on('game:stateSnapshot', receive)
      })
      const hostDeparture = waitForSnapshot(sockets[3], state => state.players.some((p: any) => p.userId === host.userId && p.hasLeft))
      const leaveHost = await fetch(`${baseUrl}/v1/rooms/${roomId}/leave`, { method: 'POST', headers: { Authorization: `Bearer ${host.token}` } })
      expect(leaveHost.status).toBe(200)
      const afterHost = await hostDeparture
      expect(afterHost.status).toBe('active')
      expect(afterHost.players.filter((p: any) => p.status === 'active')).toHaveLength(3)
      expect(afterHost.currentTurnPlayerId).not.toBe(host.userId)

      const twoRemain = waitForSnapshot(sockets[3], state => state.players.filter((p: any) => p.status === 'active').length === 2)
      expect((await fetch(`${baseUrl}/v1/rooms/${roomId}/leave`, { method: 'POST', headers: { Authorization: `Bearer ${users[1].token}` } })).status).toBe(200)
      expect((await twoRemain).status).toBe('active')

      // Exercise the real 60-second network grace, not only fake-clock unit tests.
      const graceSnapshot = waitForSnapshot(sockets[3], state => state.players.some((p: any) => p.userId === users[2].userId && p.connected === false && p.reconnectUntilMs))
      const soleWinner = waitForSnapshot(sockets[3], state => state.status === 'finished', 75000)
      sockets[2].disconnect()
      const duringGrace = await graceSnapshot
      expect(duringGrace.status).toBe('active')
      expect(duringGrace.players.find((p: any) => p.userId === users[2].userId).status).toBe('active')
      const final = await soleWinner
      expect(final.winnerId).toBe(users[3].userId)
      expect(final.endReason).toBe('last_player_remaining')
      expect(final.players.filter((p: any) => p.status === 'active')).toHaveLength(1)

      // ========== 13. Clean up sockets ==========
      for (const socket of sockets) {
        socket.disconnect()
      }
    },
    E2E_TIMEOUT,
  )
})
