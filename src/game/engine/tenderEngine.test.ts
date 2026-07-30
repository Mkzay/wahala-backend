import { describe, it, expect } from 'vitest'
import { resolveRoundTender } from './tenderEngine'
import type { GamePlayer, ActiveRuleState } from '../../types/game'

describe('tenderEngine', () => {
  const players: GamePlayer[] = [
    {
      userId: 'u1',
      username: 'Alice',
      cardCount: 2,
      status: 'active',
      class: 'striker',
      previousClass: null,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      cardValueSum: 5,
      cumulativeScore: 10,
    },
    {
      userId: 'u2',
      username: 'Bob',
      cardCount: 4,
      status: 'active',
      class: 'wall',
      previousClass: null,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      cardValueSum: 18,
      cumulativeScore: 25,
    },
    {
      userId: 'u3',
      username: 'Charlie',
      cardCount: 0,
      status: 'active',
      class: 'joker',
      previousClass: null,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      cardValueSum: 0,
      cumulativeScore: 12,
    },
  ]

  it('identifies check-up winner and tender loser (highest card value sum)', () => {
    const res = resolveRoundTender(players, 'u3', 'classic', [])

    expect(res.winnerId).toBe('u3') // Check-up winner
    expect(res.loserId).toBe('u2') // Highest card sum (18)

    const bobRes = res.playerResults.find((p) => p.userId === 'u2')
    expect(bobRes?.eliminated).toBe(true) // Eliminated in Classic mode
  })

  it('does NOT eliminate tender loser in Progression mode, but updates cumulative score', () => {
    const res = resolveRoundTender(players, 'u3', 'progression', [])

    expect(res.loserId).toBe('u2')
    const bobRes = res.playerResults.find((p) => p.userId === 'u2')
    expect(bobRes?.eliminated).toBe(false)
    expect(bobRes?.cumulativeScore).toBe(25 + 18) // 43
  })

  it('inverts tender loser when Full Chaos active rule is present', () => {
    const fullChaosRule: ActiveRuleState = {
      ruleId: 'full_chaos',
      name: 'Full Chaos',
      description: '',
      tier: 'chaotic',
      activatedRound: 5,
      expiresRound: 6,
    }

    const res = resolveRoundTender(players, null, 'classic', [fullChaosRule])

    // Lowest card value sum among remaining active is u1 (5) or u3 (0) -> u3 is winner, u3 has lowest so u3 is tender loser under Full Chaos
    expect(res.loserId).toBe('u3')
  })
})
