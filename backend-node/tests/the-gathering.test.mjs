import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nightOfTheZealotChaosBag } from '../src/lcg/night-of-the-zealot.ts'
import { advanceTrapped, gatheringSymbol, setupTheGathering } from '../src/lcg/the-gathering.ts'

test('The Gathering opens at the Study with the original 26-card encounter deck', () => {
  const state = setupTheGathering('Standard', ['roland'])
  assert.equal(state.scenario, '01104')
  const [study] = Object.values(state.locations)
  assert.equal(study.code, '01111')
  assert.equal(study.clues, 2)
  assert.equal(study.shroud, 2)
  assert.equal(study.revealed, true)
  assert.deepEqual(state.investigators.roland, { location: study.id, clues: 0 })
  assert.deepEqual(state.actDeck.map(card => card.code), ['01108', '01109', '01110'])
  assert.deepEqual(state.agendaDeck.map(card => card.code), ['01105', '01106', '01107'])
  assert.deepEqual(state.setAside.map(card => card.code), ['01116', '01117', '01113', '01114', '01115', '01112'])
  assert.equal(state.encounterDeck.length, 26)
  const sorted = Object.groupBy(state.encounterDeck, card => card.code)
  assert.deepEqual(Object.fromEntries(Object.entries(sorted).map(([code, cards]) => [code, cards.length])), {
    '01118': 1, '01119': 1, '01159': 3, '01160': 3, '01161': 1, '01162': 3,
    '01163': 3, '01164': 2, '01165': 2, '01166': 3, '01167': 2, '01168': 2,
  })
  const ids = [study, ...state.encounterDeck, ...state.setAside, ...state.actDeck, ...state.agendaDeck].map(card => card.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('Trapped spends two clues per investigator and moves the table into the Hallway', () => {
  const state = setupTheGathering('Easy', ['roland', 'daisy'])
  const [study] = Object.values(state.locations)
  const enemy = state.encounterDeck.find(card => card.code === '01160')
  assert.equal(study.clues, 4)
  state.encounterDeck = state.encounterDeck.filter(card => card.id !== enemy.id)
  state.enemies[enemy.id] = { ...enemy, location: study.id }
  state.investigators.roland.clues = 3
  state.investigators.daisy.clues = 1
  const pending = JSON.parse(JSON.stringify(state))
  assert.equal(advanceTrapped(pending, { roland: 3 }), false)
  assert.equal(pending.investigators.roland.clues, 3)
  assert.equal(advanceTrapped(pending, { roland: 3, daisy: 1 }), true)
  assert.equal(pending.actDeck[0].code, '01109')
  assert.equal(pending.completedActs[0].code, '01108')
  assert.equal(pending.locations[study.id], undefined)
  const hallway = Object.values(pending.locations).find(location => location.code === '01112')
  assert.equal(hallway.revealed, true)
  assert.deepEqual(Object.values(pending.investigators), [
    { location: hallway.id, clues: 0 }, { location: hallway.id, clues: 0 },
  ])
  assert.deepEqual(hallway.connections.map(id => pending.locations[id].code), ['01113', '01114', '01115'])
  assert.equal(pending.locations[hallway.connections[2]].blocked, true)
  assert.deepEqual(pending.encounterDiscard, [enemy])
  assert.deepEqual(pending.setAside.map(card => card.code), ['01116', '01117'])
  assert.equal(advanceTrapped(pending, {}), false)
})

test('campaign bag difficulties and The Gathering symbol effects match their source rules', () => {
  assert.deepEqual(nightOfTheZealotChaosBag('Standard'), [
    1, 0, 0, -1, -1, -1, -2, -2, -3, -4, 'Skull', 'Skull', 'Cultist', 'Tablet', 'AutoFail', 'ElderSign',
  ])
  assert.deepEqual(['Easy', 'Standard', 'Hard', 'Expert'].map(mode => nightOfTheZealotChaosBag(mode).length), [16, 16, 17, 18])
  assert.equal(gatheringSymbol('Standard', 'Skull', 3).modifier, -3)
  assert.deepEqual(gatheringSymbol('Expert', 'Skull', 0), {
    modifier: -2, onResolve: [], onFailure: [{ kind: 'find-and-draw-ghoul' }],
  })
  assert.deepEqual(gatheringSymbol('Hard', 'Cultist', 0), {
    modifier: 0, onResolve: [{ kind: 'reveal-another-token' }],
    onFailure: [{ kind: 'assign-harm', damage: 0, horror: 2 }],
  })
  assert.deepEqual(gatheringSymbol('Easy', 'Tablet', 1), {
    modifier: -2, onResolve: [{ kind: 'assign-harm', damage: 1, horror: 0 }], onFailure: [],
  })
  assert.deepEqual(gatheringSymbol('Expert', 'Tablet', 0).onResolve, [])
})
