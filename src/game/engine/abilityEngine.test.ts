import { describe, it, expect } from 'vitest'
import { getAbility, getClassAbilities, validateAbilityUse } from './abilityEngine'

describe('abilityEngine', () => {
  it('retrieves abilities by ID and class name', () => {
    const mirrorPlay = getAbility('mirror_play')
    expect(mirrorPlay?.className).toBe('joker')

    const wallAbilities = getClassAbilities('wall')
    expect(wallAbilities.map((a) => a.id)).toContain('block')
    expect(wallAbilities.map((a) => a.id)).toContain('hold_ground')
  })

  it('validates ability usage according to class and per-round limit', () => {
    // Valid Joker ability use
    const v1 = validateAbilityUse('mirror_play', 'joker', false)
    expect(v1.valid).toBe(true)

    // Invalid class (Wall trying to use Joker ability)
    const v2 = validateAbilityUse('mirror_play', 'wall', false)
    expect(v2.valid).toBe(false)
    expect(v2.reason).toContain('belongs to joker')

    // Already used this round
    const v3 = validateAbilityUse('mirror_play', 'joker', true)
    expect(v3.valid).toBe(false)
    expect(v3.reason).toContain('already used')
  })
})
