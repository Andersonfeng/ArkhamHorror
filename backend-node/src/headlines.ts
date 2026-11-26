import type { EncounterEffect } from './encounters.ts'

interface HeadlineFacts {
  doom: number
  neighborhoodMonsters: number
  neighborhoodClues: number
  clues: number
  items: number[]
  spellCount: number
}

const harm = (damage: number, horror: number): EncounterEffect => ({ kind: 'harm', damage, horror })
const curse: EncounterEffect = { kind: 'cursed' }
const bless: EncounterEffect = { kind: 'blessed' }
const doom = (amount: number): EncounterEffect => ({ kind: 'doom-here', amount })
const monsterHere: EncounterEffect = { kind: 'spawn-monster', at: 'here' }
const monsterUnstable: EncounterEffect = { kind: 'spawn-monster', at: 'unstable' }
const ally: EncounterEffect = { kind: 'acquire', pile: 'ally' }
const curio: EncounterEffect = { kind: 'acquire', pile: 'item', trait: 'Curio' }
const money: EncounterEffect = { kind: 'gain', resource: 'money', amount: 3 }
const remnant: EncounterEffect = { kind: 'gain', resource: 'remnants', amount: 1 }
const choice = (first: string, left: EncounterEffect, second: string, right: EncounterEffect): EncounterEffect =>
  ({ kind: 'choose', options: [{ label: first, effects: [left] }, { label: second, effects: [right] }] })
const graded = (
  skill: 'Will' | 'Influence', onFail: EncounterEffect[], onPass: EncounterEffect[], onThreePlus: EncounterEffect[],
): EncounterEffect => ({ kind: 'test', skill, onFail, onPass, onThreePlus })

export function headlineEffects(code: string, facts: HeadlineFacts): EncounterEffect[] | undefined {
  switch (code) {
    case 'astronomers-chuffed-as-stars-align':
    case 'full-moon-linked-to-aberrant-behavior':
    case 'rogue-comet-approaches':
    case 'truckers-strike-leads-to-shortages':
      return []
    case 'asylum-overflowing': return [harm(0, facts.doom)]
    case 'banned-books-bandied-about':
      return Array.from({ length: facts.clues }, (): EncounterEffect => ({
        kind: 'choose', options: [
          { label: 'Suffer one horror', effects: [harm(0, 1)] },
          { label: 'Discard the clue', cost: { kind: 'clues', amount: 1 }, effects: [] },
        ],
      }))
    case 'big-city-burglars-busted':
      return facts.items.map(card => ({ kind: 'discard-or-harm', assetType: 'item', card, damage: 1, horror: 0 }))
    case 'break-in-at-historical-society':
      return [choice('Suffer two damage and two horror', harm(2, 2), 'Place one doom in your space', doom(1))]
    case 'church-leaders-bless-city': return [graded('Will', [monsterHere], [bless, monsterHere], [bless])]
    case 'concerned-citizens-congregate': return [graded('Influence', [doom(1)], [ally, doom(1)], [ally])]
    case 'curfew-established': return [harm(facts.neighborhoodMonsters, 0)]
    case 'cursed-treasure-brings-money-problems': return [graded('Will', [curse], [money, curse], [money])]
    case 'dream-expert-found-dead':
    case 'night-terrors-terrify-nightly': {
      const effect: EncounterEffect = { kind: 'test-harm', stat: code === 'dream-expert-found-dead' ? 'horror' : 'damage', amount: 3 }
      return [{ kind: 'test', skill: 'Will', onPass: [effect], onFail: [effect] }]
    }
    case 'foul-footprints-found': return [graded('Will', [monsterUnstable], [remnant, monsterUnstable], [remnant])]
    case 'its-curtains-for-arkham':
      return [choice('Suffer three horror', harm(0, 3), 'Place two doom in your space', doom(2))]
    case 'magician-vanishes-rabbit-self': return [{ kind: 'move-to-unstable' }]
    case 'masked-man-mystery': return [] // The current engine is solo, so there is no other investigator to choose.
    case 'miskatonic-museum-mystery': return [graded('Will', [curse], [curio, curse], [curio])]
    case 'mysticism-malfeasance': return [{ kind: 'test', skill: 'Will', modifier: -1, onFail: [doom(1)] }]
    case 'northside-vigilante-apprehended':
      return [choice('Suffer two damage and two horror', harm(2, 2), 'Become CURSED', curse)]
    case 'occult-activity-threatens-city':
      return [choice('Place one doom in your space', doom(1), 'Spawn one monster in your space', monsterHere)]
    case 'police-do-your-jobs':
      return Array.from({ length: facts.neighborhoodClues }, () =>
        choice('Suffer one damage', harm(1, 0), 'Suffer one horror', harm(0, 1)))
    case 'purse-snatchers-pursued': return [{ kind: 'discard-or-harm', assetType: 'item', damage: 2, horror: 0 }]
    case 'so-called-pharaoh-speaks-in-cambridge': return [{
      kind: 'choose', options: [
        { label: 'Suffer three damage and three horror', effects: [harm(3, 3)] },
        { label: 'Gain a DARK PACT', cost: { kind: 'dark-pact' }, effects: [] },
      ],
    }]
    case 'starstruck-scientists-stumped':
      return Array.from({ length: facts.spellCount }, () => ({ kind: 'discard-or-harm', assetType: 'spell', damage: 0, horror: 1 }))
    case 'symposium-snafu': return facts.clues > 0 ? [curse] : []
    case 'unexplained-sightings-near-river': return [harm(facts.doom, 0)]
    case 'unscheduled-parade-shuts-down-main-st': return [harm(0, facts.neighborhoodMonsters)]
    case 'we-have-no-one-to-blame-but-ourselves': return [{
      kind: 'choose', options: [
        { label: 'Place two doom in your space', effects: [doom(2)] },
        { label: 'Gain a DARK PACT', cost: { kind: 'dark-pact' }, effects: [] },
      ],
    }]
    case 'why-even-go-on-anymore': return [{ kind: 'split-rolled-harm' }]
    case 'wild-animal-attacks-spike': return [{ kind: 'wild-animal' }]
    default: return undefined
  }
}

export function rumorReckoning(code: string): EncounterEffect[] | undefined {
  switch (code) {
    case 'astronomers-chuffed-as-stars-align':
      return [{ kind: 'test', skill: 'Will', onFail: [doom(1)] }, { kind: 'rumor-discard-offer' }]
    case 'full-moon-linked-to-aberrant-behavior':
      return [{ kind: 'test', skill: 'Will', onFail: [harm(0, 2)] }, { kind: 'rumor-discard-offer' }]
    case 'rogue-comet-approaches':
      return [{ kind: 'rumor-discard-offer', comet: true }]
    default: return undefined
  }
}
