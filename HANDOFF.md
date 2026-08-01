# WAHALA BACKEND — AGENT HANDOFF & STATUS DOCUMENT

> **Notice to incoming AI Agents**: Read this document first before taking any actions.
> This file records the exact status, decisions, and architecture of `wahala-backend`. Every time work is performed on this repository, this file MUST be updated.

---

## 1. What Wahala Is

Wahala is a real-time multiplayer card game built on the foundation of traditional Whot, enhanced with dynamic rule twists, class-based strategic abilities (Joker, Wall, Striker, Mastermind), and a round-by-round elimination economy. Unlike standard turn-based Whot, Wahala features a server-driven state machine, 5-second penalty reaction windows (interrupt system), instant card combo cascades, and dynamic environment rule cards (Light, Moderate, Chaotic tiers) that modify rules on the fly. The backend acts as the authoritative single source of truth for all game rules, card calculations, state transitions, authentication, and persistent progression.

---

## 2. Required Reading Order

Before writing code or running operations on `wahala-backend`, read the documentation in this exact sequence:

1. **`WAHALA_AGENT_GUARDRAILS.md`** — Governs agent behavior, scope limits, escalation protocols, and definition-of-done metrics.
2. **`WAHALA_BACKEND.md`** — The authoritative single source of truth for backend architecture, REST API standards, database schemas, and WebSocket protocols.
3. **`HANDOFF.md`** (this file) — Tracks current project status, locked decisions from past sessions, and immediate next steps.

---

## 3. Current Project Phase

- **Status**: Backend Game Engine, Core Services, Database Schema & Socket Layer **COMPLETE** (Phase 1–4 Verified).
- **Completed Features**:
  - Auth Service (JWT access/refresh tokens, bcrypt password hashing, Zod schema validation).
  - Room Service (Lobby creation, player join/leave/kick, ready toggle, host settings).
  - Deck & Card Engine (78 cards per base deck: 70 Whot shape/numbers, 4 Whot 20 wildcards, 4 Wahala Power cards: Mirror, Chaos Swap, Time Freeze, Target Lock; scaled to 1, 2, or 3 decks based on 2–12 player count).
  - Class Ability Engine (Joker, Wall, Striker, Mastermind Moderate-tier abilities; +10% XP class commitment bonus).
  - Dynamic Rule Engine (Cap of 2 active rules FIFO, round tier gating R1-2 Light, R3-4 Moderate, R5+ Chaotic, 2-round Chaotic cooldown, conflict checking).
  - Tender & Game Mode Engine (Classic elimination vs Progression cumulative score, Check-Up 0-card victory, Full Chaos tender inversion).
  - Shop & XP Service (Draw Peek, Shield Token, Combo Boost, round XP/coins distribution).
  - Server-Side Timers (20s turn timers, 5s penalty reaction window timers, 60s host disconnect grace period).
  - Socket Handlers & State Sanitization (`sanitizeGameStateForUser` prevents leaking private player hand cards over WebSockets).
  - Development Logging Infrastructure (`requestLogger.ts`, formatted error logging in `globalErrorHandler`, socket connection/disconnection logs via `pino-pretty`).
  - Test Suite: 22 Vitest unit tests passing cleanly; 0 TypeScript compilation errors (`tsc --noEmit`).
- **Next Phase**: Backend Phase 5 (Production Deployment & Railway Postgres Connection Verification).
- **Explicitly Deferred (V2 Expansion - Do Not Build in V1)**:
  - Global Leaderboard endpoints (`/v1/leaderboard`).
  - Friends system & direct invitations (`/v1/friends`).
  - Achievements system & custom avatar upload endpoints.
  - Redis multi-instance horizontal scaling (`@socket.io/redis-adapter`).

---

## 4. Decisions Already Made (Locked Architectural Choices)

The following decisions were explicitly agreed upon and MUST NOT be re-litigated, refactored, or reversed:

1. **Server Single Source of Truth**: The client never calculates game outcomes, tender scores, XP, coins, or valid plays. The server validates every action, updates state, and broadcasts results.
2. **In-Memory Game State + DB Persistence**: Active gameplay lives in memory via `src/game/state/gameState.ts` for real-time speed. Database writes occur strictly at round end and game end via `src/services/roundService.ts`.
3. **Event Bus Decoupling**: The game engine emits events through `src/services/eventBus.ts`. The engine NEVER imports Socket.io directly.
4. **WebSocket State Privacy**: Real-time game state snapshots sent over WebSockets MUST be sanitized per-user via `sanitizeGameStateForUser(state, userId)`. Opponent card hands must remain hidden unless the `exposed_hand` active rule is present.
5. **5-Second Reaction Window**: When a penalty card targets a player with active Mirror Play or a Shield Token, a 5-second server timer is started. If no response is received, the penalty is auto-absorbed.
6. **Safe UUID Fallback for User Queries**: `src/services/profileService.ts` checks string format before executing PostgreSQL queries. If a non-UUID handle (e.g. `"preview-user"`) is passed to `/v1/profile/:userId`, it falls back to querying `WHERE username = targetUserId`, preventing raw PostgreSQL `22P02` syntax exceptions.
7. **Test Environment Fallbacks**: `src/config/env.ts` provides fallback database URLs and secrets when `NODE_ENV === 'test'` so unit tests execute headlessly without requiring a live database.
8. **PostgreSQL SSL Connection Normalization**: `src/db/index.ts` automatically converts `sslmode=require` to `sslmode=verify-full` in PostgreSQL connection strings to eliminate driver security deprecation warnings.
9. **Socket Event Naming**: All WebSocket event names strictly follow the lowercase `noun:verb` convention (e.g., `game:card:play`, `round:class:select`, `game:stateSnapshot`).
10. **Structured Development Logging & Error Visibility**: Request logging (`src/middleware/requestLogger.ts`) logs method, URL, status code, and duration for all HTTP requests. Operational errors (400 Zod validation failures, 4xx AppErrors) and internal errors (500) log contextual metadata (method, URL, status code, error fields, stack trace) via `pino-pretty` in development mode. WebSocket connection/disconnection events log user ID, socket ID, and disconnect reasons.

---

## 5. Open Questions / Deferred Items

- **Database Migration Pipeline**: Production migrations are executed manually via `npx drizzle-kit migrate` prior to deployment. Automated startup migrations are explicitly forbidden in production.
- **Game History Detailed Querying**: `getGameHistory` in `profileService.ts` returns a paginated placeholder until persistent historical game summary records are fully populated.

---

## 6. What NOT to Redo

- **DO NOT** rewrite or refactor the core game engines (`cardEngine.ts`, `ruleEngine.ts`, `tenderEngine.ts`, `abilityEngine.ts`, `shopEngine.ts`, `timerEngine.ts`). They are fully implemented and verified against all game specifications.
- **DO NOT** alter the game constants (`REACTION_WINDOW_MS = 5000`, `MAX_ACTIVE_RULES = 2`, `CLASS_COMMITMENT_BONUS = 0.10`, `CHAOTIC_RULE_COOLDOWN_ROUNDS = 2`, XP thresholds) as these represent locked game design decisions.
- **DO NOT** change `WAHALA_BACKEND.md` or `WAHALA_AGENT_GUARDRAILS.md` unless explicitly requested by the user.

---

## 7. How to Ask for Help

If you encounter an ambiguity or requirement conflict, **DO NOT GUESS OR IMPROVISE SILENTLY**. Follow the **Escalation Protocol** in Section 4 of `WAHALA_AGENT_GUARDRAILS.md` and present options with trade-offs to the user before proceeding.
