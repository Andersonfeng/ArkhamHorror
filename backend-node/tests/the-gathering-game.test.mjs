import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawInt } from '../src/game-random.ts'
import { createGatheringGame, chooseGatheringAction } from '../src/lcg/the-gathering-game.ts'

const roundTrip = state => JSON.parse(JSON.stringify(state))
const select = (state, label) => {
  const index = state.questions[1].choices.findIndex(choice => choice.label === label)
  assert.equal(chooseGatheringAction(state, index), true, label)
}

test('Roland can investigate the Study, pay for Trapped, and enter the Attic after restoring the game', () => {
  const state = createGatheringGame('Standard', '123')
  const [study] = Object.values(state.scenario.locations)
  state.scenario.chaosBag = ['ElderSign']
  assert.equal(chooseGatheringAction(state, -1), false)
  select(state, 'Investigate')
  assert.deepEqual(state.lastTest, { success: true, value: 5, margin: 3, tokens: ['ElderSign'] })
  assert.equal(study.clues, 1)
  const saved = roundTrip(state)
  select(saved, 'Investigate')
  assert.deepEqual(saved.lastTest, { success: true, value: 4, margin: 2, tokens: ['ElderSign'] })
  select(saved, 'Advance Trapped')
  assert.equal(saved.actions, 1)
  assert.equal(saved.scenario.investigators['01001'].clues, 0)
  assert.equal(saved.questions[1].choices.some(choice => choice.label === 'Move to 01115'), false)
  select(saved, 'Move to 01113')
  const attic = saved.scenario.locations[saved.scenario.investigators['01001'].location]
  assert.equal(attic.code, '01113')
  assert.equal(attic.clues, 2)
  assert.equal(attic.revealed, true)
  assert.equal(saved.horror, 1)
  assert.equal(saved.actions, 0)
})

test('automatic failure prevents clues and a resolved token is available on the next test', () => {
  const state = createGatheringGame('Standard', '456')
  state.scenario.chaosBag = ['AutoFail']
  select(state, 'Investigate')
  assert.deepEqual(state.lastTest, { success: false, value: 0, margin: 2, tokens: ['AutoFail'] })
  assert.equal(state.scenario.investigators['01001'].clues, 0)
  select(state, 'Investigate')
  assert.deepEqual(state.lastTest.tokens, ['AutoFail'])
})

test('hard Cultist draws without replacement and pauses for the Skull search on failure', () => {
  const seed = '456'
  const state = createGatheringGame('Hard', seed)
  state.scenario.chaosBag = drawInt(seed, 0, 1).value === 0 ? ['Cultist', 'Skull'] : ['Skull', 'Cultist']
  select(state, 'Investigate')
  assert.deepEqual(state.lastTest, { success: false, value: 1, margin: 1, tokens: ['Cultist', 'Skull'] })
  assert.equal(state.horror, 2)
  assert.deepEqual(state.questions[1].encounterSearch, state.scenario.encounterDeck.map(card => card.code))
  const saved = roundTrip(state)
  const card = saved.scenario.encounterDeck.find(card => card.code === '01160')
  select(saved, 'Draw 01160')
  assert.equal(saved.scenario.enemies[card.id].location, saved.scenario.investigators['01001'].location)
  assert.equal(saved.scenario.encounterDeck.length, 25)
  assert.equal(saved.questions[1].encounterSearch, undefined)
  assert.equal(saved.actions, 2)
})

test('a Tablet assigns damage during revelation when a Ghoul is at the test location', () => {
  const state = createGatheringGame('Standard', '456')
  state.scenario.chaosBag = ['Tablet']
  const card = state.scenario.encounterDeck.find(card => card.code === '01161')
  state.scenario.encounterDeck = state.scenario.encounterDeck.filter(entry => entry.id !== card.id)
  state.scenario.enemies[card.id] = { ...card, location: state.scenario.investigators['01001'].location }
  select(state, 'Investigate')
  assert.equal(state.damage, 1)
  assert.equal(state.horror, 0)
  assert.equal(state.lastTest.success, false)
})
