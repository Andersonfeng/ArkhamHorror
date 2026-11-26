import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawBottom, drawTop, shuffleIntoTopTwo } from '../src/game-deck.ts'
import { runQueue, submitChoice } from '../src/game-queue.ts'
import { drawInt, shuffleCards } from '../src/game-random.ts'

test('matches the published StdGen bounded and SplitMix equal-bound seed vectors', () => {
  // random's uniformListRM example starts with 23 for seed 137 and bounds 20–30.
  assert.equal(drawInt('137', 20, 30).value, 23)
  // Equal bounds consume no range sample. AH3e still retains the first random Int.
  assert.deepEqual(drawInt('42', 0, 0), { value: 0, seed: '1275548033995301424' })
  assert.deepEqual(drawInt('137', 30, 20), drawInt('137', 20, 30))
  const shuffled = shuffleCards('42', [1, 2, 3, 4, 5])
  assert.deepEqual(shuffled, { cards: [1, 2, 4, 5, 3], seed: '1856066079398411864' })
  assert.deepEqual(shuffleCards('42', []), { cards: [], seed: '42' })
})

test('a choice prepends every message and pauses for a serialized follow-up question', () => {
  const state = {
    status: 'InProgress', phasesEntered: ['SetupPhase'], log: [],
    questions: { 1: { choices: [{ messages: ['ask', 'after'] }] } }, queue: ['tail'],
  }
  const dispatch = (game, message) => {
    game.log.push(message)
    if (message === 'ask') game.questions[1] = { choices: [{ messages: ['reaction'] }] }
  }
  assert.equal(submitChoice(state, 1, -1, dispatch), false)
  assert.equal(submitChoice(state, 2, 0, dispatch), false)
  assert.equal(submitChoice(state, 1, 0, dispatch), true)
  assert.deepEqual(state.log, ['ask'])
  assert.deepEqual(state.queue, ['after', 'tail'])
  assert.deepEqual(state.phasesEntered, [])
  const reloaded = JSON.parse(JSON.stringify(state))
  assert.equal(submitChoice(reloaded, 1, 0, dispatch), true)
  assert.deepEqual(reloaded.log, ['ask', 'reaction', 'after', 'tail'])
})

test('the queue stops on a terminal state and reports an unbounded message loop', () => {
  const terminal = { status: 'Won', questions: {}, queue: ['unused'], phasesEntered: [] }
  runQueue(terminal, () => assert.fail('Dispatched after victory'))
  const stuck = { status: 'InProgress', questions: {}, queue: ['again'], phasesEntered: [] }
  assert.throws(() => runQueue(stuck, (game, message) => game.queue.push(message)), /EngineStuck/)
})

test('deck draws preserve orientation and inserting an event only shuffles the top two', () => {
  const deck = ['north', 'south', 'east', 'west']
  assert.deepEqual(drawTop(deck), { card: 'north', rest: ['south', 'east', 'west'] })
  assert.deepEqual(drawBottom(deck), { card: 'west', rest: ['north', 'south', 'east'] })
  assert.equal(drawBottom([]), null)
  const mixed = shuffleIntoTopTwo('42', 'event', deck)
  const expected = shuffleCards('42', ['event', 'north', 'south'])
  assert.deepEqual(mixed, { cards: [...expected.cards, 'east', 'west'], seed: expected.seed })
  assert.deepEqual(deck, ['north', 'south', 'east', 'west'])
})
