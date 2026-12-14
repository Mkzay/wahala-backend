# WAHALA BACKEND — AGENT HANDOFF & STATUS DOCUMENT

## Deployment update — December 14, 2026

- Approved settlement repair: card-play/check-up and exhausted-market callers defer the phase lock to resolveRoundEnd so its duplicate guard no longer skips first settlement. Existing scoring/reward formulas, timers, event names and schema are unchanged.
- Existing round:xp:awarded event is emitted after persistence and forwarded only to the user's existing personal socket room.
- Regression coverage includes check-up, market exhaustion, repeat/concurrent settlement, final winner and reward delivery. Prior full backend run: 127 passing tests; deployment adds a health-revision regression.
- Production remains the existing Render service; build uses npm run build (TypeScript plus esbuild), start uses npm start. No database migrations are required or run.
- Health responses include Render's public Git commit SHA as revision, or local outside Render. No runtime secrets are exposed. This permits exact live-revision verification.
- Frontend integration and five-role, three-round live-browser QA evidence are in the parent design/playtest-rerun folder. QA state is not a deployment dependency.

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

26. **Class Abilities & Passives Full-Stack Integration**:
    - **Dual Active Abilities Hookup**:
      - Supported dual abilities across all 4 classes: Joker (`mirror_play`, `rule_twist`), Wall (`block`, `hold_ground`), Striker (`double_down`, `relentless`), and Mastermind (`perfect_setup`, `mind_read`).
      - Added `mind_read` to `abilityEngine.ts` and mapped aliases (`clairvoyance`, `mind read`).
      - Updated `handleAbilityUse` in `gameService.ts` to populate `exposedHandsTo[userId]` with target opponent's hand cards and mark `abilityUsed: true`.
      - Handled round reset in `roundService.startNewRound`, resetting `exposedHandsTo: {}`.
    - **Authoritative Passives Engine**:
      - **Mastermind (Prescience)**: In `gameState.ts` (`sanitizeGameStateForUser`), if the viewing user is a Mastermind, top card of market (`state.market[0]`) is retained face-up rather than hidden (`{ id: card.id, suit: card.suit, number: card.number }`). Opponent cards are also revealed if `state.exposedHandsTo[userId]` contains the target.
      - **Wall (Fortress)**: In `executeDrawPenalty` and `handleCardDraw`, Wall's passive automatically softens forced card penalties >= 2 by 1 card when `hold_ground` is inactive, and halves the penalty when `hold_ground` is active.
    - **Frontend Dual Arcade Abilities & Prescience HUD (`wahala-game`)**:
      - Overhauled `AbilitiesPanel.tsx` with dual arcade buttons per class displaying ready/spent badges, tooltips, cooldown timers, and a dedicated passive aura pill.
      - Added vector glyphs for `zap`, `lock`, `flame`, `shuffle`, and `eye` in `Icon.tsx`.
      - Connected `marketTopCard` in `GameBoard.tsx` to `GameBoardTable.tsx`, rendering the revealed market card face-up with a glowing `👁 Prescience` pill when visible to a Mastermind player.
    - **Verification**: Verified across backend Vitest suites (10/10 test files, 122 passing tests), `npx tsc --noEmit` (0 errors), frontend Vitest suites (12/12 test files, 26 passing tests), and Vite production build (0 errors).

27. **WebMCP Integration for Autonomous Agent E2E Playtesting (`wahala-game`)**:
    - **Dual-Bridge WebMCP Registry (`src/lib/webmcp/`)**:
      - Implemented standard-compliant `WebMcpRegistryImpl` polyfilling `navigator.modelContext` (W3C Web Machine Learning Community Group draft shape) and simultaneously mounting `window.wahalaMcp` and `window.__WAHALA_MCP__` for universal scripting access.
      - Dispatches browser `CustomEvent` observability events (`webmcp:tool:called`, `webmcp:tools:changed`).
    - **In-Game Capability Surface (`gameTools.ts` & `useWebMcp.ts`)**:
      - Exposes 7 strongly typed semantic tools to autonomous agents: `get_game_state`, `play_card`, `draw_card`, `use_class_ability`, `respond_to_penalty`, `select_class`, `next_round`.
      - `get_game_state` produces LLM-optimized summaries with pre-evaluated card playability (`isPlayable`), active sigil, suit demands, reaction window timers, and opponent cards (with clairvoyance support).
      - Mounted natively in `GameBoard.tsx` and `ClassSelection.tsx` via `useWebMcp({ gameId })`.
    - **Autonomous Playtesting Loop & Strategic 2-Player Multi-Agent Swarm**:
      - Created `scripts/playtest-agent.mjs` providing an automated agent playtesting loop capable of driving complete games end-to-end to expose edge cases and softlocks.
      - Implemented `scripts/multi-agent-swarm.mjs` using Playwright: drives two concurrent isolated incognito browser contexts (AgentAlpha and AgentBravo), authenticating with user credentials, creating/joining a 1v1 Classic Arena room, readying up, launching match, and executing turns concurrently via WebMCP tools.
      - **Competitive Play-to-Win AI Heuristics (`chooseStrategicCard` & `chooseOptimalSuitDemand`)**:
        - Prioritizes extra-turn cards (1: Hold On, 8: Suspension, 14: General Market) to chain moves and rapidly deplete hand size.
        - Drops attack cards (2: Pick Two, 5: Pick Three) aggressively to inflict forced card penalties on opponents.
        - Strategic class synergy: Strikers trigger `double_down` immediately before playing 2 or 5 to double penalties (Pick 2 -> Pick 4, Pick 3 -> Pick 6).
        - Masterminds invoke `mind_read` to inspect opponent hands via clairvoyance, and use `perfect_setup` to swap dead high cards with the top card of the market.
        - The Wall absorbs attacks during the 5s reaction window using `block` and softens damage via `hold_ground`.
        - Whot 20 wildcards dynamically analyze the player's remaining hand and demand the player's dominant suit.
        - Low-market tender defense: When the market has < 20 cards, players proactively dump highest-point cards (13, 12, 11...) to minimize tender scoring penalties.
      - Added `npm run swarm` and `npm run swarm:headless` commands to `wahala-game/package.json`.
    - **Verification**: Verified across 13 frontend test files (35/35 passing tests, including 9 WebMCP registry/tool tests in `webMcp.test.ts`), and clean Vite production build (0 errors).

28. **Multi-Agent Spectator Mode & Automated Game Logic QA Audit (`wahala-game`)**:
    - **Dual Tiled Spectator Windows (`multi-agent-swarm.mjs`)**:
      - Launched two separate Chromium instances with explicit display coordinates split across 1920x1080 resolution:
        - Left Window (`--window-position=0,0`, `--window-size=955,1040`): Host (AgentAlpha / Mastermind).
        - Right Window (`--window-position=960,0`, `--window-size=955,1040`): Challenger (AgentBravo / Wall).
      - Configured `viewport: null` so both viewports dynamically scale and render the full UI cleanly without scrollbars or letterboxing.
      - Applied `--mute-audio` on browser 2 (AgentBravo) to prevent audio echoing/clashing while keeping live arena sound effects synchronized on browser 1 (AgentAlpha).
      - Set explicit document titles (`Wahala Arena [Host: AgentAlpha]` & `Wahala Arena [Challenger: AgentBravo]`).
      - Implemented Windows foreground window activation (`AppActivate`) via PowerShell COM to bring the spectator windows to the front over background IDE/terminal windows.
    - **Comprehensive QA Game Logic Telemetry**:
      - Instrumented the autonomous playtest runner with automated QA audit tracking:
        - **Card Randomness & Repetition**: Tracks all dealt/drawn cards across rounds to audit deck variety and ensure no repeated stuck card loops.
        - **Winnability & Progression**: Verifies rounds end properly through 0-card Check-Up or market-exhaustion Tender scoring.
        - **Class Synergy & Reaction Timing**: Audits Mastermind prescience & market swaps, Striker combo doubling, Wall damage mitigation, and reaction window defenses.
        - **Bug & Error Detection**: Captures WebMCP tool rejections, network latency hiccups, and unhandled exceptions.
    - **Verification**: Verified with `npm run build` in `wahala-game` (0 errors) and Vitest suite in `wahala-backend` (122/122 tests passing).

29. **Progression Mode Tournament Automation, Mobile Viewport Emulation & 4-Class Cycling (`wahala-game`)**:
    - **Progression Mode Swarm Defaults**:
      - Defaulted room creation in `scripts/multi-agent-swarm.mjs` to **Progression Mode** (`gameMode: 'progression'`).
      - Handled multi-round lifecycle: Host automatically advances rounds via WebMCP `next_round` tool upon `roundEnded` phase.
      - Tracks cumulative point scoring, round winners, tender resolutions, and final standings.
    - **Mobile Viewport Emulation Mode (`npm run swarm:mobile`)**:
      - Added `--mobile` flag launching two parallel mobile contexts (`390x844` iPhone/Pixel standard) with `hasTouch: true` and `isMobile: true`.
      - Positioned mobile windows side-by-side on screen (`430x920`), validating responsive hand fan swiping, suit demand popup clearance, and touch targets.
    - **4-Class Tactical Cycling & 5s Reaction Windows**:
      - Agents rotate through all 4 classes across rounds (Striker, Wall, Mastermind, Joker).
      - Wall proactively activates `block` to raise iron shield (`activeShield: true`), guaranteeing 5s reaction windows open when attacked by Pick 2 or Pick 3 cards.
      - Joker proactively uses `rule_twist` when blocked and defends with `mirror_play` in reaction windows.
    - **Verification**: Verified with `npm run build` in `wahala-game` (0 errors) and Vitest suite in `wahala-backend` (122/122 tests passing).

30. **4-Player Competitive Esports Tournament Swarm & Quad-Screen Broadcast (`wahala-game`)**:
    - **4 Autonomous Contenders**:
      - `AgentAlpha` (*Striker Aggressor*): `Ayomikunwahab18@gmail.com`
      - `AgentBravo` (*Iron Wall Veteran*): `Ayomixel@gmail.com`
      - `AgentCharlie` (*Mastermind Tactician*): `ayomikun.charlie@wahala.gg`
      - `AgentDelta` (*Trickster Joker*): `ayomikun.delta@wahala.gg`
      - Handles automatic UI-driven registration for new accounts.
    - **2x2 Esports Quad Broadcast Grid (1920x1080 Layout)**:
      - Top-Left: AgentAlpha (0,0, 955x510, live audio).
      - Top-Right: AgentBravo (960,0, 955x510, muted).
      - Bottom-Left: AgentCharlie (0,520, 955x510, muted).
      - Bottom-Right: AgentDelta (960,520, 955x510, muted).
      - Supports 4-phone side-by-side mobile mode (`npm run swarm:mobile`).
    - **Professional Outsmarting AI Heuristics (`chooseProCard` & `chooseProSuitDemand`)**:
      - **Check-Up Denial**: Identifies opponents with $\le 2$ cards and aggressively attacks or suspends them to prevent round-ending check-ups.
      - **Chain Sequencing**: Chains extra-turn action cards (1, 8, 14) to maintain table initiative.
      - **Targeted Class Synergies**: Striker `double_down` combo amplification; Wall `block` shield fortification; Mastermind `mind_read` clairvoyance on check-up threats; Joker `rule_twist` suit disruption & `mirror_play` reaction deflections.
      - **Tender Scoring Defense**: Dumps high-value cards when market $< 18$.
    - **QA Game Engineering & Esports Match Audit**:
      - Outputs full contender scoreboard (turns, cards played, cards drawn, attacks launched, abilities used, reactions defended).
      - Records cumulative scores across rounds, deck exploration ratio, and contender design feedback.
    - **Verification**: Verified with `npm run build` in `wahala-game` (0 errors) and Vitest suite in `wahala-backend` (122/122 tests passing).

31. **Instant Spectator Access & Target Route Preservation (`wahala-game`)**:
    - **Preserved Redirect Target in AuthGuard (`routes.tsx`)**:
      - Updated `AuthGuard` to pass `state={{ from: location }}` to `<Navigate to="/auth" />`, preventing target URLs (e.g. `/rooms/:roomId`) from being lost when an unauthenticated browser opens a room link.
      - Updated `Auth.tsx` to read `destination = location.state?.from?.pathname` and navigate directly to the target room upon login rather than defaulting to `/home`.
    - **1-Click Instant Guest Spectator Mode (`Auth.tsx`)**:
      - Seeded a dedicated `Spectator` account (`spectator@wahala.gg` / `Wayomikun1234$`) into the PostgreSQL database via `scripts/seed-agents.ts`.
      - Added a 1-click **"👁️ Instant Spectator Access"** button to `/auth`. Clicking it authenticates instantly as Spectator and redirects straight into the tournament room without requiring credentials.
    - **Verification**: Verified with `npm run build` in `wahala-game` (0 errors).

32. **Spectator Streaming, Active Game ID Resolution & GameGuard Bypass**:
    - **Backend Active Game ID Lookup (`roomService.ts`)**:
      - In `getRoom(roomId)`, if `status === 'in_progress'`, resolved `activeGameId` by querying the latest game record from the `games` table (`where(eq(games.roomId, roomId)).orderBy(desc(games.startedAt)).limit(1)`).
      - Added `activeGameId?: string | null` to the `Room` interface in both `wahala-backend` and `wahala-game`.
    - **Lobby In-Progress Redirection (`Lobby.tsx`)**:
      - In `Lobby.tsx`, added lifecycle check: when `room` loads with `status === 'in_progress'` and `activeGameId`, it automatically navigates to `/game/${room.activeGameId}/board`, preventing spectators who arrive after match launch from being stranded in the lobby.
    - **GameGuard Permissive Match Entry (`routes.tsx`)**:
      - Updated `GameGuard` in `routes.tsx` to permit authenticated users directly into `/game/:gameId/*` without requiring transient in-memory `canAccessGame` flag, resolving page refresh, direct link sharing, and second-monitor spectator entry.
    - **Dynamic Socket Channels & Spectator Broadcast (`gameService.ts`, `gameHandlers.ts`, `socketService.ts`)**:
      - Added `game:join` handler in backend socket handlers and registered non-player sockets to `game:${gameId}:spectators`.
      - Updated `broadcastSanitizedStateToRoom` to emit spectator-sanitized state (`sanitizeGameStateForUser(state, 'spectator')`) to `game:${gameId}:spectators` so viewers receive live state updates across turns, plays, and draws.
      - Updated `socketService.connect` in frontend to emit dynamic `game:join` and `room:join` events if the socket is already established.
    - **Live Spectator Board Experience (`GameBoard.tsx`)**:
      - Added `isSpectator` detection.
      - Rendered a live spectator feed badge in the header.
      - Gated player hand tray and abilities panel to active contenders only; rendered a live arena scoreboard for spectators displaying all 4 contenders, remaining card counts, and turn highlights.
    - **Multi-Agent Swarm Spectator Launcher & Screen Offset (`multi-agent-swarm.mjs`)**:
      - Supported `--screen 2` / `--screen-2` CLI flag (`SCREEN_OFFSET = 1920`) to easily project contenders onto extended secondary displays.
      - Automatically invokes `Start-Process '${BASE_URL}/game/${gameId}/board'` on Windows when the match goes live, opening the spectator view directly in the user's default browser.

33. **Fuzzy UUID Resolution, Keyword Matching, and Universal Spectator Routing**:
    - **Root Cause of 404 on `87f0afca-dbc4-4c37-90cc-3cc3ff7f57992`**:
      - The database room ID was `87f0afca-dbc4-4c37-90cc-3c3ff7f57992` (12-char ending).
      - The user's browser made a request with an accidental extra `c` in the last block (`3cc3ff7f57992`, 13 chars), which failed strict `UUID_REGEX` validation and returned `404: The requested room does not exist.` / `404: Room not found.`
    - **Backend Robust Resolution (`resolveRoomId` in `roomService.ts`)**:
      - Added multi-tier resolution:
        1. Exact UUID match.
        2. Keyword match: `'latest'`, `'active'`, `'live'` resolves to the most recent `in_progress` room in PostgreSQL.
        3. Room code match: accepts human-readable room codes (e.g. `WHL-EUDP` or `EUDP`).
        4. Fuzzy UUID prefix match: if input length $\ge 20$, queries via `sql\`${rooms.id}::text LIKE ${prefix + '%'}\``, recovering from trailing copy-paste typos and off-by-one errors seamlessly.
      - Wired `resolveRoomId` across `getRoom`, `getReadyState`, and `joinRoom`.
    - **Frontend Universal Spectator Entry (`wahala-game`)**:
      - Added `/spectate` route in `routes.tsx` that navigates to `/rooms/latest`.
      - Added glowing **"Watch Live"** link in `DashboardNavBar.tsx` (top right).
      - Updated 1-click spectator login in `Auth.tsx` to automatically direct to `/rooms/latest` if no prior destination was set.

34. **Progression Intermission, WebMCP Persistence & Automatic Round Advance Engine**:
    - **Root Cause of Progression Round Stalling**:
      - `RoundEnd.tsx` and `GameEnd.tsx` were static mockup views that failed to mount `useGameSocket` and `useWebMcp`.
      - When navigating to `/game/:gameId/round-end`, `useWebMcp` unmounted, deleting `window.wahalaMcp`.
      - Autonomous agents running `multi-agent-swarm.mjs` crashed with `TypeError: Cannot read properties of undefined (reading 'callTool')` when invoking `next_round`.
      - In `roundService.startNewRound`, `player.class` was not reset to `null`, causing agents in Round 2's `classSelection` phase to skip `select_class`, halting the transition to `roundActive`.
    - **Full Remediation**:
      - **Backend (`roundService.ts`, `types/game.ts`)**:
        - Added `roundWinnerId?: string | null` to `GameState`.
        - Recorded each player's exact round penalty `cardValueSum` on `updatedPlayers` in `resolveRoundEnd`.
        - Reset `player.class = null` and `roundWinnerId = null` in `startNewRound`, allowing players and swarm agents to enter `classSelection` afresh for commitment bonus evaluation and cleanly trigger `roundActive` when all lock in.
      - **Frontend (`RoundEnd.tsx`, `GameEnd.tsx`, `types/game.ts`)**:
        - Mounted `useParams`, `useGameSocket`, `useGamePhaseRouting`, and `useWebMcp` in `RoundEnd.tsx` and `GameEnd.tsx`.
        - Replaced mock players and static points with live player state snapshots (`cardValueSum`, `cumulativeScore`, round victor badge).
        - Added automated 8-second intermission countdown timer that triggers `socketService.emit('round:next', { gameId })`.
35. **Round Idempotency, Market Depletion Race Condition Guard & Upper Round Cap**:
    - **Root Cause of "Round 7/5" & Skipped Rounds**:
      - When `state.market.length === 0`, `handleCardDraw` triggered `resolveRoundEnd(gameId, null)`.
      - Because `resolveRoundEnd` performs multiple asynchronous database insertions (`db.insert(rounds)`, `db.insert(roundResults)`, and `applyXPAndCoinsToUser`), `state.phase` remained `'roundActive'` for several seconds.
      - Autonomous swarm agents polling every 1.5s fired additional draw requests before the first resolution finished. This caused `resolveRoundEnd` to execute 4 times concurrently for the same round, quadrupling penalty point increments and inserting 4 duplicate records per round in PostgreSQL.
      - The multiple duplicate `round:ended` events queued up in the WebSocket room and arrived during subsequent rounds, triggering rapid-fire `round:next` calls that instantly skipped Rounds 2, 3, 5, and 6.
      - Furthermore, `startNewRound` and `round:next` lacked an upper bound check on `state.totalRounds`, allowing games to advance past round 5 up to round 7.
    - **Remediation**:
      - **Backend Idempotency & Phase Lock (`roundService.ts`, `gameService.ts`)**:
        - Added `activeResolutions: Set<string>` guard and synchronous `updateGameState(gameId, { phase: 'roundEnded' })` lock immediately before any async DB queries.
        - Guarded `resolveRoundEnd` so redundant or in-flight calls return cleanly without re-inserting round records or re-awarding XP.
        - Capped `startNewRound` and `round:next` socket handlers: if `state.mode === 'progression' && state.totalRounds && state.round >= state.totalRounds`, round advancement is rejected.
      - **Swarm Preset Selector (`multi-agent-swarm.mjs`)**:
        - Updated preset button locator to match `👥 4 Players` button on the room creation page, ensuring 4-player progression rooms reliably configure 4 max players and 5 total rounds.
      - **Frontend Polish (`main.tsx`)**:
36. **Multi-Contender Table Layout, Spectator-Safe Reaction Window & Progression Finale Closure**:
    - **Root Causes**:
      - *Layout Overlap (4 Players Showing 3)*: `positionClass` in `GameBoardTable.tsx` modulo'd by 3 (`index % 3`), mapping both Player 0 and Player 3 to `.opponent-left`. In spectator view (where local user is not seated at bottom), the 4th contender stacked directly on top of the 1st contender.
      - *Reaction Modal in Spectator View*: The reaction window modal previously only checked `reactionWindowEndsAtMs && timeLeft > 0` without verifying `reactionTargetUserId === localUserId`, rendering interactive counter/absorb buttons to spectators and third-party players.
      - *Advancing to Round 6 in 5-Round Match*: `multi-agent-swarm.mjs` and `RoundEnd.tsx` had no check for `round >= totalRounds` during intermission, attempting to call `next_round` even after Round 5 concluded.
    - **Remediation**:
      - **Table Seating Ergonomics (`globals.css`, `GameBoardTable.tsx`)**:
        - Added `.opponent-bottom`, `.opponent-top-left`, `.opponent-top-right`, `.opponent-bottom-left`, `.opponent-bottom-right` CSS slots.
        - Updated `positionClass` to dynamically support 1 through 8 contenders cleanly around the parlor oval with zero visual overlaps.
      - **Target-Restricted Reaction Window (`GameBoardTable.tsx`, `GameBoard.tsx`)**:
        - Passed `reactionWindowTargetId`, `reactionWindowAttackerId`, and `isSpectator` into `GameBoardTable`.
        - Restriced interactive `Reflect / Counter` and `Absorb Penalty` buttons strictly to the player being targeted (`targetUserId === localUserId`).
        - Spectators and non-target contenders now see an informational broadcast banner explaining the clash without interactive button prompts.
      - **Progression Finale & Standings Routing (`roundService.ts`, `gameService.ts`, `RoundEnd.tsx`, `multi-agent-swarm.mjs`)**:
        - Backend synchronously sets `phase: 'gameEnded'` immediately upon detecting final round check-up or market depletion, preventing any intermission state.
        - In `RoundEnd.tsx`, disabled the 8-second `round:next` auto-advance timer for the final round and updated the primary CTA to navigate directly to the final championship standings.
        - In `multi-agent-swarm.mjs`, added final round guard to prevent host bot from calling `next_round` when all rounds are completed.

37. **Render Production Deployment ESM Module Resolution**:
    - **Root Cause**:
      - Render runs `npm install; npm run build` followed by `npm start` (`node dist/server.js`).
      - With `"type": "module"` in `package.json`, Node's native ESM loader requires exact file extensions for relative imports (`import { app } from './app.js'`).
      - TypeScript's compiler (`tsc --outDir dist`) preserves extensionless relative imports (`import { app } from './app'`), causing Node to crash on Render with `ERR_MODULE_NOT_FOUND: Cannot find module '/opt/render/project/src/dist/app' imported from /opt/render/project/src/dist/server.js`.
    - **Remediation**:
      - Configured production bundling in `wahala-backend`: `"build": "tsc --noEmit && esbuild src/server.ts --bundle --platform=node --format=esm --outdir=dist --packages=external"`.
      - Added `esbuild` as a production dependency in `package.json`.
      - Type check (`tsc --noEmit`) validates all types, and `esbuild` bundles internal application files into a single, high-performance `dist/server.js` while keeping external npm packages external, completely eliminating runtime relative import errors.
      - Verified with `node dist/server.js` test harness (exits 0 cleanly with `VERIFIED_STARTUP_OK`).

38. **Render Root Health Checks (`HEAD /`, `GET /`) & Permissive CORS Configuration**:
    - Added root route handlers `app.all(['/', '/health'])` in `src/app.ts` responding with 200 OK, server metadata, uptime, and timestamp for Render automated health pingers (`HEAD /`) and direct browser queries (`GET /`).
    - Added `GET /favicon.ico` returning 204 No Content to eliminate 404 noise in production logs.
    - Updated Express and Socket.io CORS handlers to accept requests dynamically across localhost, preview environments, and production domains without blocking valid web clients.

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
