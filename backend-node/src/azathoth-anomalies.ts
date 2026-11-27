import type { EncounterCost, EncounterEffect, Skill } from './encounters.ts'

const remove = (amount: number, scope: 'here' | 'nearby' | 'other' = 'here'): EncounterEffect =>
  ({ kind: 'remove-doom', scope, amount })
const harm = (damage: number, horror: number): EncounterEffect => ({ kind: 'harm', damage, horror })
const test = (skill: Skill, modifier: number, onPass: EncounterEffect[], onFail: EncounterEffect[] = []): EncounterEffect[] =>
  [{ kind: 'test', skill, modifier, onPass, onFail }]
const pay = (cost: EncounterCost, then: EncounterEffect[]): EncounterEffect[] => [{ kind: 'may-pay', cost, then }]
const remnant: EncounterEffect = { kind: 'gain', resource: 'remnants', amount: 1 }
const cursed: EncounterEffect = { kind: 'cursed' }
const delayed: EncounterEffect = { kind: 'become-delayed' }

const fissures: EncounterEffect[][][] = [
  [
    pay({ kind: 'money', amount: 2 }, [remove(1, 'nearby')]),
    test('Will', 0, [remove(1)], [harm(0, 1)]),
    test('Lore', -2, [remove(3), remnant], [cursed]),
  ],
  [
    test('Lore', 0, [remove(1, 'nearby')], [harm(0, 1)]),
    [harm(2, 0), remove(2), remnant],
    test('Will', -1, [remove(2), remnant]),
  ],
  [
    test('Lore', 0, [remove(1, 'nearby')], [harm(0, 1)]),
    test('Will', -1, [remove(2), remnant], [delayed]),
    pay({ kind: 'dark-pact' }, [remove(3), remnant]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')], [harm(0, 1)]),
    test('Lore', 0, [remove(1)]),
    test('Lore', -2, [remove(3), remnant], [harm(2, 0)]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')], [harm(0, 2)]),
    test('Lore', -1, [remove(2), remnant], [harm(0, 2)]),
    test('Will', -1, [remove(2), remnant], [harm(0, 3)]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')], [harm(0, 2)]),
    [harm(0, 2), remove(2), remnant],
    test('Will', -2, [remove(3), remnant]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')], [harm(0, 2)]),
    test('Lore', 0, [remove(1)]),
    test('Lore', -1, [remove(2), remnant], [harm(3, 0)]),
  ],
  [
    test('Lore', 0, [remove(1, 'nearby')], [cursed]),
    test('Lore', 0, [remove(1)]),
    pay({ kind: 'delay' }, [remove(2), remnant]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')]),
    pay({ kind: 'remnants', amount: 1 }, [remove(1), remove(1, 'other')]),
    test('Lore', -1, [remove(2), remnant], [harm(1, 1)]),
  ],
  [
    test('Lore', 0, [remove(1, 'nearby')], [harm(0, 2)]),
    test('Will', 0, [remove(1)], [harm(0, 1)]),
    test('Will', -2, [remove(3), remnant], [cursed]),
  ],
  [
    test('Will', 0, [remove(1, 'nearby')]),
    test('Lore', 0, [remove(1)]),
    test('Will', -1, [remove(2), remnant]),
  ],
  [
    test('Lore', 0, [remove(1, 'nearby')], [harm(2, 0)]),
    test('Lore', 0, [remove(1)]),
    test('Will', -2, [remove(3), remnant], [harm(0, 2)]),
  ],
]

export function temporalFissure(code: string, doom: number) {
  const number = Number(code.slice('temporal-fissure-'.length))
  const lower = number <= 5 ? 2 : 1
  const upper = number <= 7 ? 3 : 2
  const section = doom >= upper ? 2 : doom >= lower ? 1 : 0
  return { section, effects: fissures[number - 1][section] }
}
