import { describe, it, expect } from 'vitest'
import { calculateRoundReward, calculateLevel } from './xpService'

describe('xpService', () => {
  it('calculates round XP rewards for 1st place and same class commitment bonus', () => {
    const reward = calculateRoundReward(1, false, true, [], 2)

    expect(reward.baseXp).toBe(100)
    expect(reward.commitmentBonusXp).toBe(10) // 10% of 100
    expect(reward.totalXp).toBe(110)
    expect(reward.coins).toBe(50 + 20) // 50 win + 20 chaos actions
  })

  it('calculates round XP rewards for tender loser', () => {
    const reward = calculateRoundReward(3, true, false, [])

    expect(reward.baseXp).toBe(20)
    expect(reward.commitmentBonusXp).toBe(0)
    expect(reward.totalXp).toBe(20)
    expect(reward.coins).toBe(20) // survive coins
  })

  it('calculates class level correctly from XP thresholds', () => {
    expect(calculateLevel(0)).toBe(1)
    expect(calculateLevel(99)).toBe(1)
    expect(calculateLevel(100)).toBe(2)
    expect(calculateLevel(250)).toBe(3)
    expect(calculateLevel(450)).toBe(4)
    expect(calculateLevel(700)).toBe(5)
    expect(calculateLevel(1000)).toBe(5)
  })
})
