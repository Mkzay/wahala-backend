import {
  RULE_POOL,
  RULE_CONFLICTS,
  RuleDefinition,
  RuleTier,
  MAX_ACTIVE_RULES,
  CHAOTIC_RULE_COOLDOWN_ROUNDS,
} from '../constants/rules'
import type { ActiveRuleState } from '../../types/game'

export function getEligibleRulePool(currentRound: number): RuleDefinition[] {
  if (currentRound <= 2) {
    return RULE_POOL.filter((r) => r.tier === 'light')
  }
  if (currentRound <= 4) {
    return RULE_POOL.filter((r) => r.tier === 'light' || r.tier === 'moderate')
  }
  return RULE_POOL
}

export function hasRuleConflict(activeRules: ActiveRuleState[], newRuleId: string): boolean {
  const activeIds = activeRules.map((r) => r.ruleId)

  for (const [r1, r2] of RULE_CONFLICTS) {
    if ((r1 === newRuleId && activeIds.includes(r2)) || (r2 === newRuleId && activeIds.includes(r1))) {
      return true
    }
  }

  return false
}

export function canActivateRule(
  activeRules: ActiveRuleState[],
  ruleInput: RuleTier | RuleDefinition,
  lastChaoticRound: number,
  currentRound: number,
): { allowed: boolean; reason?: string } {
  const tier = typeof ruleInput === 'string' ? ruleInput : ruleInput.tier
  const ruleId = typeof ruleInput === 'string' ? '' : ruleInput.id

  if (tier === 'chaotic' && lastChaoticRound > 0 && currentRound - lastChaoticRound <= CHAOTIC_RULE_COOLDOWN_ROUNDS) {
    return { allowed: false, reason: 'Chaotic rules are on a 2-round cooldown' }
  }

  if (ruleId && hasRuleConflict(activeRules, ruleId)) {
    return { allowed: false, reason: 'This rule conflicts with an existing active rule' }
  }

  return { allowed: true }
}

export function addRuleToActive(
  activeRules: ActiveRuleState[],
  ruleToActivate: RuleDefinition,
  currentRound: number,
): { nextActiveRules: ActiveRuleState[]; removedRule: ActiveRuleState | null } {
  let removedRule: ActiveRuleState | null = null
  let currentList = [...activeRules]

  // If already at MAX_ACTIVE_RULES (2), FIFO remove oldest rule
  if (currentList.length >= MAX_ACTIVE_RULES) {
    removedRule = currentList[0]
    currentList = currentList.slice(1)
  }

  const newRuleState: ActiveRuleState = {
    ruleId: ruleToActivate.id,
    name: ruleToActivate.name,
    description: ruleToActivate.description,
    tier: ruleToActivate.tier,
    activatedRound: currentRound,
    expiresRound: currentRound + ruleToActivate.lifespanRounds,
  }

  currentList.push(newRuleState)

  return { nextActiveRules: currentList, removedRule }
}

export function processRoundEndRules(
  activeRules: ActiveRuleState[],
  currentRound: number,
): { remainingRules: ActiveRuleState[]; expiredRules: ActiveRuleState[] } {
  const remainingRules: ActiveRuleState[] = []
  const expiredRules: ActiveRuleState[] = []

  for (const rule of activeRules) {
    if (currentRound >= rule.expiresRound) {
      expiredRules.push(rule)
    } else {
      remainingRules.push(rule)
    }
  }

  return { remainingRules, expiredRules }
}
