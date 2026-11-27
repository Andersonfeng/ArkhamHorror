import { randomBytes } from 'node:crypto'
import { runQueue, submitChoice, type EngineState } from '../game-queue.ts'
import { shuffleCards } from '../game-random.ts'
import { gatheringEnemy } from './gathering-enemies.ts'
import type { LcgDifficulty } from './night-of-the-zealot.ts'
import { beginSkillTest, revealToken, skillTestResult, type SkillTest } from './skill-test.ts'
import { advanceTrapped, gatheringSymbol, setupTheGathering, type GatheringEnemy, type TheGatheringState } from './the-gathering.ts'

type TestedAction = { kind: 'investigate'; location: string } | { kind: 'fight' | 'evade'; enemy: string }

type Message =
  | { type: 'offer-actions' }
  | { type: 'begin-test'; action: TestedAction }
  | { type: 'take-action'; action: 'investigate' | 'fight' | 'evade' | 'engage' | 'move'; target: string }
  | { type: 'reveal-token' }
  | { type: 'resolve-test' }
  | { type: 'advance-trapped' }
  | { type: 'move'; location: string }
  | { type: 'engage'; enemy: string }
  | { type: 'enemy-attack'; enemy: string }
  | { type: 'roland-reaction' }
  | { type: 'use-roland-reaction'; location: string }
  | { type: 'offer-priest-resolution' }
  | { type: 'finish'; resolution: 'R1' | 'R2' }
  | { type: 'discover-clue'; location: string }
  | { type: 'assign-harm'; damage: number; horror: number }
  | { type: 'find-ghoul' }
  | { type: 'draw-ghoul'; id?: string }

type Choice = { label: string; messages: Message[] }

interface GatheringGame extends EngineState<Message> {
  status: 'InProgress' | 'Defeated' | 'Resolved'
  seed: string
  scenario: TheGatheringState
  actions: number
  damage: number
  horror: number
  test: (SkillTest & { action: TestedAction }) | null
  victory: { code: string; points: number }[]
  usedRolandReaction: boolean
  resolution: 'R1' | 'R2' | null
  lastTest: ReturnType<typeof skillTestResult> | null
  questions: Record<string, { choices: Choice[]; encounterSearch?: string[] }>
  queue: Message[]
}

const roland = '01001'
const role = { intellect: 3, combat: 4, agility: 2, health: 9, sanity: 5 }
const isGhoul = (card: { code: string }) => gatheringEnemy(card.code)?.ghoul === true

export function createGatheringGame(difficulty: LcgDifficulty, seed = randomBytes(8).readBigInt64LE().toString()): GatheringGame {
  const state: GatheringGame = {
    status: 'InProgress', phasesEntered: [], seed, scenario: setupTheGathering(difficulty, [roland]),
    actions: 3, damage: 0, horror: 0, test: null, lastTest: null, victory: [], usedRolandReaction: false, resolution: null,
    questions: {}, queue: [{ type: 'offer-actions' }],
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
        choices.push({ label: 'Investigate', messages: [{ type: 'take-action', action: 'investigate', target: location.id }] })
        for (const enemy of Object.values(scenario.enemies).filter(candidate => candidate.location === location.id)) {
          choices.push({ label: 'Fight ' + enemy.code, messages: [{ type: 'take-action', action: 'fight', target: enemy.id }] })
          if (enemy.engaged) {
            choices.push({ label: 'Evade ' + enemy.code, messages: [{ type: 'take-action', action: 'evade', target: enemy.id }] })
          } else {
            choices.push({ label: 'Engage ' + enemy.code, messages: [{ type: 'take-action', action: 'engage', target: enemy.id }] })
          }
        }
        for (const id of location.connections) {
          const destination = scenario.locations[id]
          if (!destination.blocked) {
            choices.push({ label: 'Move to ' + destination.code, messages: [{ type: 'take-action', action: 'move', target: id }] })
          }
        }
      }
      if (choices.length) state.questions[1] = { choices }
      break
    }
    case 'take-action': {
      state.actions--
      const { action, target } = message
      let next: Message
      if (action === 'move') next = { type: 'move', location: target }
      else if (action === 'engage') next = { type: 'engage', enemy: target }
      else if (action === 'investigate') next = { type: 'begin-test', action: { kind: action, location: target } }
      else next = { type: 'begin-test', action: { kind: action, enemy: target } }
      const attacks: Message[] = action === 'fight' || action === 'evade' ? [] :
        Object.values(scenario.enemies)
          .filter(enemy => enemy.engaged && !enemy.exhausted)
          .map(enemy => ({ type: 'enemy-attack', enemy: enemy.id }))
      state.queue.unshift(...attacks, next, { type: 'offer-actions' })
      break
    }
    case 'begin-test': {
      const action = message.action
      const skill = action.kind === 'investigate' ? role.intellect : action.kind === 'fight' ? role.combat : role.agility
      const difficulty = action.kind === 'investigate' ? location.shroud : enemyRules(scenario.enemies[action.enemy])[action.kind]
      state.test = { ...beginSkillTest(skill, difficulty, scenario.chaosBag), action }
      state.queue.unshift({ type: 'reveal-token' }, { type: 'resolve-test' })
      break
    }
    case 'reveal-token': {
      const test = state.test!
      const { token, seed } = revealToken(test, state.seed)
      state.seed = seed
      if (typeof token === 'number') test.modifier += token
      else if (token === 'AutoFail') test.automaticFailure = true
      else if (token === 'ElderSign') test.modifier += location.clues
      else {
        const ghouls = Object.values(scenario.enemies).filter(enemy =>
          enemy.location === location.id && isGhoul(enemy)).length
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
    case 'resolve-test': {
      const test = state.test!
      const result = skillTestResult(test)
      state.lastTest = result
      state.test = null
      const action = test.action
      if (result.success) {
        if (action.kind === 'investigate') state.queue.unshift({ type: 'discover-clue', location: action.location })
        else if (action.kind === 'evade') {
          const enemy = scenario.enemies[action.enemy]
          enemy.exhausted = true
          enemy.engaged = false
        } else {
          const enemy = scenario.enemies[action.enemy]
          enemy.damage = (enemy.damage ?? 0) + 1
          const rules = enemyRules(enemy)
          if (enemy.damage >= rules.health) {
            delete scenario.enemies[enemy.id]
            if (rules.victory) state.victory.push({ code: enemy.code, points: rules.victory })
            else scenario.encounterDiscard.unshift({ id: enemy.id, code: enemy.code, set: enemy.set })
            if (enemy.code === '01116' && scenario.actDeck[0]?.code === '01110') {
              state.queue.unshift({ type: 'offer-priest-resolution' })
            } else if (!state.usedRolandReaction && location.clues > 0) {
              state.queue.unshift({ type: 'roland-reaction' })
            }
          }
        }
      } else {
        const effects = result.tokens.flatMap(token =>
          token === 'Cultist' || token === 'Skull' ? gatheringSymbol(scenario.difficulty, token, 0).onFailure : [])
        state.queue.unshift(...effects.map((effect): Message =>
          effect.kind === 'find-and-draw-ghoul'
            ? { type: 'find-ghoul' }
            : { type: 'assign-harm', damage: effect.damage, horror: effect.horror },
        ))
        if (action.kind === 'fight') {
          const enemy = scenario.enemies[action.enemy]
          if (enemyRules(enemy).retaliate && !enemy.exhausted) {
            state.queue.unshift({ type: 'enemy-attack', enemy: enemy.id })
          }
        }
      }
      break
    }
    case 'advance-trapped':
      if (!advanceTrapped(scenario, { [roland]: 2 })) throw new Error('Trapped cannot advance')
      state.queue.unshift({ type: 'offer-actions' })
      break
    case 'move': {
      const destination = scenario.locations[message.location]
      investigator.location = destination.id
      for (const enemy of Object.values(scenario.enemies)) {
        if (enemy.engaged) enemy.location = destination.id
        else if (!enemy.exhausted && enemy.location === destination.id) enemy.engaged = true
      }
      if (!destination.revealed) {
        destination.revealed = true
        destination.clues = 2
      }
      if (destination.code === '01113') state.queue.unshift({ type: 'assign-harm', damage: 0, horror: 1 })
      if (destination.code === '01114') state.queue.unshift({ type: 'assign-harm', damage: 1, horror: 0 })
      break
    }
    case 'engage':
      scenario.enemies[message.enemy].engaged = true
      break
    case 'enemy-attack': {
      const rules = enemyRules(scenario.enemies[message.enemy])
      state.queue.unshift({ type: 'assign-harm', damage: rules.damage, horror: rules.horror })
      break
    }
    case 'roland-reaction':
      state.questions[1] = { choices: [
        { label: 'Use Roland Banks', messages: [{ type: 'use-roland-reaction', location: location.id }] },
        { label: 'Skip reaction', messages: [] },
      ] }
      break
    case 'use-roland-reaction':
      state.usedRolandReaction = true
      state.queue.unshift({ type: 'discover-clue', location: message.location })
      break
    case 'offer-priest-resolution':
      state.questions[1] = { choices: [
        { label: 'Burn the house', messages: [{ type: 'finish', resolution: 'R1' }] },
        { label: 'Leave the house standing', messages: [{ type: 'finish', resolution: 'R2' }] },
      ] }
      break
    case 'finish':
      state.resolution = message.resolution
      state.status = 'Resolved'
      state.queue = []
      break
    case 'discover-clue': {
      const target = scenario.locations[message.location]
      if (target.clues > 0) {
        target.clues--
        investigator.clues++
      }
      break
    }
    case 'assign-harm':
      state.damage += message.damage
      state.horror += message.horror
      if (state.damage >= role.health || state.horror >= role.sanity) state.status = 'Defeated'
      break
    case 'find-ghoul': {
      const matches = [...scenario.encounterDiscard, ...scenario.encounterDeck].filter(isGhoul)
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
        const spawnCode = gatheringEnemy(card.code)?.spawn
        const spawn = spawnCode ? Object.values(scenario.locations).find(candidate => candidate.code === spawnCode) : location
        if (spawn) scenario.enemies[card.id] = { ...card, location: spawn.id, engaged: spawn.id === location.id }
        else scenario.encounterDiscard.unshift(card)
      }
      const shuffled = shuffleCards(state.seed, scenario.encounterDeck)
      scenario.encounterDeck = shuffled.cards
      state.seed = shuffled.seed
      break
    }
  }
}

function enemyRules(enemy: GatheringEnemy) {
  const rules = gatheringEnemy(enemy.code)
  if (!rules) throw new Error('Missing enemy rules for ' + enemy.code)
  return rules
}
