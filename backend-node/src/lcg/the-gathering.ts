import { randomInt, randomUUID } from 'node:crypto'
import { nightOfTheZealotChaosBag, type LcgDifficulty, type ScenarioSymbol } from './night-of-the-zealot.ts'

export const theGatheringId = '01104'

const encounterSets = {
  TheGathering: [['01118', 1], ['01119', 1]],
  Rats: [['01159', 3]],
  Ghouls: [['01160', 3], ['01161', 1], ['01162', 3]],
  StrikingFear: [['01163', 3], ['01164', 2], ['01165', 2]],
  AncientEvils: [['01166', 3]],
  ChillingCold: [['01167', 2], ['01168', 2]],
} as const

interface ScenarioCard {
  id: string
  code: string
}

interface EncounterCard extends ScenarioCard {
  set: keyof typeof encounterSets
}

interface GatheringLocation extends ScenarioCard {
  revealed: boolean
  shroud: number
  clues: number
  connections: string[]
  blocked?: boolean
}

interface GatheringInvestigator {
  location: string
  clues: number
}

export interface GatheringEnemy extends EncounterCard {
  location: string
  damage?: number
  exhausted?: boolean
  engaged?: boolean
}

const agendaCodes = ['01105', '01106', '01107'] as const
const actCodes = ['01108', '01109', '01110'] as const
const setAsideCodes = ['01116', '01117', '01113', '01114', '01115', '01112'] as const

function scenarioCard(code: string): ScenarioCard {
  return { id: randomUUID(), code }
}

function shuffledEncounterDeck() {
  const deck: EncounterCard[] = []
  for (const set of Object.keys(encounterSets) as (keyof typeof encounterSets)[]) {
    for (const [code, copies] of encounterSets[set]) {
      for (let index = 0; index < copies; index++) deck.push({ ...scenarioCard(code), set })
    }
  }
  for (let index = deck.length - 1; index > 0; index--) {
    const chosen = randomInt(index + 1)
    const card = deck[index]
    deck[index] = deck[chosen]
    deck[chosen] = card
  }
  return deck
}

export function setupTheGathering(difficulty: LcgDifficulty, investigators: readonly string[]) {
  if (!investigators.length || new Set(investigators).size !== investigators.length) {
    throw new Error('The Gathering needs a unique starting investigator for each seat')
  }
  const study: GatheringLocation = {
    ...scenarioCard('01111'), revealed: true, shroud: 2, clues: 2 * investigators.length, connections: [],
  }
  const locations: Record<string, GatheringLocation> = { [study.id]: study }
  const enemies: Record<string, GatheringEnemy> = {}
  return {
    scenario: theGatheringId,
    difficulty,
    chaosBag: nightOfTheZealotChaosBag(difficulty),
    encounterDeck: shuffledEncounterDeck(),
    encounterDiscard: [] as EncounterCard[],
    setAside: setAsideCodes.map(scenarioCard),
    actDeck: actCodes.map(scenarioCard),
    completedActs: [] as ScenarioCard[],
    storyAssets: {} as Record<string, ScenarioCard & { location: string }>,
    agendaDeck: agendaCodes.map(scenarioCard),
    locations,
    enemies,
    investigators: Object.fromEntries(investigators.map(id =>
      [id, { location: study.id, clues: 0 } satisfies GatheringInvestigator],
    )),
  }
}

export type TheGatheringState = ReturnType<typeof setupTheGathering>

export function advanceTrapped(state: TheGatheringState, contributions: Readonly<Record<string, number>>) {
  const act = state.actDeck[0]
  if (act?.code !== '01108') return false
  const study = Object.values(state.locations).find(location => location.code === '01111')
  if (!study) throw new Error('Study is missing while Trapped is active')

  const payments = Object.entries(contributions)
  if (!payments.every(([id, amount]) =>
    Object.hasOwn(state.investigators, id) && state.investigators[id].location === study.id &&
    Number.isSafeInteger(amount) && amount >= 0 && amount <= state.investigators[id].clues,
  )) return false
  if (payments.reduce((total, [, count]) => total + count, 0) !== 2 * Object.keys(state.investigators).length) return false

  const nextLocations = ['01112', '01113', '01114', '01115'].map(code => {
    const card = state.setAside.find(entry => entry.code === code)
    if (!card) throw new Error('Missing set-aside location ' + code)
    return card
  })
  const [hallway, attic, cellar, parlor] = nextLocations
  for (const [id, amount] of payments) state.investigators[id].clues -= amount
  const placed = new Set(nextLocations.map(location => location.id))
  state.setAside = state.setAside.filter(card => !placed.has(card.id))

  for (const [id, enemy] of Object.entries(state.enemies)) {
    if (enemy.location !== study.id) continue
    state.encounterDiscard.unshift({ id: enemy.id, code: enemy.code, set: enemy.set })
    delete state.enemies[id]
  }
  state.locations[hallway.id] = {
    ...hallway, revealed: true, shroud: 1, clues: 0, connections: [attic.id, cellar.id, parlor.id],
  }
  state.locations[attic.id] = { ...attic, revealed: false, shroud: 1, clues: 0, connections: [hallway.id] }
  state.locations[cellar.id] = { ...cellar, revealed: false, shroud: 4, clues: 0, connections: [hallway.id] }
  state.locations[parlor.id] = {
    ...parlor, revealed: false, shroud: 2, clues: 0, connections: [hallway.id], blocked: true,
  }
  for (const investigator of Object.values(state.investigators)) investigator.location = hallway.id
  delete state.locations[study.id]
  state.completedActs.push(act)
  state.actDeck.shift()
  return true
}

export function canAdvanceBarrier(state: TheGatheringState, contributions: Readonly<Record<string, number>>) {
  if (state.actDeck[0]?.code !== '01109') return false
  const hallway = Object.values(state.locations).find(location => location.code === '01112')
  const payments = Object.entries(contributions)
  return !!hallway && payments.every(([id, amount]) =>
    Object.hasOwn(state.investigators, id) && state.investigators[id].location === hallway.id &&
    Number.isSafeInteger(amount) && amount >= 0 && amount <= state.investigators[id].clues,
  ) && payments.reduce((total, [, count]) => total + count, 0) === 3 * Object.keys(state.investigators).length
}

export function advanceBarrier(state: TheGatheringState, contributions: Readonly<Record<string, number>>) {
  if (!canAdvanceBarrier(state, contributions)) return false
  const hallway = Object.values(state.locations).find(location => location.code === '01112')!
  const parlor = Object.values(state.locations).find(location => location.code === '01115')
  const priest = state.setAside.find(card => card.code === '01116')
  const lita = state.setAside.find(card => card.code === '01117')
  if (!parlor || !priest || !lita) throw new Error('Missing Parlor, Ghoul Priest, or Lita Chantler')
  for (const [id, amount] of Object.entries(contributions)) state.investigators[id].clues -= amount
  parlor.revealed = true
  parlor.blocked = false
  state.storyAssets[lita.id] = { ...lita, location: parlor.id }
  state.enemies[priest.id] = { ...priest, set: 'TheGathering', location: hallway.id }
  state.setAside = state.setAside.filter(card => card.id !== priest.id && card.id !== lita.id)
  state.completedActs.push(state.actDeck.shift()!)
  return true
}

type SymbolEffect =
  | { kind: 'reveal-another-token' }
  | { kind: 'assign-harm'; damage: number; horror: number }
  | { kind: 'find-and-draw-ghoul' }

export function gatheringSymbol(difficulty: LcgDifficulty, token: ScenarioSymbol, ghoulsAtLocation: number) {
  const advanced = difficulty === 'Hard' || difficulty === 'Expert'
  const onResolve: Exclude<SymbolEffect, { kind: 'find-and-draw-ghoul' }>[] = []
  const onFailure: Exclude<SymbolEffect, { kind: 'reveal-another-token' }>[] = []
  let modifier = 0
  switch (token) {
    case 'Skull':
      modifier = advanced ? -2 : ghoulsAtLocation === 0 ? 0 : -ghoulsAtLocation
      if (advanced) onFailure.push({ kind: 'find-and-draw-ghoul' })
      break
    case 'Cultist':
      if (advanced) onResolve.push({ kind: 'reveal-another-token' })
      else modifier = -1
      onFailure.push({ kind: 'assign-harm', damage: 0, horror: advanced ? 2 : 1 })
      break
    case 'Tablet':
      modifier = advanced ? -4 : -2
      if (ghoulsAtLocation > 0) onResolve.push({ kind: 'assign-harm', damage: 1, horror: advanced ? 1 : 0 })
      break
  }
  return { modifier, onResolve, onFailure }
}
