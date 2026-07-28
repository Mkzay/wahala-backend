import { db } from '../db/index'
import { classXP } from '../db/schema/classXP'
import { eq, and } from 'drizzle-orm'
import { AppError } from '../utils/appError'

export interface XPBonus {
  type: string
  amount: number
}

export interface ClassXPResult {
  userId: string
  className: string
  xp: number
  level: number
  timesUsed: number
}

export interface LevelUpResult {
  userId: string
  className: string
  newLevel: number
  unlockedAbility: string | null
}

export const XP_FIRST_PLACE = 100
export const XP_SECOND_PLACE = 60
export const XP_TENDER_LOSER = 20
export const XP_MOST_COMBOS_BONUS = 20
export const XP_MOST_CHAOS_BONUS = 20

export const COINS_WIN = 50
export const COINS_SURVIVE = 20
export const COINS_ACTION_MIN = 10
export const COINS_ACTION_MAX = 20

export const CLASS_LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000]

export function calculateRoundXP(position: number, bonuses: XPBonus[]): number {
  let base = 0

  if (position === 1) base = XP_FIRST_PLACE
  else if (position === 2) base = XP_SECOND_PLACE
  else base = XP_TENDER_LOSER

  const bonusTotal = bonuses.reduce((sum, b) => sum + b.amount, 0)

  return base + bonusTotal
}

export function calculateCoinReward(position: number): number {
  if (position === 1) return COINS_WIN

  return COINS_SURVIVE
}

export async function applyXPToClass(
  userId: string,
  className: string,
  xp: number,
): Promise<ClassXPResult> {
  const [existing] = await db
    .select()
    .from(classXP)
    .where(and(
      eq(classXP.userId, userId),
      eq(classXP.className, className),
    ))
    .limit(1)

  if (existing) {
    const newXp = existing.xp + xp
    const newLevel = calculateLevel(newXp)

    const [updated] = await db
      .update(classXP)
      .set({
        xp: newXp,
        level: newLevel,
        timesUsed: existing.timesUsed + 1,
      })
      .where(eq(classXP.id, existing.id))
      .returning()

    return {
      userId: updated.userId,
      className: updated.className,
      xp: updated.xp,
      level: updated.level,
      timesUsed: updated.timesUsed,
    }
  }

  const newLevel = calculateLevel(xp)

  const [created] = await db
    .insert(classXP)
    .values({
      userId,
      className,
      xp,
      level: newLevel,
      timesUsed: 1,
    })
    .returning()

  return {
    userId: created.userId,
    className: created.className,
    xp: created.xp,
    level: created.level,
    timesUsed: created.timesUsed,
  }
}

export async function checkLevelUp(userId: string, className: string): Promise<LevelUpResult | null> {
  const [entry] = await db
    .select()
    .from(classXP)
    .where(and(
      eq(classXP.userId, userId),
      eq(classXP.className, className),
    ))
    .limit(1)

  if (!entry) {
    return null
  }

  const currentLevel = entry.level
  const newLevel = calculateLevel(entry.xp)

  if (newLevel > currentLevel) {
    return {
      userId,
      className,
      newLevel,
      unlockedAbility: getAbilityForLevel(newLevel),
    }
  }

  return null
}

function calculateLevel(xp: number): number {
  for (let i = CLASS_LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= CLASS_LEVEL_THRESHOLDS[i]) {
      return i + 1
    }
  }

  return 1
}

function getAbilityForLevel(level: number): string | null {
  const abilities: Record<number, string> = {
    2: 'quickDraw',
    3: 'cardPeek',
    4: 'doubleDown',
    5: 'masterStrike',
  }

  return abilities[level] ?? null
}
