import { db } from '../db/index'
import { classXP } from '../db/schema/classXP'
import { users } from '../db/schema/users'
import { eq, and } from 'drizzle-orm'
import {
  XP_FIRST_PLACE,
  XP_SECOND_PLACE,
  XP_TENDER_LOSER,
  XP_MOST_COMBOS_BONUS,
  XP_MOST_CHAOS_BONUS,
  CLASS_COMMITMENT_XP_BONUS,
  COINS_WIN,
  COINS_SURVIVE,
  CLASS_LEVEL_THRESHOLDS,
} from '../game/constants/rules'

export interface XPBonus {
  type: 'most_combos' | 'most_chaos'
  amount: number
}

export interface RoundRewardCalculation {
  baseXp: number
  bonusesXp: number
  commitmentBonusXp: number
  totalXp: number
  coins: number
}

export function calculateRoundReward(
  position: number,
  isTenderLoser: boolean,
  sameClassCommitment: boolean,
  bonuses: XPBonus[] = [],
  chaosActionsCount: number = 0,
): RoundRewardCalculation {
  let baseXp = 0
  if (position === 1) baseXp = XP_FIRST_PLACE
  else if (position === 2) baseXp = XP_SECOND_PLACE
  else if (isTenderLoser) baseXp = XP_TENDER_LOSER
  else baseXp = XP_SECOND_PLACE // standard participation / 3rd+ place

  const bonusSum = bonuses.reduce((sum, b) => sum + b.amount, 0)
  let subtotal = baseXp + bonusSum

  let commitmentBonusXp = 0
  if (sameClassCommitment) {
    commitmentBonusXp = Math.round(subtotal * CLASS_COMMITMENT_XP_BONUS)
  }

  const totalXp = subtotal + commitmentBonusXp

  let coins = position === 1 ? COINS_WIN : COINS_SURVIVE
  if (chaosActionsCount > 0) {
    coins += Math.min(20, chaosActionsCount * 10)
  }

  return {
    baseXp,
    bonusesXp: bonusSum,
    commitmentBonusXp,
    totalXp,
    coins,
  }
}

export function calculateLevel(xp: number): number {
  for (let i = CLASS_LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= CLASS_LEVEL_THRESHOLDS[i]) {
      return i + 1
    }
  }
  return 1
}

export async function applyXPAndCoinsToUser(
  userId: string,
  className: string,
  xpToAdd: number,
  coinsToAdd: number,
) {
  // 1. Update user coins & total XP
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (user) {
    const nextTotalXp = user.totalXp + xpToAdd
    const nextCoins = user.coins + coinsToAdd
    const nextOverallLevel = calculateLevel(nextTotalXp)

    await db
      .update(users)
      .set({
        totalXp: nextTotalXp,
        coins: nextCoins,
        overallLevel: nextOverallLevel,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
  }

  // 2. Update per-class XP
  const [existing] = await db
    .select()
    .from(classXP)
    .where(and(eq(classXP.userId, userId), eq(classXP.className, className)))
    .limit(1)

  if (existing) {
    const newXp = existing.xp + xpToAdd
    const newLevel = calculateLevel(newXp)

    await db
      .update(classXP)
      .set({
        xp: newXp,
        level: newLevel,
        timesUsed: existing.timesUsed + 1,
      })
      .where(eq(classXP.id, existing.id))
  } else {
    const newLevel = calculateLevel(xpToAdd)
    await db.insert(classXP).values({
      userId,
      className,
      xp: xpToAdd,
      level: newLevel,
      timesUsed: 1,
    })
  }
}
