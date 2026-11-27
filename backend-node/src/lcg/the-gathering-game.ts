import { randomBytes } from 'node:crypto'
import { runQueue, submitChoice, type EngineState } from '../game-queue.ts'
import { shuffleCards } from '../game-random.ts'
import type { LcgDifficulty } from './night-of-the-zealot.ts'
import { beginSkillTest, revealToken, skillTestResult, type SkillTest } from './skill-test.ts'
import { advanceTrapped, gatheringSymbol, setupTheGathering, type TheGatheringState } from './the-gathering.ts'

type Message =
  | { type: 'offer-actions' }
  | { type: 'investigate' }
  | { type: 'reveal-token' }
  | { type: 'resolve-investigation' }
  | { type: 'advance-trapped' }
  | { type: 'move'; location: string }
  | { type: 'assign-harm'; damage: number; horror: number }
  | { type: 'find-ghoul' }
  | { type: 'draw-ghoul'; id?: string }

type Choice = { label: string; messages: Message[] }

interface GatheringGame extends EngineState<Message> {
  status: 'InProgress' | 'Defeated'
  seed: string
  scenario: TheGatheringState
  actions: number
  damage: number
  horror: number
  test: (SkillTest & { location: string }) | null
  lastTest: ReturnType<typeof skillTestResult> | null
  questions: Record<string, { choices: Choice[]; encounterSearch?: string[] }>
  queue: Message[]
}

const roland = '01001'
const ghoulCodes = new Set(['01116', '01118', '01119', '01160', '01161'])
const role = { intellect: 3, health: 9, sanity: 5 }

export function createGatheringGame(difficulty: LcgDifficulty, seed = randomBytes(8).readBigInt64LE().toString()): GatheringGame {
  const state: GatheringGame = {
    status: 'InProgress', phasesEntered: [], seed, scenario: setupTheGathering(difficulty, [roland]),
    actions: 3, damage: 0, horror: 0, test: null, lastTest: null, questions: {}, queue: [{ type: 'offer-actions' }],
  }
  runQueue(state, dispatch)
  return state
}

export function chooseGatheringAction(state: GatheringGame, index: number) {
  return submitChoice(state, 1, index, dispatch)
}

function dispatch(state: GatheringGame, message: Message) {
  const scenario = state.scenario
  const investigator = scenario.investigators[roland]
  const location = scenario.locations[investigator.location]
  switch (message.type) {
    case 'offer-actions': {
      const choices: Choice[] = []
      if (scenario.actDeck[0]?.code === '01108' && investigator.clues >= 2) {
        choices.push({ label: 'Advance Trapped', messages: [{ type: 'advance-trapped' }] })
      }
      if (state.actions > 0) {
        choices.push({ label: 'Investigate', messages: [{ type: 'investigate' }] })
        for (const id of location.connections) {
          const destination = scenario.locations[id]
          if (!destination.blocked) {
            choices.push({ label: 'Move to ' + destination.code, messages: [{ type: 'move', location: id }] })
          }
        }
      }
      if (choices.length) state.questions[1] = { choices }
      break
    }
    case 'investigate':
      state.actions--
      state.test = { ...beginSkillTest(role.intellect, location.shroud, scenario.chaosBag), location: location.id }
      state.queue.unshift({ type: 'reveal-token' }, { type: 'resolve-investigation' }, { type: 'offer-actions' })
      break
    case 'reveal-token': {
      const test = state.test!
      const { token, seed } = revealToken(test, state.seed)
      state.seed = seed
      if (typeof token === 'number') test.modifier += token
      else if (token === 'AutoFail') test.automaticFailure = true
      else if (token === 'ElderSign') test.modifier += location.clues
      else {
        const ghouls = Object.values(scenario.enemies).filter(enemy =>
          enemy.location === location.id && ghoulCodes.has(enemy.code)).length
        const rule = gatheringSymbol(scenario.difficulty, token, ghouls)
        test.modifier += rule.modifier
        state.queue.unshift(...rule.onResolve.map((effect): Message =>
          effect.kind === 'reveal-another-token'
            ? { type: 'reveal-token' }
            : { type: 'assign-harm', damage: effect.damage, horror: effect.horror },
        ))
      }
      break
    }
    case 'resolve-investigation': {
      const test = state.test!
      const result = skillTestResult(test)
      state.lastTest = result
      state.test = null
      if (result.success) {
        const target = scenario.locations[test.location]
        if (target.clues > 0) {
          target.clues--
          investigator.clues++
        }
      } else {
        const effects = result.tokens.flatMap(token =>
          token === 'Cultist' || token === 'Skull' ? gatheringSymbol(scenario.difficulty, token, 0).onFailure : [])
        state.queue.unshift(...effects.map((effect): Message =>
          effect.kind === 'find-and-draw-ghoul'
            ? { type: 'find-ghoul' }
            : { type: 'assign-harm', damage: effect.damage, horror: effect.horror },
        ))
      }
      break
    }
    case 'advance-trapped':
      if (!advanceTrapped(scenario, { [roland]: 2 })) throw new Error('Trapped cannot advance')
      state.queue.unshift({ type: 'offer-actions' })
      break
    case 'move': {
      const destination = scenario.locations[message.location]
      state.actions--
      investigator.location = destination.id
      if (!destination.revealed) {
        destination.revealed = true
        destination.clues = 2
      }
      state.queue.unshift({ type: 'offer-actions' })
      if (destination.code === '01113') state.queue.unshift({ type: 'assign-harm', damage: 0, horror: 1 })
      if (destination.code === '01114') state.queue.unshift({ type: 'assign-harm', damage: 1, horror: 0 })
      break
    }
    case 'assign-harm':
      state.damage += message.damage
      state.horror += message.horror
      if (state.damage >= role.health || state.horror >= role.sanity) state.status = 'Defeated'
      break
    case 'find-ghoul': {
      const matches = [...scenario.encounterDiscard, ...scenario.encounterDeck].filter(card => ghoulCodes.has(card.code))
      const choices: Choice[] = matches.map(card => ({
        label: 'Draw ' + card.code,
        messages: [{ type: 'draw-ghoul', id: card.id }],
      }))
      if (choices.length === 0) choices.push({ label: 'No matches found', messages: [{ type: 'draw-ghoul' }] })
      state.questions[1] = { choices, encounterSearch: scenario.encounterDeck.map(card => card.code) }
      break
    }
    case 'draw-ghoul': {
      const card = [...scenario.encounterDiscard, ...scenario.encounterDeck].find(card => card.id === message.id)
      if (card) {
        scenario.encounterDiscard = scenario.encounterDiscard.filter(candidate => candidate.id !== card.id)
        scenario.encounterDeck = scenario.encounterDeck.filter(candidate => candidate.id !== card.id)
        const spawnCode = card.code === '01118' ? '01113' : card.code === '01119' ? '01114' : null
        const spawn = spawnCode ? Object.values(scenario.locations).find(candidate => candidate.code === spawnCode) : location
        if (spawn) scenario.enemies[card.id] = { ...card, location: spawn.id }
        else scenario.encounterDiscard.unshift(card)
      }
      const shuffled = shuffleCards(state.seed, scenario.encounterDeck)
      scenario.encounterDeck = shuffled.cards
      state.seed = shuffled.seed
      break
    }
  }
}
