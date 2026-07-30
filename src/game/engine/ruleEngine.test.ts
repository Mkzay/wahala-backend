import { describe, it, expect } from 'vitest'
import {
  getEligibleRulePool,
  hasRuleConflict,
  canActivateRule,
  addRuleToActive,
  processRoundEndRules,
} from './ruleEngine'
import type { RuleDefinition } from '../constants/rules'
import type { ActiveRuleState } from '../../types/game'

describe('ruleEngine', () => {
  it('gates rule pool by round tier', () => {
    const round1Pool = getEligibleRulePool(1)
    expect(round1Pool.every((r) => r.tier === 'light')).toBe(true)

    const round3Pool = getEligibleRulePool(3)
    expect(round3Pool.every((r) => r.tier === 'light' || r.tier === 'moderate')).toBe(true)

    const round5Pool = getEligibleRulePool(5)
    expect(round5Pool.some((r) => r.tier === 'chaotic')).toBe(true)
  })

  it('enforces 2-round cooldown on Chaotic rules', () => {
    const chaoticRule: RuleDefinition = {
      id: 'anarchy',
      name: 'Anarchy',
      description: '',
      tier: 'chaotic',
      lifespanRounds: 1,
    }

    // Cooldown active (last chaotic round was 4, current is 5 -> diff 1 <= 2)
    const check1 = canActivateRule([], chaoticRule, 4, 5)
    expect(check1.allowed).toBe(false)
    expect(check1.reason).toContain('cooldown')

    // Cooldown expired (last chaotic round was 3, current is 6 -> diff 3 > 2)
    const check2 = canActivateRule([], chaoticRule, 3, 6)
    expect(check2.allowed).toBe(true)
  })

  it('detects incompatible rule conflicts', () => {
    const active: ActiveRuleState[] = [
      { ruleId: 'no_wilds', name: 'No Wilds', description: '', tier: 'moderate', activatedRound: 3, expiresRound: 4 },
    ]

    expect(hasRuleConflict(active, 'whot_storm')).toBe(true)
    expect(hasRuleConflict(active, 'mirror_round')).toBe(false)
  })

  it('enforces FIFO cap of 2 active rules', () => {
    const existing: ActiveRuleState[] = [
      { ruleId: 'r1', name: 'Rule 1', description: '', tier: 'light', activatedRound: 1, expiresRound: 3 },
      { ruleId: 'r2', name: 'Rule 2', description: '', tier: 'moderate', activatedRound: 2, expiresRound: 3 },
    ]

    const newRule: RuleDefinition = {
      id: 'r3',
      name: 'Rule 3',
      description: '',
      tier: 'light',
      lifespanRounds: 2,
    }

    const { nextActiveRules, removedRule } = addRuleToActive(existing, newRule, 3)

    expect(removedRule?.ruleId).toBe('r1') // r1 removed
    expect(nextActiveRules.length).toBe(2)
    expect(nextActiveRules.map((r) => r.ruleId)).toEqual(['r2', 'r3'])
  })

  it('expires rules when their lifespan ends', () => {
    const active: ActiveRuleState[] = [
      { ruleId: 'r1', name: 'Rule 1', description: '', tier: 'light', activatedRound: 1, expiresRound: 3 },
      { ruleId: 'r2', name: 'Rule 2', description: '', tier: 'moderate', activatedRound: 2, expiresRound: 4 },
    ]

    const { remainingRules, expiredRules } = processRoundEndRules(active, 3)

    expect(expiredRules.map((r) => r.ruleId)).toEqual(['r1'])
    expect(remainingRules.map((r) => r.ruleId)).toEqual(['r2'])
  })
})
