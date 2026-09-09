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
  - Real-time Lobby & Game Start WebSocket Synchronization (`game:started` event emitted on `eventBus`, broadcasting `lobby:gameStarting` and sanitized state snapshots to all room sockets).
  - Dynamic Class Skill Binding & Ability Normalization (`GameBoard.tsx` binds player's actual chosen class, `abilityEngine.ts` resolves display/class aliases, `gameService.ts` applies class shields/boosts and broadcasts updated state over WebSockets).
  - Safe State Snapshot Payload Handling & Lobby Host Sorting (`gameStore.ts` unwraps game snapshot payload gracefully; `Lobby.tsx` pins Host at index 0 of lobby list).
  - Class Selection Socket Synchronization & Route Guard Stability (`ClassSelection.tsx` uses `useParams()`, mounts `useGameSocket`, maps display titles to normalized class IDs, and emits `round:class:select` over WebSockets).
  - Synchronous Real-Time Game Access Permission (`setCanAccessGame(true)` invoked synchronously inside `handleGameStarting` in `Lobby.tsx` so non-host players pass React Router's `<GameGuard />`).
  - Automatic Real-Time State Snapshot Broadcasting On Action & Turn Change (`gameHandlers.ts` and `socketManager.ts` automatically invoke `broadcastSanitizedStateToRoom(io, gameId)` after card plays, draws, turn changes, ability uses, and shop purchases).
  - Robust Client-Side Card Play Validation & Suit Normalization (`cardMapper.ts` handles case-insensitive suit mapping; `GameBoard.tsx` validates `declaredSuit`, wildcards, and number matching before emitting `game:card:play`).
  - Direct Route Navigation to Class Selection On Start (`Lobby.tsx` explicitly navigates Host and non-host players directly to `/game/${gameId}/class-selection`).
  - Phase Transition Alignment & Real-Time Error Feedback (`handleClassSelection` transitions phase to `'roundActive'` upon class lock-in; `handleCardPlay` permits plays during `'roundActive'` or `'shop'`; `useGameSocket.ts` surfaces toast error messages on WebSocket error events).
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
11. **Real-Time Room WebSocket Sync**: When `initializeGame` completes, `gameService.ts` fires `eventBus.emit('game:started', { gameId, roomId })`. `socketManager.ts` listens for `game:started` and broadcasts `lobby:gameStarting` and `game:stateSnapshot` to all sockets joined to `room:${roomId}`. Sockets connect using `query: { roomId }`, and frontend `Lobby.tsx` listens for `lobby:gameStarting` / `game:stateSnapshot` so all players in the lobby automatically navigate to `/game/${gameId}` simultaneously when the host starts the match.
12. **Dynamic Class Skill Binding & Ability Normalization**: `GameBoard.tsx` dynamically passes the player's actual chosen class (`myPlayer.class`: `joker`, `wall`, `striker`, `mastermind`) to `AbilitiesPanel` instead of hardcoding `mastermind`. Backend `abilityEngine.ts` normalized ability alias lookups (`getAbility`), and `handleAbilityUse` applies class shield/boost mutations and broadcasts updated state snapshots over WebSockets.
13. **Safe State Snapshot Payload Handling & Lobby Host Sorting**: `gameStore.ts` safely unwraps game state snapshot payloads (`const game = payload?.game ?? payload`), preventing runtime `TypeError: Cannot read properties of undefined (reading 'phase')` when state snapshots arrive. `Lobby.tsx` sorts `playerRows` so the Host is always pinned at index 0 of the member list.
14. **Class Selection Socket Synchronization & Route Guard Stability**: `ClassSelection.tsx` uses `useParams()`, mounts `useGameSocket({ gameId, enabled: true })`, maps display titles to normalized class IDs, and emits `round:class:select` over WebSockets.
15. **Synchronous Real-Time Game Access Permission**: When `lobby:gameStarting` arrives over WebSockets in `Lobby.tsx`, `setCanAccessGame(true)` is invoked immediately before navigating to `/game/${gameId}`. This ensures non-host players pass React Router's `<GameGuard />` without being redirected to `/rooms`.
16. **Automatic Real-Time State Snapshot Broadcasting On Action & Turn Change**: `gameHandlers.ts` and `socketManager.ts` automatically invoke `broadcastSanitizedStateToRoom(io, gameId)` whenever `game:card:play`, `game:card:draw`, `game:turn:changed`, `game:reaction:window:opened`, or `game:ability:use` occurs. This guarantees all players in the room immediately receive updated state snapshots with the new `currentTurnPlayerId`, active card, and hand state on every single move.
17. **Robust Client-Side Card Play Validation & Suit Normalization**: `GameBoard.tsx` and `cardMapper.ts` normalized suit mapping (`Circle`, `Cross`, `Triangle`, `Square`, `Star`, `Wild` / `whot`) and updated `isPlayable` / `handlePlayCard` to check `declaredSuit`, wildcards (`whot`, `value >= 20`), and suit/value matching. Valid card plays are never blocked client-side.
18. **Direct Route Navigation to Class Selection On Start**: `Lobby.tsx` explicitly navigates both Host (via REST API response) and Non-Host players (via `lobby:gameStarting` WebSockets) directly to `/game/${gameId}/class-selection`. This avoids hitting `/game/${gameId}` intermediate redirects when `gamePhase` state store has not yet updated.
19. **Phase Transition Alignment & Real-Time Error Feedback**: `handleClassSelection` automatically transitions game state phase to `'roundActive'` and `turnPhase` to `'turnStart'` once all active players choose a class. `handleCardPlay` permits card plays during `'roundActive'` or `'shop'` phases. `useGameSocket.ts` captures `game:error` messages and presents clear toast notifications to the player if a server-side action fails.
20. **Afro-Arcade Neo-Tabletop Creative & Craft Overhaul**: Complete UI/UX, motion, and tactile game feel transformation across `wahala-game` under the Afro-Arcade Neo-Tabletop creative direction. Added rich malachite velvet felt table spotlighting (`#064e43`), warm brushed brass insets (`#e8ab32`), physical ivory cardstock with embossed inner borders, Emil Kowalski curved card fanning with responsive parabolic angles, dynamic Whot wildcard suit declaration modal, live demanded suit badge on table, dynamic opponent seating, and multi-channel procedural Web Audio soundscapes (`sound.ts`: tap, thud, slam, tick, riffle, fanfare, power). Verified across all 12 frontend test suites and production Vite build with 0 errors.
21. **Error Notification Architecture Redesign & Complete Multi-Page Rollout**:
    - Eliminated dual-toast collision bug: Added automatic message deduplication in `toastStore.ts` and removed redundant generic `toast.error` call in `api.ts` (delegating user-facing error copy to caller mutations).
    - Redesigned `ToastContainer.tsx` using Emil Kowalski Sonner craft: replaced muddy dark maroon gradients with solid dark velvet obsidian cards (`#0f1917`), crisp vector SVGs (replacing standard OS emojis), high-contrast legible typography (`#fffdf8`), and smooth pop-in animations.
    - Extended Afro-Arcade Neo-Tabletop styling across all auxiliary pages: `CreateRoom.tsx`, `RoomBrowser.tsx`, `RoundEnd.tsx`, `Profile.tsx`, `Leaderboard.tsx`, `History.tsx`, `Rulebook.tsx`, `Settings.tsx`, and `Spectator.tsx`. Verified across all 24 frontend tests and Vite production build with 0 errors.
22. **Full Home Page & Global Theme Alignment to Afro-Arcade Neo-Tabletop**:
    - Replaced the pale beige background tokens (`#fff7e8`) with deep obsidian malachite velvet atmosphere (`#051814` / `#09231d` / `#0e3028`), brushed brass borders (`#e8ab32`), and ivory parchment text (`#fffdf8` / `#ebd9b7`).
    - Transformed `DashboardNavBar.tsx` into dark velvet glass with gold insets, high-contrast links, and vibrant active pills.
    - Completely overhauled `Home.tsx` hero banner into a rich parlor stage with double brushed brass borders, physical card art, chunky 3D arcade "Quick Match" button, and velvet parlor room cards.
23. **Backend Core Engine, Abilities, Progression & Socket Real-Time Hardening**:
    - **Tender Scoring Normalization & Power Cards**: Capped card tender value sum at 20 (`card.number >= 20 ? 20 : card.number`) across `cardEngine.ts`, `gameState.ts`, and `roundService.ts`, preventing uncalibrated 50–53 pt blowouts. Implemented power card execution in `handleCardPlay` (`power_time_freeze`, `power_chaos_swap`, `power_mirror`, `power_target_lock`).
    - **Ability Engine & Reaction Window Protection**: Refactored `handleAbilityUse` to resolve abilities dynamically via `getAbility(abilityId)` and cleanly branch on `ability.id` (`block`, `hold_ground`, `double_down`, `relentless`, `perfect_setup`, `combo_boost`, `mirror_play`, `rule_twist`). Separated `strikerDoubleDown` from `mastermindComboBoost` to eliminate shared flag collisions. Enforced that only Jokers can reflect penalties in `handleReactionResponse`, while Wall shields absorb and consume `activeShield`. Hardened `userId === window.targetUserId` check to prevent non-targeted players from responding.
    - **Market Depletion & Full Chaos Winner Resolution**: In `handleCardDraw`, market exhaustion cleanly triggers `resolveRoundEnd` instead of throwing a 422 `AppError`. In `tenderEngine.ts`, guaranteed `winnerId` and `loserId` are distinct players under Full Chaos inversion.
    - **Round Progression & State Machine Unlocking**: Removed premature `startNewRound` invocation from `handleRuleProposal`. In `roundService.startNewRound`, explicitly initialized `currentTurnPlayerId` and `turnOrder` strictly from non-eliminated active players. Added `round:next` socket listener in `gameHandlers.ts` to allow rooms to trigger round progression after round end.
    - **Real-Time Event Wiring**: Wired `round:ended` and `game:ended` event bus listeners in `socketManager.ts` with room state snapshot broadcasting. Verified across all 10 Vitest backend test suites (114 passing tests) and `npx tsc --noEmit` (0 errors).
24. **Action Card Mechanics, 2-Player Flow, Turn Timeout Auto-Draw & Vibrant Visual Redesign**:
    - **Naija Whot Action Card Mechanics & 2-Player Transitions**:
      - Card 1 (Hold On): Player plays again immediately (`nextPlayerId = userId`).
      - Card 2 (Pick Two): Next player draws 2 cards (or stacks); in a 2-player game, opponent draws 2 and turn loops back to current player.
      - Card 5 (Pick Three): Next player draws 3 cards (or stacks); in a 2-player game, opponent draws 3 and turn loops back to current player.
      - Card 8 (Suspension): Next player is skipped; in a 2-player game, suspending the opponent gives the turn immediately back to the player who played it (`nextPlayerId = getNextPlayerId(state, nextPlayerId)` evaluates to `userId`).
      - Card 14 (General Market): All other active players draw 1 card from market; player plays again (`nextPlayerId = userId`).
    - **20-Second Turn Timeout Auto-Draw**:
      - When the 20-second turn timer expires, `handleTurnTimeout` asynchronously executes `handleCardDraw(gameId, playerId)`, automatically drawing a card from the market for the player rather than simply skipping without a draw.
      - `handleCardDraw` emits `eventBus.emit('game:card:drawn', { gameId, userId, card })`.
      - `socketManager.ts` listens to `game:card:drawn`, notifies `user:${userId}` with `{ card }`, and broadcasts the updated sanitized state snapshot to all room sockets.
      - Frontend `GameBoardTable.tsx` renders a live 20s countdown badge, tension clock ticks when time is low (<= 5s), and auto-triggers card draw if the turn timer expires.
    - **Vibrant Card Color Retention & Visual Redesign (`wahala-game`)**:
      - Eliminated `filter: grayscale(.78) saturate(.42)` from unplayable cards and the active played card in `globals.css`. All cards retain 100% full vibrant suit colors and contrast.
      - Playable cards are distinguished through subtle resting elevation, warm brushed brass edge sheen, and hover lift, never by draining color from other cards.
      - Redesigned cards with authentic Nigerian Whot colors (Circle: emerald green `#059669`, Triangle: cobalt blue `#0284c7`, Cross: crimson `#e11d48`, Square: royal purple `#7c3aed`, Star: golden amber `#d97706`, Whot/Wild: Nigerian gold & fiery coral `#ea580c`) and dynamic action card banners (HOLD ON, PICK TWO, PICK THREE, SUSPENSION, GEN MARKET, WHOT · WILD).
      - Center active played card on the felt table rendered with full contrast and gold spotlight aura.
    - **Demand a Suit Modal & Hand Visibility**:
      - Elevated Grimoire hand tray to `z-50` and repositioned Demand Suit modal neatly above the hand tray so the player can clearly inspect all hand cards while demanding a suit.
      - Replaced text abbreviations ("Cir", "Tri", "Cro", "Squ", "Sta") with prominent vector geometric shape symbols in authentic suit colors.
    - **Procedural Afrobeat Lobby Music**:
      - Added procedural Web Audio synthesizer in `sound.ts` with warm pentatonic kalimba, sub bass, and acoustic shaker groove (`startLobbyMusic()`, `stopLobbyMusic()`, `toggleLobbyMusic()`).
      - Wired into `Lobby.tsx` with lifecycle management and interactive audio mute/unmute toggle in the lobby header.
25. **Remediation & Turn Timeout Auto-Draw Hardening**:
    - **Fatal Logger Runtime Fix**: Added missing `import { logger } from '../config/logger'` in `src/services/gameService.ts`. Previously, when any 20s turn timer expired, `handleTurnTimeout` attempted to invoke `logger.info` and threw a fatal `ReferenceError: logger is not defined`, crashing the auto-draw mechanism and failing `tsc --noEmit`.
    - **Exported & Verified `handleTurnTimeout`**: Exported `handleTurnTimeout(gameId, playerId)` from `gameService.ts` and added an explicit integration unit test in `tests/remediation-fixes.test.ts` verifying that turn timeout properly auto-draws a card from market for the timed-out player, decrements market, and passes turn to the next player.
    - **Vector Glyph Geometry & Test Fix (`GameCard.tsx`)**: Replaced DOM `<text>W</text>` in `WhotSuitGlyph` with an authentic geometric SVG vector path. This eliminated DOM text selector conflicts in React Testing Library (`screen.getAllByText('W')`), resolving the failing test in `GameCard.test.tsx` (now strictly matching the 2 corner values) while ensuring pixel-perfect rendering across operating systems without system font dependencies.
    - **Turn Timer Countdown Normalization (`GameBoardTable.tsx`)**: Refactored `setTurnSecondsLeft` interval in `GameBoardTable.tsx` to display the full countdown cleanly (including 1s down to 0s) rather than cutting off at 1s. Aligned client-side auto-draw fallback to 0s to eliminate premature draw race conditions against the authoritative backend timer and prevent spurious "Move Rejected" error toasts.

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
