# WAHALA — BACKEND ARCHITECTURE & STANDARDS

> This document is the single source of truth for all backend decisions on Wahala.
> Every developer and AI agent working on this codebase must read and follow this before writing a single line of code.
> Sections marked **[EXPANSION]** are not built in V1 but are documented here so future work does not require architectural rewrites.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Repo Structure](#2-repo-structure)
3. [Tech Stack](#3-tech-stack)
4. [Architecture Overview](#4-architecture-overview)
5. [API Design Standards](#5-api-design-standards)
6. [Database Schema](#6-database-schema)
7. [WebSocket Event System](#7-websocket-event-system)
8. [Authentication and Authorisation](#8-authentication-and-authorisation)
9. [Game State Machine](#9-game-state-machine)
10. [Service Layer](#10-service-layer)
11. [Security Standards](#11-security-standards)
12. [Rate Limiting](#12-rate-limiting)
13. [Error Handling Standards](#13-error-handling-standards)
14. [Logging](#14-logging)
15. [Environment Variables](#15-environment-variables)
16. [File and Folder Naming](#16-file-and-folder-naming)
17. [Dos and Don'ts](#17-dos-and-donts)
18. [Constraints](#18-constraints)
19. [Checklist Before Pushing Code](#19-checklist-before-pushing-code)
20. [Definition of Done](#20-definition-of-done)
21. [Testing Standards](#21-testing-standards)
22. [Deployment](#22-deployment)

---

## 1. Project Overview

**Product name:** Wahala
**Description:** Real-time multiplayer web card game. The backend is responsible for all game logic, authentication, persistent data storage, real-time WebSocket communication, and business rules enforcement.

**Backend repo:** `wahala-backend`
**Runtime:** Node.js
**Deploy target:** Railway
**Database:** Neon PostgreSQL
**Email:** Resend

**The backend is the single source of truth for all game state. The client renders what the server tells it. The client never decides what is valid.**

---

## 2. Repo Structure

```
wahala-backend/
  src/
    config/
      db.ts                  # Drizzle + Neon connection
      env.ts                 # Validated environment variables (zod)
      socket.ts              # Socket.io server setup
      logger.ts              # Pino logger instance
      constants.ts           # App-wide constants (not game-specific)
    controllers/
      authController.ts
      roomController.ts
      gameController.ts
      profileController.ts
    db/
      schema/
        users.ts             # Users table schema
        rooms.ts             # Rooms table schema
        games.ts             # Games table schema
        players.ts           # Players-in-game table schema
        rounds.ts            # Round results table schema
        roundResults.ts      # Per-player round result schema
        gameHistory.ts       # Game history records schema
        classXP.ts           # Per-class XP tracking schema
        refreshTokens.ts     # Refresh token storage schema
      migrations/            # Drizzle migration files
      index.ts               # Drizzle instance export
    middleware/
      auth.ts                # JWT verification middleware
      rateLimiter.ts         # Rate limiting middleware
      errorHandler.ts        # Global error handler
    routes/
      auth.ts
      rooms.ts
      game.ts
      profile.ts
    schemas/
      auth.ts                # Zod schemas for auth endpoints
      rooms.ts               # Zod schemas for room endpoints
      game.ts                # Zod schemas for game endpoints
      profile.ts             # Zod schemas for profile endpoints
    services/
      authService.ts         # Auth business logic
      roomService.ts         # Room management logic
      gameService.ts         # Game lifecycle orchestration
      roundService.ts        # Round resolution logic
      playerService.ts       # Player state management
      xpService.ts           # XP and coin calculation
      shopService.ts         # Shop purchase validation and application
      profileService.ts      # Profile read/update logic
      emailService.ts        # Resend email wrapper
      eventBus.ts            # Internal event emitter for decoupled communication
    sockets/
      handlers/
        roomHandlers.ts      # Lobby WebSocket events
        gameHandlers.ts      # In-game WebSocket events
        reactionHandlers.ts  # Reaction window events
      socketManager.ts       # Central socket event registration and CORS setup
    game/
      engine/
        cardEngine.ts        # Card validity, deck management
        abilityEngine.ts     # Class ability resolution
        ruleEngine.ts        # Dynamic rule activation and enforcement
        tenderEngine.ts      # Round end tender calculation
        comboEngine.ts       # Combo detection and resolution
        shopEngine.ts        # Shop item application logic
        timerEngine.ts       # Turn timeout management and enforcement
      state/
        gameState.ts         # In-memory game state manager
      constants/
        cards.ts             # Card definitions
        classes.ts           # Class and ability definitions
        rules.ts             # Rule pool definitions
    types/
      game.ts
      user.ts
      room.ts
      api.ts
      socket.ts
    utils/
      jwt.ts                 # Token sign and verify helpers
      hash.ts                # Password hashing (bcrypt)
      deck.ts                # Deck building and shuffling
      appError.ts            # AppError class definition
      response.ts            # Standardised API response helpers
    app.ts                   # Express app setup
    server.ts                # Entry point — HTTP + Socket.io server
  vitest.config.ts
  drizzle.config.ts
  tsconfig.json
  .env.example
  package.json
```

---

## 3. Tech Stack

| Concern | Tool | Version | Notes |
|---|---|---|---|
| Runtime | Node.js | 20+ LTS | Required for stable WebSocket performance |
| Language | TypeScript | 5+ | Strict mode always on |
| HTTP framework | Express | 4+ | Minimal, well-understood |
| WebSocket | Socket.io | 4+ | Must match client version exactly |
| ORM | Drizzle ORM | latest | Type-safe, lightweight, Neon-compatible |
| Database | Neon PostgreSQL | — | Serverless Postgres |
| Auth tokens | JWT (jsonwebtoken) | 9+ | Self-managed, no third-party auth service |
| Password hashing | bcrypt | 5+ | Min 12 salt rounds |
| Validation | Zod | 3+ | Request body and env variable validation |
| Email | Resend | latest | Transactional email only |
| Rate limiting | express-rate-limit | 7+ | Per-IP and per-user limits |
| Logging | Pino | 8+ | Structured JSON logging |
| Testing | Vitest | latest | Unit and integration tests |
| Dev runner | tsx | latest | TypeScript execution with watch mode for development |
| Process manager | Railway native | — | No PM2 needed on Railway |

**Do not add new dependencies without documenting why here.**

---

## 4. Architecture Overview

```
Client (React)
    │
    ├── HTTP (REST)  ──→  Express Router
    │                         │
    │                     Controller
    │                         │
    │                      Service
    │                         │
    │                    Drizzle ORM
    │                         │
    │                  Neon PostgreSQL
    │
    └── WebSocket  ──→  Socket.io Server
                             │
                         Socket Handlers
                             │
                          Services
                             │
                        Game Engine
                             │
                     In-Memory Game State
                             │
                    Broadcast to all clients
```

**Two data paths:**

**REST (HTTP)** — used for stateless operations: auth, profile, room creation, game history, XP lookup. These are request/response cycles with no persistent connection.

**WebSocket** — used for everything real-time during a game: card plays, ability activations, rule triggers, turn changes, round end, disconnect events. These are persistent connections for the duration of a game session.

**The game engine runs entirely on the server.** Clients send intent (e.g. "I want to play card X"). The server validates, applies the action, updates game state, and broadcasts the result to all connected clients.

### Internal Event Bus

The game engine communicates with the socket layer through an internal event bus (`services/eventBus.ts`). This prevents direct coupling between the game engine and Socket.io:

```
Game Engine → eventBus.emit('game:card:played', payload) → Socket.io broadcasts
```

The event bus uses a simple `EventEmitter` pattern. Services and socket handlers subscribe to relevant events. The game engine never imports from `socket.io` directly.

---

## 5. API Design Standards

### Base URL
```
Production:  https://api.wahala.gg/v1
Development: http://localhost:3001/v1
```

### URL conventions
- Lowercase, hyphen-separated: `/game-history` not `/gameHistory`
- Plural nouns for resources: `/rooms`, `/games`, `/players`
- Nested resources for ownership: `/rooms/:roomId/players`
- Actions that are not CRUD use verbs: `/auth/refresh`, `/rooms/:roomId/kick`

### HTTP method conventions

| Method | Usage |
|---|---|
| `GET` | Fetch data, never mutate |
| `POST` | Create a resource or trigger an action |
| `PATCH` | Partial update of a resource |
| `DELETE` | Remove a resource |
| `PUT` | Full replacement — avoid unless necessary |

### Request / Response format

All requests and responses use `application/json`.

**Standard success response:**
```json
{
  "success": true,
  "data": { ... },
  "meta": { "page": 1, "total": 42 }
}
```

**Standard error response:**
```json
{
  "success": false,
  "error": {
    "code": "ROOM_NOT_FOUND",
    "message": "The requested room does not exist.",
    "statusCode": 404
  }
}
```

`meta` is only included on paginated responses. `data` is always present on success. `error` is always present on failure. Never mix both in the same response.

### Response helpers

The `utils/response.ts` file exports two helper functions:

```typescript
// Success response — wraps data and optional meta
function success<T>(data: T, meta?: Record<string, unknown>): ApiSuccessResponse<T>

// Error response — wraps error code, message, and status
function error(code: string, message: string, statusCode?: number): ApiErrorResponse
```

Every controller returns responses using these helpers. Never construct response objects manually.

### Endpoint inventory

#### Auth
```
POST   /v1/auth/signup              # Email + password signup
POST   /v1/auth/login               # Email + password login
POST   /v1/auth/logout              # Invalidate refresh token
POST   /v1/auth/refresh             # Refresh access token
POST   /v1/auth/forgot-password     # Send reset email via Resend
POST   /v1/auth/reset-password      # Apply new password with reset token
POST   /v1/auth/google              # Google OAuth token exchange
POST   /v1/auth/apple               # Apple OAuth token exchange
```

#### Rooms
```
GET    /v1/rooms                    # List public rooms (with filters)
POST   /v1/rooms                    # Create a room
GET    /v1/rooms/:roomId            # Get room details
PATCH  /v1/rooms/:roomId            # Update room settings (host only)
DELETE /v1/rooms/:roomId            # Disband room (host only)
POST   /v1/rooms/:roomId/join       # Join a room
POST   /v1/rooms/:roomId/leave      # Leave a room
POST   /v1/rooms/:roomId/kick       # Kick a player (host only)
POST   /v1/rooms/:roomId/ready      # Toggle ready status
POST   /v1/rooms/:roomId/start      # Start the game (host only)
```

#### Game
```
GET    /v1/games/:gameId            # Get game details and current state
GET    /v1/games/:gameId/state      # Get full state snapshot (used on reconnect)
GET    /v1/games/:gameId/results    # Get final results after game ends
```

#### Profile
```
GET    /v1/profile/me               # Get authenticated user's full profile
GET    /v1/profile/:userId          # Get public profile of any user
PATCH  /v1/profile/me               # Update username or email
PATCH  /v1/profile/me/password      # Change password
GET    /v1/profile/me/game-history  # Paginated game history
```

**[EXPANSION] — Future endpoints not built in V1:**
```
GET    /v1/leaderboard              # Global leaderboard
POST   /v1/friends/request          # Send friend request
GET    /v1/friends                  # List friends
GET    /v1/profile/me/achievements  # Achievements system
```

---

## 6. Database Schema

All tables use UUID primary keys. All timestamps are stored as UTC.

### `users`
```sql
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username        VARCHAR(30) UNIQUE NOT NULL,
  email           VARCHAR(255) UNIQUE NOT NULL,
  password_hash   VARCHAR(255),              -- NULL for OAuth-only accounts
  google_id       VARCHAR(255) UNIQUE,
  apple_id        VARCHAR(255) UNIQUE,
  overall_level   INTEGER NOT NULL DEFAULT 1,
  total_xp        INTEGER NOT NULL DEFAULT 0,
  coins           INTEGER NOT NULL DEFAULT 0,
  title           VARCHAR(50) DEFAULT 'Newcomer',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### `refresh_tokens`
```sql
CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### `class_xp`
```sql
CREATE TABLE class_xp (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_name  VARCHAR(20) NOT NULL,          -- 'joker' | 'wall' | 'striker' | 'mastermind'
  xp          INTEGER NOT NULL DEFAULT 0,
  level       INTEGER NOT NULL DEFAULT 1,
  times_used  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, class_name)
);
```

### `rooms`
```sql
CREATE TABLE rooms (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(10) UNIQUE NOT NULL,  -- e.g. 'WHL-4829'
  name            VARCHAR(60) NOT NULL,
  host_id         UUID NOT NULL REFERENCES users(id),
  game_mode       VARCHAR(20) NOT NULL,          -- 'classic' | 'progression'
  visibility      VARCHAR(10) NOT NULL,          -- 'public' | 'private'
  max_players     INTEGER NOT NULL DEFAULT 6,
  round_count     INTEGER,                       -- NULL for classic elimination
  timer_enabled   BOOLEAN NOT NULL DEFAULT FALSE,
  status          VARCHAR(20) NOT NULL DEFAULT 'waiting',  -- 'waiting' | 'in_progress' | 'finished' | 'disbanded'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### `room_players`
```sql
CREATE TABLE room_players (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id),
  is_ready    BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, user_id)
);
```

### `games`
```sql
CREATE TABLE games (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id         UUID NOT NULL REFERENCES rooms(id),
  game_mode       VARCHAR(20) NOT NULL,
  total_rounds    INTEGER,
  deck_count      INTEGER NOT NULL DEFAULT 1,
  status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- 'active' | 'finished'
  winner_id       UUID REFERENCES users(id),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at        TIMESTAMPTZ
);
```

### `game_players`
```sql
CREATE TABLE game_players (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id),
  status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- 'active' | 'eliminated' | 'spectating'
  final_position  INTEGER,
  total_xp_earned INTEGER NOT NULL DEFAULT 0,
  coins_earned    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (game_id, user_id)
);
```

### `rounds`
```sql
CREATE TABLE rounds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round_number    INTEGER NOT NULL,
  winner_id       UUID REFERENCES users(id),
  loser_id        UUID REFERENCES users(id),          -- tender loser
  end_condition   VARCHAR(30) NOT NULL,               -- 'check_up' | 'market_exhausted'
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at        TIMESTAMPTZ
);
```

### `round_results`
```sql
CREATE TABLE round_results (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id        UUID NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id),
  class_used      VARCHAR(20) NOT NULL,
  card_value_sum  INTEGER NOT NULL,
  position        INTEGER NOT NULL,
  xp_earned       INTEGER NOT NULL DEFAULT 0,
  coins_earned    INTEGER NOT NULL DEFAULT 0,
  was_eliminated  BOOLEAN NOT NULL DEFAULT FALSE
);
```

### `game_history`
```sql
CREATE TABLE game_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         UUID NOT NULL REFERENCES games(id),
  user_id         UUID NOT NULL REFERENCES users(id),
  position        INTEGER NOT NULL,
  game_mode       VARCHAR(20) NOT NULL,
  player_count    INTEGER NOT NULL,
  xp_earned       INTEGER NOT NULL DEFAULT 0,
  coins_earned    INTEGER NOT NULL DEFAULT 0,
  class_most_used VARCHAR(20),
  played_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Indexes
```sql
-- Performance-critical indexes
CREATE INDEX idx_rooms_status ON rooms(status);
CREATE INDEX idx_rooms_visibility ON rooms(visibility);
CREATE INDEX idx_game_players_game_id ON game_players(game_id);
CREATE INDEX idx_game_players_user_id ON game_players(user_id);
CREATE INDEX idx_game_history_user_id ON game_history(user_id);
CREATE INDEX idx_round_results_round_id ON round_results(round_id);
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX idx_class_xp_user_id ON class_xp(user_id);
```

**[EXPANSION] — Tables not built in V1:**
```sql
-- Achievements system
CREATE TABLE achievements ( ... );
CREATE TABLE user_achievements ( ... );

-- Friends system
CREATE TABLE friend_requests ( ... );
CREATE TABLE friendships ( ... );

-- Leaderboard (materialised view or dedicated table)
CREATE TABLE leaderboard_snapshots ( ... );

-- Custom avatar storage reference
ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500);
```

---

## 7. WebSocket Event System

### Connection lifecycle

```
Client connects with auth token and gameId query param
  → Server verifies JWT
  → Server verifies player belongs to this game
  → Server joins client to Socket.io room: game:{gameId}
  → Server emits game:stateSnapshot to this client only
  → Game proceeds
```

If JWT is invalid or player does not belong to the game, the connection is rejected immediately with a `connection_error` event.

### Socket.io CORS configuration

Socket.io must be configured with its own CORS options matching the Express CORS settings:

```typescript
const io = new Server(httpServer, {
  cors: {
    origin: env.FRONTEND_URL,
    credentials: true,
    methods: ['GET', 'POST'],
  },
})
```

### Event naming convention

```
noun:verb

All lowercase. Colon separator. No abbreviations.
```

### Event inventory

#### Client → Server (actions the client sends)

```typescript
// Lobby events
'room:ready'              // Toggle ready status
'room:settings:update'    // Host updates room settings
'room:start'              // Host starts the game

// Pre-round events
'round:class:select'      // Player selects a class
'round:shop:purchase'     // Player buys a shop item

// In-game events
'game:card:play'          // Player plays a card
'game:card:draw'          // Player draws from market
'game:ability:use'        // Player activates class ability
'game:reaction:respond'   // Player responds to reaction window (reflect or absorb)
'game:state:request'      // Client requests full state snapshot (used on reconnect)

// Spectator events
'spectator:reaction'      // Spectator sends an emoji reaction
```

#### Server → Client (events the server broadcasts)

```typescript
// Connection
'game:stateSnapshot'      // Full game state — sent on connect and reconnect

// Lobby events
'lobby:playerJoined'      // A player joined the lobby
'lobby:playerLeft'        // A player left the lobby
'lobby:playerReady'       // A player toggled ready
'lobby:settingsUpdated'   // Host updated room settings
'lobby:gameStarting'      // Game is about to start (3s countdown)

// Pre-round
'round:classSelection:open'   // Class selection phase started
'round:classSelection:closed' // All players selected, proceeding
'round:shop:open'             // Shop phase started
'round:started'               // Round is beginning

// In-game
'game:card:played'            // A card was played — includes new active card and next player
'game:card:drawn'             // A player drew from market
'game:turn:changed'           // Turn moved to next player
'game:ability:activated'      // A class ability was used
'game:rule:activated'         // A dynamic rule entered play
'game:rule:expired'           // A dynamic rule was removed
'game:reaction:window:opened' // Joker has 5 seconds to respond to a penalty
'game:reaction:window:closed' // Reaction window resolved
'game:combo:detected'         // A combo was detected
'game:market:low'             // Market dropped below 10 cards (warning)

// Round end
'round:ended'                 // Round is over — includes tender result and positions
'round:xp:awarded'            // XP and coins distributed
'round:player:eliminated'     // A player was eliminated (Classic mode)

// Game end
'game:ended'                  // Game is fully over — includes final standings

// Player state
'player:disconnected'         // A player lost connection
'player:reconnected'          // A player reconnected
'player:kicked'               // A player was kicked by host

// Spectator
'spectator:joined'            // A spectator joined
'spectator:reaction'          // A spectator reacted
```

### Event payload standards

Every event payload must include a `timestamp` field.

```typescript
// Example: game:card:played
{
  timestamp: '2026-04-20T09:41:00.000Z',
  playedBy: 'user_uuid',
  card: {
    id: 'card_uuid',
    number: 7,
    suit: 'Circle',
    type: 'normal'
  },
  activeCard: { ... },
  nextPlayerId: 'user_uuid',
  timerSeconds: 20
}
```

### Broadcasting rules

| Situation | Broadcast to |
|---|---|
| Card played | All players in game room |
| State snapshot | Requesting client only |
| Reaction window opened | Targeted player only |
| XP awarded | Individual player only |
| Player eliminated | All players in game room |
| Spectator reaction | All players and spectators |

Use Socket.io rooms for targeted broadcasts:
```typescript
// All players in game
io.to(`game:${gameId}`).emit('game:card:played', payload)

// Single player
io.to(`user:${userId}`).emit('game:reaction:window:opened', payload)

// Single player on connect
socket.emit('game:stateSnapshot', snapshot)
```

Each authenticated socket joins two rooms on connect:
1. `game:{gameId}` — the game room
2. `user:{userId}` — the personal room for targeted events

---

## 8. Authentication and Authorisation

### Token strategy

Two tokens per session:

| Token | Expiry | Storage | Purpose |
|---|---|---|---|
| Access token (JWT) | 15 minutes | Memory (client) | Authenticate HTTP requests |
| Refresh token | 7 days | HttpOnly cookie | Get new access tokens |

**Access tokens are short-lived and stateless.** The server does not store them.
**Refresh tokens are stored in the `refresh_tokens` table** as a bcrypt hash. This allows invalidation (logout, suspicious activity).

### JWT payload
```typescript
interface JWTPayload {
  sub: string        // user ID
  username: string
  iat: number        // issued at
  exp: number        // expiry
}
```

Never put sensitive data in the JWT payload. The payload is base64 encoded, not encrypted.

### Auth middleware
```typescript
// middleware/auth.ts
export async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json(error('UNAUTHORIZED', 'No token provided'))

  try {
    const payload = verifyAccessToken(token)
    req.user = payload
    next()
  } catch {
    return res.status(401).json(error('TOKEN_EXPIRED', 'Access token expired or invalid'))
  }
}
```

### OAuth strategy (Google and Apple)

1. Client receives OAuth token from Google or Apple after user authenticates.
2. Client sends that token to `POST /v1/auth/google` or `POST /v1/auth/apple`.
3. Server verifies the token with the respective provider.
4. Server finds or creates the user record.
5. Server issues Wahala JWT access + refresh tokens.
6. From this point, the flow is identical to email/password auth.

### Password rules
- Minimum 8 characters
- Hashed with bcrypt at 12 salt rounds minimum
- Plain text passwords are never logged, stored, or returned

### WebSocket authentication
Socket.io connections are authenticated via the JWT access token passed in the `auth` handshake:

```typescript
// Client sends:
const socket = io(WS_URL, {
  auth: { token: accessToken },
  query: { gameId }
})

// Server verifies on connection:
io.use((socket, next) => {
  const token = socket.handshake.auth.token
  try {
    const payload = verifyAccessToken(token)
    socket.data.user = payload
    next()
  } catch {
    next(new Error('UNAUTHORIZED'))
  }
})
```

**[EXPANSION] — Not in V1:**
- Two-factor authentication (2FA)
- Session management dashboard (view and revoke active sessions)
- Magic link login

---

## 9. Game State Machine

The game has a strict state machine. Every transition is validated on the server. Clients cannot force a state change — they can only request one.

```
WAITING
  └─→ CLASS_SELECTION    (host starts game)
        └─→ SHOP          (all players selected class)
              └─→ ROUND_ACTIVE   (shop phase complete)
                    ├─→ ROUND_ENDED   (check up or market exhausted)
                    │     ├─→ CLASS_SELECTION   (next round, not last round)
                    │     └─→ GAME_ENDED        (last round or last player standing)
                    └─→ GAME_ENDED   (only one player left — Classic mode)
```

### Turn state within ROUND_ACTIVE

```
TURN_START
  └─→ AWAITING_PLAY      (player must play or draw)
        ├─→ REACTION_WINDOW   (penalty card played — target has 5s to respond)
        │     └─→ TURN_START  (reaction resolved)
        └─→ TURN_START   (card played normally)
```

### State machine rules
- The server maintains the current game phase in memory.
- Any socket event received out of phase is ignored and logged.
- If a player sends `game:card:play` during `CLASS_SELECTION`, it is rejected silently.
- Phase transitions are atomic — no partial states.

### In-memory game state structure

```typescript
interface InMemoryGameState {
  gameId: string
  phase: GamePhase
  mode: GameMode
  round: number
  totalRounds: number | null
  currentTurnPlayerId: string
  turnOrder: string[]           // ordered player ID array
  players: Map<string, PlayerState>
  deck: Card[]
  discardPile: Card[]
  activeCard: Card
  activeRules: ActiveRule[]
  timerSeconds: number | null
  reactionWindow: ReactionWindow | null
  comboChain: Card[]
  deckCount: number
}

interface PlayerState {
  userId: string
  hand: Card[]
  class: ClassName | null
  abilityUsed: boolean
  shopItemActive: ShopItem | null
  status: PlayerStatus
  cardValueSum: number          // recalculated each turn end
}
```

Game state lives **in memory on the server** for performance. It is persisted to the database only at round end and game end.

### Service vs State Manager boundary

| Concern | `gameService.ts` | `gameState.ts` |
|---|---|---|
| Orchestrates game flow | ✓ | — |
| Calls engine modules | ✓ | — |
| Persists to database | ✓ | — |
| Manages in-memory state | — | ✓ |
| Provides getters/setters | — | ✓ |
| Handles phase transitions | — | ✓ |

`gameService` is the entry point that coordinates the game engines and database persistence. `gameState` is a lightweight in-memory store that `gameService` reads and writes to. Neither directly emits socket events — they use the event bus instead.

### Timer management

The `timerEngine.ts` manages all turn timers on the server:

```typescript
// timerEngine.ts
startTurnTimer(gameId: string, playerId: string, durationMs: number): void
cancelTurnTimer(gameId: string): void
getRemainingTime(gameId: string): number | null
```

When a turn starts, `timerEngine` sets a server-side `setTimeout` equal to the turn duration. If no action arrives before the timeout, the timer engine triggers the configured penalty (auto-draw or auto-pass). Timers are cancelled when the player acts before the deadline.

### Combo engine

The `comboEngine.ts` detects and resolves card combos during play:

```typescript
// comboEngine.ts
detectCombo(playedCard: Card, previousCard: Card, activeRules: RuleType[]): Combo | null
resolveCombo(combo: Combo, gameState: InMemoryGameState): ComboResolution
```

**Combo types:**
- **Suit streak** — 3+ consecutive cards of the same suit
- **Number match** — 2+ cards with the same number played in sequence
- **Chaos cascade** — a chain reaction triggered by chaotic rules (max 3 chain links)
- **Check-up burst** — playing the final card triggers immediate round end detection

Combos are detected on each card play by checking against the previous card in the discard pile. The combo chain resets at the start of each new turn. Max combo chain length is 3.

### Shop engine

The `shopEngine.ts` handles shop item application during the SHOP phase:

```typescript
// shopEngine.ts
purchaseItem(userId: string, gameId: string, itemId: ShopItemId): PurchaseResult
applyItem(gameId: string, userId: string, item: ShopItem): void
getAvailableItems(gameId: string, userId: string): ShopItem[]
```

**Shop items:**
| Item | Price | Effect |
|---|---|---|
| Draw Peek | 30 coins | See the top card of the market before drawing |
| Shield Token | 40 coins | Survive one elimination round |
| Combo Boost | 30 coins | +1 to max combo chain length this round |

---

### State machine state definition

```typescript
type GamePhase = 'waiting' | 'classSelection' | 'shop' | 'roundActive' | 'roundEnded' | 'gameEnded'
type TurnPhase = 'turnStart' | 'awaitingPlay' | 'reactionWindow'
```

This means at any point during `roundActive`, the server tracks both the `GamePhase` and the `TurnPhase`.

---

## 10. Service Layer

Services contain all business logic. Controllers call services. Services call the database via Drizzle. Services never directly handle HTTP or WebSocket concerns.

### Service responsibilities

```typescript
// authService.ts
signupWithEmail(data: SignupInput): Promise<AuthResult>
loginWithEmail(data: LoginInput): Promise<AuthResult>
refreshAccessToken(refreshToken: string): Promise<string>
logout(userId: string, refreshToken: string): Promise<void>
sendPasswordResetEmail(email: string): Promise<void>
resetPassword(token: string, newPassword: string): Promise<void>
verifyGoogleToken(idToken: string): Promise<OAuthProfile>
verifyAppleToken(idToken: string): Promise<OAuthProfile>

// roomService.ts
createRoom(hostId: string, data: CreateRoomInput): Promise<Room>
getRooms(params: RoomFilterParams): Promise<Room[]>
getRoom(roomId: string): Promise<Room>
updateRoom(roomId: string, hostId: string, data: UpdateRoomInput): Promise<Room>
disbandRoom(roomId: string, hostId: string): Promise<void>
joinRoom(roomId: string, userId: string): Promise<void>
leaveRoom(roomId: string, userId: string): Promise<void>
kickPlayer(roomId: string, hostId: string, targetId: string): Promise<void>
setReady(roomId: string, userId: string, ready: boolean): Promise<RoomReadyState>
startGame(roomId: string, hostId: string): Promise<Game>

// gameService.ts
// Orchestrates the game lifecycle. Calls engine modules, manages in-memory state, persists to DB.
getGameState(gameId: string): Promise<GameStateSnapshot>
handleCardPlay(gameId: string, userId: string, cardId: string): Promise<CardPlayResult>
handleCardDraw(gameId: string, userId: string): Promise<CardDrawResult>
handleAbilityUse(gameId: string, userId: string, abilityId: string, targetId?: string): Promise<AbilityResult>
handleReactionResponse(gameId: string, userId: string, action: 'reflect' | 'absorb', targetId?: string): Promise<ReactionResult>
handleClassSelection(gameId: string, userId: string, className: ClassName): Promise<void>
handleShopPurchase(gameId: string, userId: string, itemId: ShopItemId): Promise<void>

// roundService.ts
endRound(gameId: string): Promise<RoundResult>
calculateTender(players: PlayerState[]): TenderResult
awardXPAndCoins(gameId: string, roundResult: RoundResult): Promise<void>
checkGameEnd(gameId: string): Promise<boolean>

// playerService.ts
getPlayerState(gameId: string, userId: string): Promise<PlayerState>
updatePlayerStatus(gameId: string, userId: string, status: PlayerStatus): Promise<void>
eliminatePlayer(gameId: string, userId: string): Promise<void>
reconnectPlayer(gameId: string, userId: string): Promise<void>

// shopService.ts
getShopItems(gameId: string, userId: string): ShopItem[]
purchaseItem(gameId: string, userId: string, itemId: ShopItemId): Promise<PurchaseResult>
validatePurchase(userId: string, itemId: ShopItemId): boolean

// profileService.ts
getMyProfile(userId: string): Promise<Profile>
getPublicProfile(targetUserId: string): Promise<PublicProfile>
updateUsername(userId: string, newUsername: string): Promise<Profile>
updateEmail(userId: string, newEmail: string): Promise<void>
changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>
getGameHistory(userId: string, page: number, limit: number): Promise<PaginatedResult<GameHistoryEntry>>

// xpService.ts
calculateRoundXP(position: number, bonuses: XPBonus[]): number
calculateCoinReward(position: number, actions: PlayerAction[]): number
applyXPToClass(userId: string, className: ClassName, xp: number): Promise<ClassXPResult>
checkLevelUp(userId: string, className: ClassName): Promise<LevelUpResult | null>
```

### Controller responsibilities

Controllers are thin. They:
1. Validate the request body with Zod using the schema from `schemas/`
2. Call the appropriate service
3. Return the standardised response using `response.ts` helpers

```typescript
// controllers/roomController.ts
export async function createRoom(req: Request, res: Response) {
  const data = createRoomSchema.parse(req.body)  // throws ZodError if invalid
  const room = await roomService.createRoom(req.user.sub, data)
  return res.status(201).json(success(room))
}
```

**Validation flows through Zod schemas defined in `schemas/`, not through middleware.** The `middleware/validate.ts` approach was considered but the controller-level pattern was chosen for clarity — each endpoint's validation rules live in a named schema alongside its route, making it explicit which body shape each endpoint expects. This also avoids the indirection of a generic middleware that would need to map routes to schemas.

---

## 11. Security Standards

### Input validation
- Every request body is validated with Zod before reaching the service layer.
- Validation schemas live in `src/schemas/` alongside their route files.
- Any request that fails validation returns `400` with a structured error listing which fields failed.

### SQL injection
- All database queries go through Drizzle ORM's query builder.
- Raw SQL is forbidden unless absolutely necessary and reviewed.
- If raw SQL is used, it must use parameterised queries only.

### XSS prevention
- All user-generated content (usernames, room names) is sanitised before storage.
- Content is never rendered as raw HTML on the client.

### CORS
- `Access-Control-Allow-Origin` is set to the exact frontend domain only.
- Wildcard `*` is never used in production.

```typescript
app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
}))
```

### Helmet
- `helmet()` middleware is applied to all Express routes for security headers.

### Game integrity
- **The server validates every card play.** A card is only valid if it matches the active card's number or suit, the player has that card in their hand, and it is their turn.
- **Clients never calculate game outcomes.** The server calculates tender, XP, and round results.
- **Ability uses are validated server-side.** If a player tries to use an ability they've already used this round, or one they don't have access to at their class level, the server rejects it silently.
- **Reaction window timing is enforced server-side.** The server starts a 5-second timeout. If no response arrives, the penalty is applied automatically regardless of what the client claims.

---

## 12. Rate Limiting

### Auth endpoints (strict)
```typescript
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutes
  max: 10,                     // 10 attempts per window
  message: error('RATE_LIMITED', 'Too many attempts. Try again in 15 minutes.'),
  standardHeaders: true,
  legacyHeaders: false,
})

// Applied to: POST /auth/login, POST /auth/signup, POST /auth/forgot-password
```

### General API endpoints (moderate)
```typescript
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,         // 1 minute
  max: 100,                    // 100 requests per minute per IP
  message: error('RATE_LIMITED', 'Too many requests.'),
})

// Applied to all routes globally
```

### Room creation (anti-spam)
```typescript
const roomCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,                      // Max 5 rooms created per minute per user
})
```

**[EXPANSION] — V2 rate limiting improvements:**
- Per-user rate limiting using JWT `sub` claim instead of IP only
- Redis-backed rate limiting for distributed deployments
- Adaptive limits based on account age and trust score

---

## 13. Error Handling Standards

### Error codes
All errors use a string error code in `SCREAMING_SNAKE_CASE`. This allows the client to handle specific errors programmatically.

```typescript
// Standard error codes
'UNAUTHORIZED'              // 401 — no or invalid token
'FORBIDDEN'                 // 403 — valid token but not permitted
'NOT_FOUND'                 // 404 — resource does not exist
'VALIDATION_ERROR'          // 400 — request body failed schema validation
'RATE_LIMITED'              // 429 — too many requests
'INTERNAL_ERROR'            // 500 — unexpected server error
'ROOM_NOT_FOUND'            // 404 — specific room not found
'ROOM_FULL'                 // 409 — room is at max capacity
'ROOM_ALREADY_STARTED'      // 409 — game already in progress
'GAME_NOT_FOUND'            // 404
'INVALID_CARD_PLAY'         // 422 — card play failed validation
'NOT_YOUR_TURN'             // 422 — player acted out of turn
'ABILITY_ALREADY_USED'      // 422
'INSUFFICIENT_COINS'        // 422 — shop purchase failed
'USERNAME_TAKEN'            // 409
'EMAIL_TAKEN'               // 409
'INVALID_CREDENTIALS'       // 401 — wrong email or password
'TOKEN_EXPIRED'             // 401
```

### AppError class

Lives at `src/utils/appError.ts`:

```typescript
export class AppError extends Error {
  constructor(
    public code: string,
    public message: string,
    public statusCode: number = 400,
  ) {
    super(message)
  }
}

// Usage in service layer:
throw new AppError('ROOM_FULL', 'This room is at maximum capacity.', 409)
```

### Global error handler

Lives at `src/middleware/errorHandler.ts`:

```typescript
export function globalErrorHandler(err, req, res, _next) {
  // ZodError — validation failure
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        statusCode: 400,
        fields: err.errors,
      }
    })
  }

  // AppError — known business logic error
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        statusCode: err.statusCode,
      }
    })
  }

  // Unknown error — log and return 500
  logger.error({ err }, 'Unhandled error')
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      statusCode: 500,
    }
  })
}
```

---

## 14. Logging

Use **Pino** for structured JSON logging. Never use `console.log` in production code.

```typescript
// config/logger.ts
import pino from 'pino'

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty' }
    : undefined,
})
```

### What to log

| Level | When |
|---|---|
| `error` | Unhandled exceptions, database failures, auth failures |
| `warn` | Rate limit hits, rejected socket connections, invalid game actions |
| `info` | Game started, game ended, player joined, player eliminated |
| `debug` | Card played, turn changed (only in development) |

### What never to log
- Passwords or password hashes
- JWT tokens or refresh tokens
- Full request bodies on auth endpoints
- Card hands (these are private game data)

---

## 15. Environment Variables

```bash
# .env.example — commit this file, never commit .env

# Server
NODE_ENV=development
PORT=3001
LOG_LEVEL=info

# Database
DATABASE_URL=postgresql://user:password@host/wahala

# JWT
JWT_ACCESS_SECRET=your_access_secret_here
JWT_REFRESH_SECRET=your_refresh_secret_here
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Frontend (for CORS)
FRONTEND_URL=http://localhost:5173

# OAuth
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
APPLE_CLIENT_ID=your_apple_client_id
APPLE_TEAM_ID=your_apple_team_id
APPLE_KEY_ID=your_apple_key_id
APPLE_PRIVATE_KEY=your_apple_private_key

# Email
RESEND_API_KEY=your_resend_api_key
EMAIL_FROM=noreply@wahala.gg

# Rate limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_AUTH=10
```

All environment variables are validated at startup using Zod:

```typescript
// config/env.ts
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  FRONTEND_URL: z.string().url(),
  RESEND_API_KEY: z.string(),
  // ... etc
})

export const env = envSchema.parse(process.env)
// If any variable is missing or invalid, the server refuses to start.
```

---

## 16. File and Folder Naming

| Type | Convention | Example |
|---|---|---|
| Controllers | camelCase | `roomController.ts` |
| Services | camelCase | `roomService.ts` |
| Routes | camelCase | `rooms.ts` |
| Zod schemas | camelCase | `rooms.ts` |
| Middleware | camelCase | `auth.ts` |
| Socket handlers | camelCase | `gameHandlers.ts` |
| Schema files (Drizzle) | camelCase | `users.ts` |
| Type files | camelCase | `game.ts` |
| Utility files | camelCase | `jwt.ts` |
| Game engine files | camelCase | `cardEngine.ts` |
| Constants | camelCase | `cards.ts` |
| Folders | camelCase | `sockets/handlers/` |
| Test files | same name + `.test` | `roomService.test.ts` |

---

## 17. Dos and Don'ts

### DO
- Validate every request body with Zod before it reaches a service.
- Validate all environment variables at startup and refuse to start if any are missing.
- Use `AppError` for all known business logic errors.
- Use Drizzle ORM for all database queries.
- Keep controllers thin — validation and service call only.
- Put all business logic in the service layer.
- Enforce all game rules server-side. Trust nothing from the client.
- Use Pino for all logging. Never `console.log`.
- Store only hashed refresh tokens in the database.
- Request game state snapshot from client on reconnect.
- Use parameterised queries if raw SQL is ever necessary.
- Keep in-memory game state and database state in sync at round and game boundaries.
- Document new socket events in this file when adding them.
- Use the `noun:verb` convention for all WebSocket event names.
- Set `HttpOnly` and `Secure` flags on the refresh token cookie.
- Use the event bus (`services/eventBus.ts`) for game engine → socket layer communication.

### DON'T
- Don't trust the client for game logic decisions. Validate everything server-side.
- Don't put business logic in controllers.
- Don't return raw database rows to the client. Transform them first.
- Don't log sensitive data (passwords, tokens, card hands).
- Don't use raw SQL unless absolutely necessary.
- Don't use `any` in TypeScript. Ever.
- Don't store plain text passwords.
- Don't store access tokens in the database.
- Don't allow wildcard CORS in production.
- Don't skip Zod validation on any endpoint.
- Don't let a game action succeed without verifying it's that player's turn.
- Don't broadcast private data to the wrong recipients (e.g. card hands to all players).
- Don't use `console.log`.
- Don't commit `.env`.
- Don't couple the game engine directly to Socket.io — use the event bus.

---

## 18. Constraints

These are hard limits for V1. They cannot be negotiated.

- **No horizontal scaling in V1.** In-memory game state means one server instance only. Railway runs one instance. This is fine for V1. See Redis expansion note.
- **No custom avatar uploads in V1.** Initials-based avatars only. No S3 or Cloudinary.
- **No public matchmaking in V1.** Room browser only. Auto-pairing is a V2 feature.
- **Max 12 players per game.** Enforced at room creation and join.
- **Max 3 decks (for 11–12 players).** Deck count calculated server-side.
- **Reaction window is exactly 5 seconds.** Enforced with a server-side `setTimeout`. Non-negotiable.
- **Max 2 active dynamic rules.** Enforced by the rule engine on every rule activation.
- **Chaotic rules have a 2-round cooldown.** Tracked in in-memory game state.
- **TypeScript strict mode cannot be turned off.**
- **All game outcomes (tender, XP, coins) are calculated on the server.** Client calculations are display-only.
- **Refresh tokens expire in 7 days.** Access tokens expire in 15 minutes. These values cannot be increased for security reasons.
- **Host disconnection: 60-second grace window, then room dissolves.** This is a game design decision, not a technical one. Do not change it without designer approval.
- **Max combo chain length is 3.** Enforced by the combo engine. Prevents infinite combo loops.

---

## 19. Checklist Before Pushing Code

### Architecture
- [ ] Does every controller only validate and call a service?
- [ ] Does every service contain the business logic?
- [ ] Are all request bodies validated with Zod?
- [ ] Are environment variables accessed via `env` (validated) not `process.env` directly?
- [ ] Is the event bus used for game engine → socket layer communication?

### TypeScript
- [ ] Does TypeScript compile with zero errors? (`tsc --noEmit`)
- [ ] Are there any `any` types?
- [ ] Do all service functions have explicit return type annotations?

### Security
- [ ] Is user input validated before reaching the service?
- [ ] Is the correct auth middleware applied to the route?
- [ ] Are sensitive fields excluded from API responses?
- [ ] Is any raw SQL parameterised?

### Game integrity
- [ ] Is the action validated against the current game phase?
- [ ] Is it verified that it is the player's turn before processing their action?
- [ ] Are game outcomes calculated on the server?

### WebSocket
- [ ] Does the new event follow the `noun:verb` naming convention?
- [ ] Is the event documented in this file?
- [ ] Is the broadcast targeted correctly (not leaking private data)?

### Database
- [ ] Does the migration file exist for schema changes?
- [ ] Are new queries going through Drizzle ORM?
- [ ] Are new columns indexed if they will be used in WHERE clauses?

### Code quality
- [ ] No `console.log` statements left in?
- [ ] No `.env` file committed?
- [ ] Is Pino used for all logging?
- [ ] Are new dependencies documented in this file?

---

## 20. Definition of Done

A backend feature is done when:

1. The endpoint or socket event works correctly end to end.
2. Request validation rejects malformed input with a clear error.
3. Auth middleware is applied where required.
4. The appropriate error codes are returned for failure cases.
5. TypeScript compiles with zero errors.
6. No `any` types introduced.
7. Business logic lives in the service layer.
8. Sensitive data is not returned or logged.
9. Game actions are validated against turn order and game phase.
10. At least one unit test covers the core service logic.
11. The new socket event (if any) is documented in the event inventory above.

---

## 21. Testing Standards

**Test runner:** Vitest
**Coverage focus:** Critical paths, not percentage targets.

### What to test

**High priority (must test):**
- `cardEngine` — card validity logic
- `tenderEngine` — tender calculation
- `xpService` — XP and coin calculation
- `abilityEngine` — ability resolution and edge cases
- `ruleEngine` — rule tier gating and conflict checking
- `authService` — token generation, password hashing, OAuth flows
- Route guards — unauthenticated and unauthorised requests rejected correctly

**Medium priority (should test):**
- `roundService.endRound` — full round resolution flow
- `gameService.handleCardPlay` — card play validation
- `roomService` — room creation, join, kick, ready state
- `shopService` — purchase validation and coin deduction

**Low priority (nice to have):**
- Controller response shapes
- Database query correctness (integration tests with a test database)
- `comboEngine` — combo detection edge cases
- `timerEngine` — timeout enforcement and cancellation

### Test file location
```
services/roomService.ts
services/roomService.test.ts
```

### Test naming
```typescript
describe('tenderEngine', () => {
  describe('calculateTender', () => {
    it('returns the player with highest card value sum as loser', () => { ... })
    it('handles tie correctly by using turn order as tiebreaker', () => { ... })
    it('excludes eliminated players from tender calculation', () => { ... })
  })
})
```

---

## 22. Deployment

**Platform:** Railway
**Branch strategy:**
- `main` → production (auto-deploy on push)
- `dev` → staging (auto-deploy on push)
- Feature branches → no auto-deploy

**Start command (production):**
```bash
node dist/server.js
```

**Dev command:**
```bash
tsx watch src/server.ts
```

**Build command:**
```bash
tsc --outDir dist
```

**Health check endpoint:**
```
GET /health
→ 200 { "status": "ok", "uptime": 12345 }
```

Railway uses this to verify the server is running. It must always respond within 5 seconds.

### Drizzle config

`drizzle.config.ts` at project root:

```typescript
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/db/schema/*.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
```

**Database migrations:**
Run migrations manually before deploying breaking schema changes:
```bash
npx drizzle-kit generate   # Generate migration files from schema changes
npx drizzle-kit migrate    # Apply migrations to the database
```

Never run migrations automatically on server start in production.

### Vitest config

`vitest.config.ts` at project root:

```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
```

**[EXPANSION] — V2 deployment improvements:**
- Redis instance on Railway for game state persistence
- Multiple server instances with Redis-backed Socket.io adapter (`@socket.io/redis-adapter`) for cross-instance event broadcasting
- Separate worker process for XP and coin calculations
- CDN for static assets if landing page grows

---

## Appendix: Game Constants

### Card engine constants
```typescript
// game/constants/cards.ts
export const DECK_SIZE = 54           // Standard Whot deck
export const MAX_PLAYERS = 12
export const DECKS_PER_RANGE = {
  '2-5': 1,
  '6-10': 2,
  '11-12': 3,
}
```

### Class constants
```typescript
// game/constants/classes.ts
export const REACTION_WINDOW_MS = 5000
export const CLASS_COMMITMENT_BONUS = 0.10    // 10% XP bonus
export const MAX_ACTIVE_RULES = 2
export const CHAOTIC_RULE_COOLDOWN_ROUNDS = 2
```

### XP constants
```typescript
export const XP_FIRST_PLACE = 100
export const XP_SECOND_PLACE = 60
export const XP_TENDER_LOSER = 20
export const XP_MOST_COMBOS_BONUS = 20
export const XP_MOST_CHAOS_BONUS = 20
```

### Coin constants
```typescript
export const COINS_WIN = 50
export const COINS_SURVIVE = 20
export const COINS_ACTION_MIN = 10
export const COINS_ACTION_MAX = 20
```

### Shop prices
```typescript
export const SHOP_DRAW_PEEK = 30
export const SHOP_SHIELD_TOKEN = 40
export const SHOP_COMBO_BOOST = 30
```

### Level thresholds per class
```typescript
export const CLASS_LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000]
```

### Combo constants
```typescript
export const MAX_COMBO_CHAIN_LENGTH = 3
export const COMBO_SUIT_STREAK_MIN = 3    // Minimum consecutive same-suit cards for a combo
export const COMBO_NUMBER_MATCH_MIN = 2   // Minimum same-number cards for a combo
export const COMBO_CHAOS_CASCADE_MAX = 3  // Max chain reactions from chaotic rules
```

---

*Last updated: April 2026*
*Maintained by: Mkzay (Ayomikun Wahab-Jimoh)*
*For questions about this document, refer to the project lead before making changes.*
