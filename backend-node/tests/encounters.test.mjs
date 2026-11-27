import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerAzathoth, azathothView, newAzathothGame, resumeActionPreview } from '../src/azathoth.ts'
import { azathothEvents } from '../src/azathoth-events.ts'
import { eventEncounterRules } from '../src/encounters.ts'
import { coreDrawCards } from '../src/core-draw-cards.ts'
import { drawInt, shuffleCards } from '../src/game-random.ts'
import { headlineEffects } from '../src/headlines.ts'

function choose(game, tag, contents) {
  const index = game.questions[1].choices.findIndex(choice =>
    choice.messages[0].tag === tag &&
    (contents === undefined || JSON.stringify(choice.label.contents) === JSON.stringify(contents)),
  )
  assert.notEqual(index, -1)
  assert.ok(answerAzathoth(game, 1, index))
}

test('a seeded solo table reaches Blind Chaos through normal choices and a saved continuation', () => {
  let game = newAzathothGame(1, '0')
  const optional = new Set(['EndTurn', 'SkipEncounterEffect', 'FinishEncounterTest', 'FinishBuying', 'FinishMove'])
  const phases = new Set()
  const visitedCodex = new Set()
  let resumed = false
  for (let step = 0; step < 200 && game.status === 'InProgress'; step++) {
    phases.add(game.phase)
    for (const card of game.codex) visitedCodex.add(card.number)
    const question = game.questions[1]
    assert.ok(question, 'Missing question in round ' + game.round + ' during ' + game.phase)
    if (!resumed && game.round >= 5) {
      game = JSON.parse(JSON.stringify(game))
      resumeActionPreview(game)
      resumed = true
    }
    const index = question.choices.findIndex(option => optional.has(option.messages[0]?.tag))
    assert.ok(answerAzathoth(game, 1, index < 0 ? 0 : index))
  }
  assert.equal(resumed, true)
  assert.deepEqual([...phases], ['SetupPhase', 'ActionPhase', 'MonsterPhase', 'EncounterPhase', 'MythosPhase'])
  for (const number of [3, 5, 8, 9]) assert.ok(visitedCodex.has(number), 'Missing codex entry ' + number)
  assert.equal(game.round, 11)
  assert.equal(game.sheetDoom, 13)
  assert.deepEqual(azathothView(game).game.status, { tag: 'Lost', contents: 'Blind Chaos' })
  assert.deepEqual(game.queue, [])
  assert.equal(answerAzathoth(game, 1, 0), false)
})

test('Rex can focus the same skill twice and only sixes pass his tests', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'rex-murphy')
  choose(game, 'GainStartingPossession', ['Overcome All Odds', ['overcome-all-odds']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const rex = game.investigators['rex-murphy']
  rex.clues = 1
  assert.deepEqual(rex.assets.map(card => game.cards[card]), ['search-for-the-truth', 'the-tower', 'overcome-all-odds'])
  choose(game, 'ClearActiveCard')
  choose(game, 'Focus')
  choose(game, 'FocusSkill', 'Observation')
  choose(game, 'Research')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 5 })
  assert.ok(game.questions[1].choices.some(option => option.label.contents === 'The Tower: reroll all dice'))
  choose(game, 'FinishEncounterTest')
  assert.equal(game.encounterTestSuccesses, 0)
  choose(game, 'OfferRexFocus')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'GainRexFocus', 'Observation')
  assert.equal(game.investigators['rex-murphy'].focus.Observation, 2)
})

test('an attack restores the selected equipment and enforces the two-hand limit', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'tommy-muldoon')
  choose(game, 'GainStartingPossession', ['Handcuffs', ['handcuffs']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const monster = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  const revolver = Number(Object.keys(game.cards).find(id => game.cards[id] === '38-revolver'))
  const tommy = game.investigators['tommy-muldoon']
  tommy.assets.push(revolver)
  game.assets[revolver] = { card: revolver, owner: tommy.id, damage: 0, horror: 0, flipped: false }
  game.monsterDeck = game.monsterDeck.filter(id => id !== monster)
  game.monsters = { [monster]: { card: monster, space: 'train-station', damage: 0, state: { tag: 'Ready' } } }
  choose(game, 'ClearActiveCard')
  choose(game, 'Attack')
  choose(game, 'AttackMonster', monster)
  const becky = tommy.assets.find(id => game.cards[id] === 'becky')
  choose(game, 'ToggleTestAsset', becky)
  game = JSON.parse(JSON.stringify(game))
  assert.deepEqual(game.test.chosenAssets, [becky])
  assert.ok(!game.questions[1].choices.some(option => option.label.contents === revolver))
  choose(game, 'ToggleTestAsset', becky)
  choose(game, 'ToggleTestAsset', revolver)
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 4)
})

test('First Aid Kit is an action and can recover a damaged ally', () => {
  const { game } = actionFixture([], state => {
    const investigator = state.investigators['agnes-baker']
    investigator.damage = 1
    for (const code of ['first-aid-kit', 'leland-williams']) {
      const card = Number(Object.keys(state.cards).find(id => state.cards[id] === code))
      investigator.assets.push(card)
      state.assets[card] = { card, owner: investigator.id, damage: Number(code === 'leland-williams'), horror: 0, flipped: false }
    }
  })
  const investigator = game.investigators['agnes-baker']
  const ally = investigator.assets.find(card => game.cards[card] === 'leland-williams')
  choose(game, 'UseFirstAidKit')
  choose(game, 'RecoverWithItem', ally)
  assert.equal(investigator.damage, 1)
  assert.equal(game.assets[ally].damage, 0)
  assert.equal(investigator.actionsTaken, 1)
})

test('Minh can use a neighborhood reroll and research one clue after encounter horror', () => {
  let game = eventEncounter('aoa-event-14', 'unvisited-isle', 'minh-thi-phan')
  game.investigators['minh-thi-phan'].clues = 1
  game.board.neighborhoods['merchant-district'].clues = 1
  choose(game, 'RollEncounterTest')
  choose(game, 'UseAllAroundYou')
  choose(game, 'FinishSpecialReroll')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'KingInYellowResearch')
  assert.equal(game.sheetClues, 1)
  assert.equal(game.investigators['minh-thi-phan'].clues, 0)
  assert.equal(game.phase, 'MythosPhase')
})

test('an old replacement pause can continue with Tommy and the correct starting loadout', () => {
  let game = newAzathothGame(1, '1')
  for (let step = 0; step < 200 && game.status === 'InProgress'; step++) {
    const preferred = game.questions[1].choices.findIndex(option =>
      ['EndTurn', 'SkipEncounterEffect', 'FinishEncounterTest', 'FinishBuying', 'FinishMove'].includes(option.messages[0]?.tag),
    )
    // The historical pause had already exhausted Agnes and Daniela.
    if (game.players[0].investigator === 'daniela-reyes' && game.questions[1].prompt === 'Choose a new investigator') break
    if (step === 0) choose(game, 'SelectInvestigator', 'agnes-baker')
    else assert.ok(answerAzathoth(game, 1, Math.max(0, preferred)))
  }
  // Restore the shape of a pre-Tommy save at the replacement message.
  assert.equal(game.players[0].investigator, 'daniela-reyes')
  assert.equal(game.questions[1].prompt, 'Choose a new investigator')
  game.status = 'Preview complete'
  game.questions = {}
  game.log.push('The remaining replacement investigators are pending migration.')
  game = JSON.parse(JSON.stringify(game))
  resumeActionPreview(game)
  choose(game, 'ReplaceInvestigator')
  choose(game, 'SelectInvestigator', 'tommy-muldoon')
  choose(game, 'GainStartingPossession', ['Handcuffs', ['handcuffs']])
  const tommy = game.investigators['tommy-muldoon']
  assert.equal(tommy.money, 2)
  assert.equal(tommy.space, 'train-station')
  assert.deepEqual(tommy.assets.map(card => game.cards[card]), ['becky', 'handcuffs'])
})

test('Motorcycle offers three free steps and charges only for the saved fourth step', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'tommy-muldoon')
  choose(game, 'GainStartingPossession', ['Motorcycle', ['motorcycle']])
  for (let index = 0; index < 3; index++) choose(game, 'ClearActiveCard')
  game.monsters = {}
  choose(game, 'Move')
  choose(game, 'BeginVehicleMove', 'Ride the Motorcycle')
  for (let step = 0; step < 3; step++) choose(game, 'MoveInvestigator')
  assert.equal(game.investigators['tommy-muldoon'].money, 2)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'MoveInvestigator')
  assert.equal(game.investigators['tommy-muldoon'].money, 1)
  assert.equal(game.investigators['tommy-muldoon'].actionsTaken, 1)
  assert.equal(game.questions[1].prompt, 'Choose an action')
})

test('Jenny starts with five dollars and can use her enhanced Trust Fund while engaged', () => {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'jenny-barnes')
  const jenny = game.investigators['jenny-barnes']
  assert.equal(jenny.money, 5)
  choose(game, 'GainStartingPossession', ['Dressed to the Nines', ['dressed-to-the-nines']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  jenny.money = 2
  const card = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters[card] = { card, space: 'train-station', damage: 0,
    state: { tag: 'Engaged', contents: ['jenny-barnes'] } }
  choose(game, 'ClearActiveCard')
  choose(game, 'TrustFund')
  assert.equal(jenny.money, 7)
  assert.equal(jenny.actionsTaken, 1)
  assert.ok(!game.questions[1].choices.some(option => option.messages[0].tag === 'GatherResources'))
})

test('Michael can test for protection money, then recover sanity after defeating a monster in an attack', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'michael-mcglen')
  choose(game, 'GainStartingPossession', ["O'Bannion Member", ['obannion-member']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const card = game.monsterDeck.find(id => game.cards[id] === 'hooded-stalker')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters = { [card]: { card, space: 'train-station', damage: 0, state: { tag: 'Ready' } } }
  choose(game, 'ClearActiveCard')
  const michael = game.investigators['michael-mcglen']
  michael.horror = 1
  choose(game, 'GatherResources')
  choose(game, 'TestMerchantTalent')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(michael.money, 6)
  choose(game, 'Attack')
  choose(game, 'AttackMonster', card)
  choose(game, 'ToggleTestAsset')
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 8)
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.phase, 'ActionPhase')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'OutForRevenge')
  choose(game, 'RevengeSanity')
  assert.equal(game.investigators['michael-mcglen'].horror, 0)
  assert.equal(game.monsters[card], undefined)
})

test("Ol' Boiler can damage itself and a monster after Michael's move engages the monster", () => {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'michael-mcglen')
  choose(game, 'GainStartingPossession', ["Ol' Boiler", ['ol-boiler']])
  for (let index = 0; index < 3; index++) choose(game, 'ClearActiveCard')
  const destination = Object.keys(game.board.borders['train-station'])[0]
  const card = game.monsterDeck.find(id => game.cards[id] === 'abyssal-servant')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters = { [card]: { card, space: destination, damage: 0, state: { tag: 'Ready' } } }
  choose(game, 'Move')
  choose(game, 'MoveInvestigator', destination)
  choose(game, 'UseBoiler')
  choose(game, 'BoilerDamage', card)
  const boiler = game.investigators['michael-mcglen'].assets.find(id => game.cards[id] === 'ol-boiler')
  assert.equal(game.assets[boiler].damage, 2)
  assert.equal(game.monsters[card].damage, 2)
  assert.equal(game.investigators['michael-mcglen'].actionsTaken, 1)
})

test('Search for Izzie pays damage and horror before a saved reroll', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'jenny-barnes')
  choose(game, 'GainStartingPossession', ["Jenny's Twin 45s", ['jennys-twin-45s']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const card = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters[card] = { card, space: 'train-station', damage: 0, state: { tag: 'Ready' } }
  choose(game, 'ClearActiveCard')
  choose(game, 'Attack')
  choose(game, 'AttackMonster', card)
  choose(game, 'ToggleTestAsset')
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 5)
  choose(game, 'UseSearchForIzzie')
  choose(game, 'ContinueHarm', 'Suffer it yourself')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ContinueHarm', 'Suffer it yourself')
  assert.equal(game.investigators['jenny-barnes'].damage, 1)
  assert.equal(game.investigators['jenny-barnes'].horror, 1)
  choose(game, 'RerollSpecialDie')
  choose(game, 'FinishSpecialReroll')
  assert.ok(!game.questions[1].choices.some(option => option.messages[0].tag === 'UseSearchForIzzie'))
})

test('Tommy can use Becky and then spend the Handcuffs reaction on a surviving cultist', () => {
  let game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'tommy-muldoon')
  choose(game, 'GainStartingPossession', ['Handcuffs', ['handcuffs']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const card = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters[card] = { card, space: 'train-station', damage: 0, state: { tag: 'Ready' } }
  choose(game, 'ClearActiveCard')
  choose(game, 'Attack')
  choose(game, 'AttackMonster', card)
  choose(game, 'ToggleTestAsset')
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 6)
  game.test.dice.forEach((die, index) => { die.value = index === 0 ? 6 : 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.monsters[card].damage, 1)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'UseHandcuffs')
  assert.equal(game.monsters[card], undefined)
  const tommy = game.investigators['tommy-muldoon']
  const cuffs = tommy.assets.find(id => game.cards[id] === 'handcuffs')
  assert.equal(game.assets[cuffs].usedInRound, game.round)
  assert.equal(game.phase, 'ActionPhase')
})

function encounterAt(space, code) {
  const game = newAzathothGame(1, '1')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (let i = 0; i < 3; i++) choose(game, 'ClearActiveCard')
  game.monsters = {}
  game.investigators['agnes-baker'].space = space
  if (code) {
    const deck = code.startsWith('street-') ? game.encounterDecks.street
      : game.scenarioEvents.neighborhoods[game.board.spaces[space].neighborhood]
    const card = deck.find(id => game.cards[id] === code)
    assert.ok(card)
    deck.splice(deck.indexOf(card), 1)
    deck.unshift(card)
  }
  choose(game, 'EndTurn')
  assert.equal(game.phase, 'EncounterPhase')
  return game
}

test('draws Street 5 from its deck and resolves the residential recovery and focus', () => {
  const game = encounterAt('downtown--merchant-district', 'street-05')
  assert.equal(game.cards[game.encounter.card], 'street-05')
  assert.equal(game.encounterDecks.street.length, 7)
  game.investigators['agnes-baker'].horror = 2
  choose(game, 'ResolveEncounter')
  assert.equal(game.investigators['agnes-baker'].horror, 1)
  choose(game, 'FocusSkill', 'Will')
  assert.equal(game.investigators['agnes-baker'].focus.Will, 1)
  assert.equal(game.phase, 'MythosPhase')
  assert.equal(game.encounterDecks.street.length, 8)
  assert.equal(game.cards[game.encounterDecks.street.at(-1)], 'street-05')
})

test('Street 6 failure spawns an exhausted monster at the encounter space', () => {
  const game = encounterAt('downtown--merchant-district', 'street-06')
  const card = game.monsterDeck.at(-1)
  choose(game, 'ResolveEncounter')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.deepEqual(game.monsters[card], {
    card, space: 'downtown--merchant-district', state: { tag: 'Exhausted' }, damage: 0,
  })
  assert.equal(game.phase, 'MythosPhase')
})

test('Street 6 success resumes a saved move and ignores engagement along the way', () => {
  const origin = 'downtown--merchant-district'
  let game = encounterAt(origin, 'street-06')
  const destination = Object.keys(game.board.borders[origin])[0]
  const card = game.monsterDeck.find(id => game.cards[id] === 'hooded-stalker')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters[card] = { card, space: destination, state: { tag: 'Ready' }, damage: 0 }
  choose(game, 'ResolveEncounter')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'MoveInvestigator', destination)
  assert.equal(game.investigators['agnes-baker'].space, destination)
  assert.equal(game.monsters[card].state.tag, 'Ready')
  choose(game, 'FinishMove')
  assert.equal(game.phase, 'MythosPhase')
})

test('rolls the Northside 5 Train Station test and grants Blessed on success', () => {
  const game = encounterAt('train-station', 'northside-05')
  assert.equal(game.cards[game.encounter.card], 'northside-05')
  choose(game, 'ResolveEncounter')
  assert.equal(game.test.skill, 'Will')
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 3)
  const passed = game.test.dice.some(die => die.value >= 5)
  const investigator = game.investigators['agnes-baker']
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(investigator.assets.some(id => game.cards[id] === 'blessed'), passed)
  assert.equal(game.phase, 'MythosPhase')
})

test('Northside luggage holds two facedown items and opens after a saved action test', () => {
  let game = encounterAt('train-station', 'northside-01')
  const [first, second] = game.coreDrawPiles.item
  game.cup = ['BlankToken', 'BlankToken']
  choose(game, 'ResolveEncounter')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  const luggage = game.investigators['agnes-baker'].assets.find(id => game.cards[id] === 'abandoned-luggage')
  assert.ok(luggage)
  for (const item of [first, second]) {
    assert.equal(game.assets[item].attachedTo, luggage)
    assert.equal(game.assets[item].flipped, true)
    assert.ok(!game.investigators['agnes-baker'].assets.includes(item))
  }
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveMythosToken')
  choose(game, 'OpenLuggage')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.ok(game.specialDeck.includes(luggage))
  assert.equal(game.assets[luggage], undefined)
  for (const item of [first, second]) {
    assert.equal(game.assets[item].flipped, false)
    assert.equal(game.assets[item].attachedTo, undefined)
    assert.ok(game.investigators['agnes-baker'].assets.includes(item))
  }
})

test('Northside retirement requests a replacement after Mythos without adding doom', () => {
  const game = encounterAt('train-station', 'northside-07')
  const doom = game.sheetDoom
  game.cup = ['BlankToken', 'BlankToken']
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect', 'Retire your investigator')
  assert.equal(game.investigators['agnes-baker'].status, 'Retired')
  assert.equal(game.sheetDoom, doom)
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveMythosToken')
  choose(game, 'SelectInvestigator', 'daniela-reyes')
})

test('Rivertown General Store can gain Stray Cat from the special pile by paying one dollar', () => {
  const game = encounterAt('general-store', 'rivertown-02')
  const investigator = game.investigators['agnes-baker']
  const cat = game.specialDeck.find(id => game.cards[id] === 'stray-cat')
  const card = game.encounter.card
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect', 'Spend $1')
  assert.equal(investigator.money, 2)
  assert.ok(investigator.assets.includes(cat))
  assert.ok(!game.specialDeck.includes(cat))
  assert.equal(game.scenarioEvents.neighborhoods.rivertown.at(-1), card)
})

test('Rivertown Gravedigger offers a saved Strength test after gathering resources', () => {
  let game = encounterAt('graveyard', 'rivertown-08')
  game.cup = ['BlankToken', 'BlankToken']
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect', 'Apply for the position')
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveMythosToken')
  choose(game, 'GatherResources')
  choose(game, 'TestGravedigger')
  game = JSON.parse(JSON.stringify(game))
  assert.equal(game.test.skill, 'Strength')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.investigators['agnes-baker'].money, 6)
  assert.equal(game.investigators['agnes-baker'].actionsTaken, 1)
})

test('Easttown police rewards enforce both printed item value boundaries', () => {
  for (const [number, eligible, excluded] of [
    ['02', '38-revolver', '45-automatic'],
    ['03', '45-automatic', '38-revolver'],
  ]) {
    let game = encounterAt('police-station', 'easttown-' + number)
    const entries = Object.entries(game.cards)
    const match = Number(entries.find(([, code]) => code === eligible)[0])
    const other = Number(entries.find(([, code]) => code === excluded)[0])
    game.coreDrawPiles.display = [match, other]
    game.coreDrawPiles.item = game.coreDrawPiles.item.filter(id => id !== match && id !== other)
    game.investigators['agnes-baker'].clues = 1
    choose(game, 'ResolveEncounter')
    if (number === '03') choose(game, 'ChooseEncounterEffect', 'Spend one clue')
    assert.deepEqual(game.questions[1].choices.filter(option => option.label.tag === 'CardLabel')
      .map(option => option.label.contents), [match])
    game = JSON.parse(JSON.stringify(game))
    choose(game, 'GainEncounterAsset', match)
    assert.ok(game.investigators['agnes-baker'].assets.includes(match))
    assert.equal(game.investigators['agnes-baker'].clues, number === '03' ? 0 : 1)
  }
})

test('Easttown police exchanges one remnant for both rewards in order', () => {
  const game = encounterAt('police-station', 'easttown-01')
  const investigator = game.investigators['agnes-baker']
  investigator.remnants = 1
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect', 'Spend one remnant')
  assert.equal(investigator.remnants, 0)
  assert.deepEqual(investigator.assets.slice(-2).map(id => game.cards[id]), ['deputy-of-arkham', 'service-piece'])
})

test('River Docks repeats the remnant trade across a save and stops when payment runs out', () => {
  let game = encounterAt('river-docks', 'merchant-district-03')
  const card = game.encounter.card
  game.investigators['agnes-baker'].remnants = 2
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ChooseEncounterEffect')
  const investigator = game.investigators['agnes-baker']
  assert.equal(investigator.remnants, 0)
  assert.equal(investigator.money, 7)
  assert.equal(game.phase, 'MythosPhase')
  assert.equal(game.scenarioEvents.neighborhoods['merchant-district'].at(-1), card)
})

test('Downtown craps resolves each payout band using two seeded dice outside a test', () => {
  const expected = new Map([[7, 8], [2, 0], [6, 3]])
  for (let seed = 0; expected.size && seed < 200; seed++) {
    const first = drawInt(String(seed), 1, 6)
    const second = drawInt(first.seed, 1, 6)
    const total = first.value + second.value
    if (!expected.has(total)) continue
    const game = encounterAt('la-bella-luna', 'downtown-01')
    game.seed = String(seed)
    game.cup = []
    game.drawnTokens = []
    choose(game, 'ResolveEncounter')
    assert.equal(game.investigators['agnes-baker'].money, expected.get(total))
    // The next round may advance without drawing a token from the empty cup.
    assert.equal(game.seed, second.seed)
    assert.equal(game.test, null)
    expected.delete(total)
  }
  assert.equal(expected.size, 0)
})

test('Daniel Chesterfield resumes his reroll and grants a Dark Pact only once per round', () => {
  let game = encounterAt('arkham-asylum', 'downtown-01')
  game.cup = ['BlankToken', 'BlankToken']
  const investigator = game.investigators['agnes-baker']
  investigator.clues = 1
  choose(game, 'ResolveEncounter')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveMythosToken')
  choose(game, 'Research')
  choose(game, 'RollEncounterTest')
  choose(game, 'UseDanielChesterfield')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'RerollSpecialDie')
  choose(game, 'FinishSpecialReroll')
  assert.equal(game.investigators['agnes-baker'].assets.filter(id => game.cards[id].startsWith('dark-pact-')).length, 1)
  assert.ok(!game.questions[1].choices.some(option => option.messages[0].tag === 'UseDanielChesterfield'))
})

test('Unvisited Isle grants two focus tokens above the limit after paying a Dark Pact', () => {
  const game = encounterAt('unvisited-isle', 'merchant-district-03')
  const investigator = game.investigators['agnes-baker']
  investigator.focus = { Will: 1 }
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect')
  choose(game, 'GainEncounterAsset')
  choose(game, 'FocusSkill', 'Lore')
  choose(game, 'FocusSkill', 'Strength')
  assert.deepEqual(investigator.focus, { Will: 1, Lore: 1, Strength: 1 })
  assert.ok(investigator.assets.some(id => game.cards[id].startsWith('dark-pact-')))
  assert.equal(game.phase, 'MythosPhase')
})

test('reaches a real street encounter from a new table without replacing the board or monsters', () => {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (let i = 0; i < 3; i++) choose(game, 'ClearActiveCard')
  choose(game, 'Move')
  choose(game, 'MoveInvestigator', 'northside--merchant-district')
  choose(game, 'FinishMove')
  choose(game, 'EndTurn')
  while (game.phase === 'MonsterPhase') {
    assert.ok(answerAzathoth(game, 1, 0))
  }
  assert.equal(game.phase, 'EncounterPhase')
  assert.match(game.cards[game.encounter.card], /^street-0[1-8]$/)
  for (let step = 0; game.phase === 'EncounterPhase' && step < 16; step++) {
    assert.ok(answerAzathoth(game, 1, 0))
  }
  assert.equal(game.phase, 'MythosPhase')
})

test('seeded setup pauses on the three top event draws and spreads doom from the bottom', () => {
  let game = newAzathothGame(1, '0')
  const initial = azathothView(game).game.decks.event
  assert.deepEqual(
    game.encounterDecks.street.map(id => game.cards[id]).sort(),
    Array.from({ length: 8 }, (_, index) => 'street-0' + (index + 1)),
  )
  assert.equal(initial.length, 24)
  assert.equal(new Set(initial).size, 24)
  assert.equal(game.codex.length, 0)
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (const card of initial.slice(0, 3)) {
    assert.equal(game.phase, 'SetupPhase')
    assert.equal(game.activeCard, card)
    const hood = azathothView(game).eventNeighborhoods[card]
    assert.ok(game.scenarioEvents.neighborhoods[hood].includes(card))
    game = JSON.parse(JSON.stringify(game))
    choose(game, 'ClearActiveCard')
  }
  const view = azathothView(game)
  assert.equal(game.phase, 'ActionPhase')
  assert.equal(game.activeCard, null)
  assert.deepEqual(view.game.decks.event, initial.slice(3, -1))
  assert.deepEqual(view.game.decks.eventDiscard, initial.slice(-1))
  assert.equal(Object.values(game.board.neighborhoods).reduce((sum, location) => sum + location.clues, 0), 3)
  assert.equal(Object.values(game.board.spaces).reduce((sum, location) => sum + location.doom, 0), 6)
  assert.deepEqual(view.unstable, [azathothEvents[game.cards[initial.at(-1)]].doomSpace])
  assert.deepEqual(game.codex.map(entry => entry.number), [2, 3])
})

test('event 17 trades a remnant after awarding the clue and moves to the event discard', () => {
  const game = eventEncounter('aoa-event-17', 'arkham-advertiser', 'agnes-baker', undefined, false)
  const investigator = game.investigators['agnes-baker']
  investigator.remnants = 1
  const location = game.board.neighborhoods.northside
  const before = location.clues
  const card = game.encounter.card
  assert.equal(game.cards[card], 'aoa-event-17')
  choose(game, 'ResolveEncounter')
  assert.equal(investigator.clues, 1)
  assert.equal(location.clues, before - 1)
  choose(game, 'TradeRemnant')
  assert.equal(investigator.remnants, 0)
  assert.equal(investigator.money, 6)
  assert.equal(game.scenarioEvents.discard[0], card)
  assert.deepEqual(azathothView(game).unstable, ['train-station'])
})

test('an event that awards no neighborhood clue is shuffled back instead of discarded', () => {
  const game = eventEncounter('aoa-event-17', 'arkham-advertiser', 'agnes-baker', undefined, false)
  game.board.neighborhoods.northside.clues = 0
  const card = game.encounter.card
  choose(game, 'ResolveEncounter')
  choose(game, 'FinishEncounter')
  assert.ok(game.scenarioEvents.neighborhoods.northside.slice(0, 3).includes(card))
  assert.ok(!game.scenarioEvents.discard.includes(card))
})

function eventEncounter(code, space, investigator = 'agnes-baker', startingItem, resolve = true) {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', investigator)
  choose(game, 'GainStartingPossession', startingItem)
  for (let i = 0; i < 3; i++) choose(game, 'ClearActiveCard')
  game.monsters = {}
  game.investigators[investigator].space = space
  const location = game.board.spaces[space].neighborhood
  const card = Number(Object.keys(game.cards).find(id => game.cards[id] === code))
  game.scenarioEvents.deck = game.scenarioEvents.deck.filter(id => id !== card)
  game.scenarioEvents.discard = game.scenarioEvents.discard.filter(id => id !== card)
  for (const [id, deck] of Object.entries(game.scenarioEvents.neighborhoods)) {
    game.scenarioEvents.neighborhoods[id] = deck.filter(id => id !== card)
  }
  game.scenarioEvents.neighborhoods[location] = [card]
  game.board.neighborhoods[location].clues = 1
  choose(game, 'EndTurn')
  if (resolve) choose(game, 'ResolveEncounter')
  return game
}

test('mounts two distinct Robed Figures and builds the seeded Core Set monster deck', () => {
  const game = newAzathothGame(1, '4')
  const sameSeed = newAzathothGame(1, '4')
  assert.deepEqual(game.monsters, sameSeed.monsters)
  assert.deepEqual(game.monsterDeck, sameSeed.monsterDeck)
  const placed = Object.values(game.monsters)
  assert.deepEqual(placed.map(monster => monster.space).sort(), ['black-cave', 'independence-square'])
  assert.ok(placed.every(monster => game.cards[monster.card] === 'robed-figure'))
  const deck = azathothView(game).game.decks.monster
  assert.ok(placed.every(monster => !deck.includes(monster.card)))
  const counts = Object.fromEntries([...new Set(deck.map(id => game.cards[id]))].map(code =>
    [code, deck.filter(id => game.cards[id] === code).length],
  ))
  assert.deepEqual(counts, {
    'abyssal-servant': 1, 'eyeless-watcher': 1, 'high-priest': 1, 'hooded-stalker': 2,
    'occult-ritualist': 2, 'robed-figure': 1, 'swift-byakhee': 1,
  })
})

test('creates the Core Set draw piles and the five-card item display before investigators are picked', () => {
  const game = newAzathothGame(1, '29')
  const view = azathothView(game)
  const { headline, item, display, ally, spell } = view.game.decks
  assert.equal(headline.length, 13)
  assert.equal(item.length, 23)
  assert.equal(display.length, 5)
  assert.equal(ally.length, 12)
  assert.equal(spell.length, 10)
  const ids = [...headline, ...item, ...display, ...ally, ...spell]
  assert.equal(new Set(ids).size, ids.length)
  assert.ok([...item, ...display].some(id => view.cardCodes[id] === 'shotgun'))
  assert.ok(ally.some(id => view.cardCodes[id] === 'sachiko-higa'))
  assert.ok(spell.some(id => view.cardCodes[id] === 'flesh-ward'))
  assert.deepEqual(azathothView(newAzathothGame(1, '29')).game.decks, view.game.decks)
  assert.deepEqual(azathothView(JSON.parse(JSON.stringify(game))).game.decks, view.game.decks)
})

test('moves the twelve set-aside Temporal Fissure cards to a shuffled deck after the codex', () => {
  let game = newAzathothGame(1, '29')
  const setAside = azathothView(game).game.decks.setAside
  assert.equal(setAside.length, 12)
  assert.deepEqual(azathothView(game).game.decks.anomaly, [])
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (let index = 0; index < 2; index++) choose(game, 'ClearActiveCard')
  assert.deepEqual(azathothView(game).game.decks.setAside, setAside)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ClearActiveCard')
  const { anomaly, setAside: remaining } = azathothView(game).game.decks
  assert.equal(game.phase, 'ActionPhase')
  assert.deepEqual(game.codex.map(entry => entry.number), [2, 3])
  assert.deepEqual(remaining, [])
  assert.deepEqual(new Set(anomaly), new Set(setAside))
  assert.notDeepEqual(anomaly, setAside)
  assert.ok(anomaly.every(id => game.cards[id].startsWith('temporal-fissure-')))
})

test('event 7 continues to its test after declining the paid recovery', () => {
  const game = eventEncounter('aoa-event-07', 'hibbs-roadhouse')
  const investigator = game.investigators['agnes-baker']
  assert.equal(game.questions[1].prompt, 'Pay the cost?')
  choose(game, 'SkipEncounterEffect')
  assert.equal(game.test.skill, 'Observation')
  assert.equal(investigator.money, 3)
  choose(game, 'RollEncounterTest')
  const success = game.test.dice.some(die => die.value >= 5)
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(investigator.clues, Number(success))
})

test('event 10 offers the affordable bribe and then recovers sanity and transfers the clue', () => {
  const game = eventEncounter('aoa-event-10', 'tick-tock-club')
  const investigator = game.investigators['agnes-baker']
  investigator.horror = 4
  choose(game, 'ChooseEncounterEffect', 'Spend $1')
  assert.equal(investigator.money, 2)
  assert.equal(investigator.horror, 1)
  assert.equal(investigator.clues, 1)
  assert.equal(game.phase, 'MythosPhase')
})

test('a focus reroll chooses one die, spends the token, and opens the Ace of Swords reaction', () => {
  let game = eventEncounter('aoa-event-06', 'arkham-advertiser', 'daniela-reyes', ['Ace of Swords', ['ace-of-swords']])
  const investigator = game.investigators['daniela-reyes']
  investigator.focus.Lore = 1
  investigator.horror = 2
  choose(game, 'RollEncounterTest')
  choose(game, 'SpendForReroll', 'Lore')
  game = JSON.parse(JSON.stringify(game))
  const before = game.seed
  choose(game, 'RerollDie')
  assert.notEqual(game.seed, before)
  assert.equal(game.investigators['daniela-reyes'].focus.Lore, undefined)
  choose(game, 'AceOfSwords', 'Recover one sanity')
  assert.equal(game.investigators['daniela-reyes'].horror, 1)
  assert.equal(game.questions[1].prompt, 'Modify your dice')
})

test('event 13 rounds a Curio purchase up, refills the display, and then grants its clue', () => {
  let game = eventEncounter('aoa-event-13', 'curiositie-shoppe', 'agnes-baker', undefined, false)
  const piles = game.coreDrawPiles
  const secretPage = Number(Object.keys(game.cards).find(id => game.cards[id] === 'secret-page'))
  const combined = [...piles.display, ...piles.item].filter(id => id !== secretPage)
  piles.display = [secretPage, ...combined.slice(0, 4)]
  piles.item = combined.slice(4)
  const next = piles.item[0]
  choose(game, 'ResolveEncounter')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'BuyDisplayCard', secretPage)
  const investigator = game.investigators['agnes-baker']
  assert.equal(investigator.money, 1)
  assert.equal(investigator.clues, 1)
  assert.ok(investigator.assets.includes(secretPage))
  assert.ok(!game.coreDrawPiles.display.includes(secretPage))
  assert.equal(game.coreDrawPiles.display.at(-1), next)
  assert.equal(game.phase, 'MythosPhase')
})

test('passing on event 3 purchases permits two display replacements without granting a clue', () => {
  const game = eventEncounter('aoa-event-03', 'general-store')
  const piles = game.coreDrawPiles
  const [first, second] = piles.display
  const replenishment = piles.item.slice(0, 2)
  choose(game, 'FinishBuying')
  assert.equal(game.questions[1].prompt, 'You may discard a card from the display')
  choose(game, 'CycleDisplayCard', first)
  choose(game, 'CycleDisplayCard', second)
  assert.deepEqual(piles.item.slice(-2), [first, second])
  assert.deepEqual(piles.display.slice(-2), replenishment)
  assert.equal(game.investigators['agnes-baker'].clues, 0)
  assert.equal(game.phase, 'MythosPhase')
})

test('event 6 gains an ally and resolves Leland’s Curio before starting the influence test', () => {
  let game = eventEncounter('aoa-event-06', 'train-station', 'agnes-baker', undefined, false)
  const id = code => Number(Object.keys(game.cards).find(id => game.cards[id] === code))
  const leland = id('leland-williams')
  const shotgun = id('shotgun')
  const curio = id('secret-page')
  const piles = game.coreDrawPiles
  piles.ally = [leland, ...piles.ally.filter(card => card !== leland)]
  const items = [...piles.item, ...piles.display].filter(card => card !== shotgun && card !== curio)
  piles.display = items.slice(0, 5)
  piles.item = [shotgun, curio, ...items.slice(5)]
  choose(game, 'ResolveEncounter')
  assert.equal(game.questions[1].prompt, 'Gain an item')
  assert.ok(game.investigators['agnes-baker'].assets.includes(leland))
  assert.ok(!piles.ally.includes(leland))
  game = JSON.parse(JSON.stringify(game))
  const draw = game.questions[1].choices.findIndex(option => option.label.contents === 'Draw from the item deck')
  assert.ok(answerAzathoth(game, 1, draw))
  assert.equal(game.coreDrawPiles.item.at(-1), shotgun)
  assert.ok(game.investigators['agnes-baker'].assets.includes(curio))
  assert.ok(!game.coreDrawPiles.item.includes(curio))
  assert.equal(game.test.skill, 'Influence')
})

test('event 21 draws the existing top spell before asking for the Will test', () => {
  const game = eventEncounter('aoa-event-21', 'black-cave', 'agnes-baker', undefined, false)
  const [spell, ...rest] = game.coreDrawPiles.spell
  choose(game, 'ResolveEncounter')
  assert.deepEqual(game.coreDrawPiles.spell, rest)
  assert.equal(game.assets[spell].owner, 'agnes-baker')
  assert.equal(game.test.skill, 'Will')
})

test('event 20 recovery chooses one eligible ally for both health and sanity', () => {
  const game = eventEncounter('aoa-event-20', 'tick-tock-club')
  const card = game.coreDrawPiles.ally.shift()
  const investigator = game.investigators['agnes-baker']
  investigator.damage = 1
  investigator.horror = 2
  investigator.assets.push(card)
  game.assets[card] = { card, owner: 'agnes-baker', damage: 1, horror: 1, flipped: false }
  choose(game, 'ChooseEncounterEffect', 'Spend $1')
  assert.equal(game.questions[1].prompt, 'Choose who recovers')
  choose(game, 'RecoverEncounterTarget', card)
  assert.equal(game.assets[card].damage, 0)
  assert.equal(game.assets[card].horror, 0)
  assert.equal(investigator.damage, 1)
  assert.equal(investigator.horror, 2)
  assert.equal(investigator.clues, 1)
})

function holdCard(game, investigator, code, pile) {
  const id = game.coreDrawPiles[pile].find(id => game.cards[id] === code)
  assert.ok(id, code)
  game.coreDrawPiles[pile] = game.coreDrawPiles[pile].filter(card => card !== id)
  investigator.assets.push(id)
  game.assets[id] = { card: id, owner: investigator.id, damage: 0, horror: 0, flipped: false }
  return id
}

test('event 14 assigns failed-test horror to one ally and returns a defeated ally to the deck', () => {
  let game = eventEncounter('aoa-event-14', 'unvisited-isle')
  const investigator = game.investigators['agnes-baker']
  const ally = holdCard(game, investigator, 'sachiko-higa', 'ally')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.questions[1].prompt, 'Assign 1 horror')
  assert.equal(game.assets[ally].horror, 0)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'AssignHarm', ally)
  assert.equal(game.investigators['agnes-baker'].horror, 0)
  assert.equal(game.assets[ally], undefined)
  assert.equal(game.coreDrawPiles.ally.at(-1), ally)
  assert.equal(game.phase, 'MythosPhase')
})

test('each of the 24 events maps all three printed neighborhood location branches', () => {
  const { board } = newAzathothGame(1, '0')
  assert.equal(Object.keys(azathothEvents).length, 24)
  for (const [code, { neighborhood }] of Object.entries(azathothEvents)) {
    assert.deepEqual(Object.keys(eventEncounterRules[code]).sort(), [...board.neighborhoods[neighborhood].spaces].sort(), code)
  }
})

test('a monster attack can be absorbed by an ally before the encounter phase', () => {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (let i = 0; i < 3; i++) choose(game, 'ClearActiveCard')
  const investigator = game.investigators['agnes-baker']
  const ally = holdCard(game, investigator, 'sachiko-higa', 'ally')
  const enemy = Object.values(game.monsters)[0]
  enemy.space = investigator.space
  enemy.state = { tag: 'Engaged', contents: [investigator.id] }
  game.monsters = { [enemy.card]: enemy }
  choose(game, 'EndTurn')
  assert.equal(game.questions[1].prompt, 'Assign 1 damage')
  choose(game, 'AssignHarm', ally)
  assert.equal(game.assets[ally].damage, 1)
  assert.equal(investigator.damage, 0)
  assert.equal(game.phase, 'MythosPhase')
})

test('solo defeat preserves the round and replaces the investigator after Mythos', () => {
  let game = eventEncounter('aoa-event-14', 'unvisited-isle')
  const investigator = game.investigators['agnes-baker']
  const codex = structuredClone(game.codex)
  game.cup = ['BlankToken', 'BlankToken']
  investigator.horror = 5
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(investigator.status, 'Defeated')
  assert.equal(investigator.space, null)
  assert.equal(investigator.assets.length, 0)
  assert.equal(game.sheetDoom, 1)
  assert.equal(game.encounter, null)
  assert.equal(game.status, 'InProgress')
  assert.equal(game.phase, 'MythosPhase')
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveMythosToken')
  assert.equal(game.round, 1)
  assert.equal(game.players[0].investigator, 'agnes-baker')
  choose(game, 'SelectInvestigator', 'daniela-reyes')
  game = JSON.parse(JSON.stringify(game))
  const replacement = game.investigators['daniela-reyes']
  assert.equal(replacement.status, 'Joining')
  assert.equal(replacement.space, null)
  choose(game, 'GainStartingPossession')
  assert.equal(game.investigators['agnes-baker'].status, 'Defeated')
  assert.equal(game.turn, 'daniela-reyes')
  assert.equal(replacement.status, 'Playing')
  assert.equal(replacement.space, 'train-station')
  assert.equal(replacement.money, 3)
  assert.deepEqual(replacement.assets.map(card => game.cards[card]), ['gabriel', 'ace-of-swords'])
  assert.equal(game.round, 2)
  assert.equal(game.phase, 'ActionPhase')
  assert.deepEqual(game.codex, codex)
  assert.equal(game.sheetDoom, 1)
})

function startMythos(token) {
  const game = encounterAt('northside--merchant-district', 'street-05')
  game.cup = [token]
  choose(game, 'ResolveEncounter')
  assert.equal(game.phase, 'MythosPhase')
  assert.equal(game.activeToken, token)
  return game
}

test('attack chooses a local monster, applies its modifier, and awards the High Priest spell', () => {
  let game = newAzathothGame(1, '1')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession', ['Storm of Spirits', ['storm-of-spirits']])
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const card = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  const spell = game.coreDrawPiles.spell[0]
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters[card] = { card, space: 'train-station', state: { tag: 'Ready' }, damage: 0 }
  choose(game, 'ClearActiveCard')
  choose(game, 'Attack')
  choose(game, 'AttackMonster', card)
  assert.deepEqual(game.monsters[card].state, { tag: 'Engaged', contents: ['agnes-baker'] })
  const storm = game.investigators['agnes-baker'].assets.find(id => game.cards[id] === 'storm-of-spirits')
  choose(game, 'CastForTest', ['Test lore with Storm of Spirits', [storm]])
  choose(game, 'PaySpellCost', 'Suffer 1 horror')
  assert.equal(game.investigators['agnes-baker'].horror, 1)
  assert.equal(game.test.skill, 'Lore')
  assert.equal(game.test.modifier, -1)
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 3)
  game.test.dice[0].value = 6
  game.test.dice[1].value = 5
  game.test.dice[2].value = 1
  choose(game, 'FinishEncounterTest')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.monsters[card], undefined)
  assert.equal(game.monsterDeck[0], card)
  choose(game, 'HeirloomFocus')
  choose(game, 'FocusSkill', 'Will')
  assert.equal(game.investigators['agnes-baker'].focus.Will, 1)
  assert.ok(game.investigators['agnes-baker'].assets.includes(spell))
  assert.ok(!game.questions[1].choices.some(choice => choice.messages[0].tag === 'Attack'))
  assert.ok(game.questions[1].choices.some(choice => choice.messages[0].tag === 'Move'))
})

test('Agnes can save a Mists of R’lyeh cost choice and spend a remnant for a Lore bonus', () => {
  let mists
  const { game, cards: [monster] } = actionFixture(['hooded-stalker'], state => {
    const agnes = state.investigators['agnes-baker']
    mists = Number(Object.keys(state.cards).find(id => state.cards[id] === 'mists-of-rlyeh'))
    agnes.remnants = 1
    agnes.assets.push(mists)
    state.assets[mists] = { card: mists, owner: agnes.id, damage: 0, horror: 0, flipped: false }
    state.coreDrawPiles.spell = state.coreDrawPiles.spell.filter(card => card !== mists)
  })
  choose(game, 'Evade')
  choose(game, 'CastForTest', ["Test lore with Mists of R'lyeh", [mists]])
  const restored = JSON.parse(JSON.stringify(game))
  choose(restored, 'PaySpellCost', 'Spend 1 remnant')
  assert.equal(restored.investigators['agnes-baker'].remnants, 0)
  assert.equal(restored.investigators['agnes-baker'].horror, 0)
  assert.equal(restored.test.skill, 'Lore')
  assert.equal(restored.test.modifier, 1)
  choose(restored, 'RollEncounterTest')
  assert.equal(restored.test.dice.length, 5)
  restored.test.dice.forEach(die => { die.value = 6 })
  choose(restored, 'FinishEncounterTest')
  choose(restored, 'ContinueEncounterTest')
  assert.equal(restored.monsters[monster].state.tag, 'Exhausted')
  choose(restored, 'ContinueActionTurn', 'Skip')
  assert.equal(restored.phase, 'ActionPhase')
})

test('Healing Words resolves after Blood Casting damage and recovers health per success', () => {
  const { game } = actionFixture([], state => {
    const agnes = state.investigators['agnes-baker']
    const card = Number(Object.keys(state.cards).find(id => state.cards[id] === 'healing-words'))
    agnes.damage = 2
    agnes.assets.push(card)
    state.assets[card] = { card, owner: agnes.id, damage: 0, horror: 0, flipped: false }
    state.coreDrawPiles.spell = state.coreDrawPiles.spell.filter(id => id !== card)
  })
  const agnes = game.investigators['agnes-baker']
  choose(game, 'CastHealingWords')
  choose(game, 'PaySpellCost', 'Suffer 1 damage')
  assert.equal(agnes.damage, 3)
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 5)
  game.test.dice.forEach((die, index) => { die.value = index < 2 ? 6 : 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(agnes.damage, 1)
  assert.equal(agnes.actionsTaken, 1)
  choose(game, 'ContinueActionTurn', 'Skip')
  assert.equal(game.phase, 'ActionPhase')
})

function actionFixture(codes, beforeAction = () => {}) {
  const game = newAzathothGame(1, '1')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  choose(game, 'ClearActiveCard')
  choose(game, 'ClearActiveCard')
  const cards = codes.map(code => {
    const card = Object.keys(game.cards).map(Number).find(id => game.cards[id] === code)
    game.monsterDeck = game.monsterDeck.filter(id => id !== card)
    game.monsters[card] = {
      card, space: 'train-station', state: { tag: 'Engaged', contents: ['agnes-baker'] }, damage: 0,
    }
    return card
  })
  beforeAction(game)
  choose(game, 'ClearActiveCard')
  return { game, cards }
}

test('a partial evade persists its target choice and exhausts only that monster', () => {
  const { game, cards: [stalker, priest] } = actionFixture(['hooded-stalker', 'high-priest'])
  choose(game, 'Evade')
  assert.equal(game.test.skill, 'Observation')
  assert.equal(game.test.modifier, -1)
  choose(game, 'RollEncounterTest')
  assert.equal(game.test.dice.length, 1)
  game.test.dice[0].value = 6
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  const restored = JSON.parse(JSON.stringify(game))
  choose(restored, 'EvadeMonster', priest)
  assert.equal(restored.monsters[priest].state.tag, 'Exhausted')
  assert.equal(restored.monsters[stalker].state.tag, 'Engaged')
  assert.equal(restored.investigators['agnes-baker'].bonusActions, 0)
})

test('evading all engaged monsters grants a third action', () => {
  const { game, cards } = actionFixture(['robed-figure', 'occult-ritualist'])
  choose(game, 'Evade')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.ok(cards.every(card => game.monsters[card].state.tag === 'Exhausted'))
  choose(game, 'GatherResources')
  assert.equal(game.investigators['agnes-baker'].actionsTaken, 2)
  assert.equal(game.phase, 'ActionPhase')
  assert.ok(game.questions[1].choices.some(option => option.messages[0].tag === 'Move'))
})

test('a failed evade against Abyssal Servant releases other monsters and drags the investigator', () => {
  const { game, cards: [servant, stalker] } = actionFixture(['abyssal-servant', 'hooded-stalker'])
  game.scenarioEvents.discard = [
    Number(Object.keys(game.cards).find(id => game.cards[id] === 'aoa-event-14')),
  ]
  choose(game, 'Evade')
  assert.equal(game.test.modifier, -2)
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  if (game.questions[1].choices[0].messages[0].tag === 'ServantDrag') choose(game, 'ServantDrag')
  const investigator = game.investigators['agnes-baker']
  assert.ok(Object.hasOwn(game.board.borders['train-station'], investigator.space))
  assert.equal(game.monsters[servant].space, investigator.space)
  assert.equal(game.monsters[servant].state.tag, 'Engaged')
  assert.equal(game.monsters[stalker].space, 'train-station')
  assert.equal(game.monsters[stalker].state.tag, 'Ready')
})

test('ward caps removal at local doom, awards a remnant, and clears an empty anomaly', () => {
  const { game } = actionFixture([], state => {
    const neighborhood = state.board.neighborhoods.northside
    neighborhood.anomaly = true
    for (const space of neighborhood.spaces) state.board.spaces[space].doom = 0
    state.board.spaces['train-station'].doom = 2
  })
  choose(game, 'Ward')
  assert.equal(game.test.skill, 'Lore')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.board.spaces['train-station'].doom, 0)
  assert.equal(game.board.neighborhoods.northside.anomaly, false)
  assert.equal(game.investigators['agnes-baker'].remnants, 1)
})

test('research persists the transfer choice and adds the Profane Ritual markers at three clues', () => {
  const { game } = actionFixture([], state => {
    state.investigators['agnes-baker'].clues = 3
    state.sheetClues = 2
  })
  choose(game, 'Research')
  assert.equal(game.test.skill, 'Observation')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  const restored = JSON.parse(JSON.stringify(game))
  assert.deepEqual(restored.questions[1].choices.map(option => option.label.contents), [0, 1, 2])
  const layout = shuffleCards(restored.seed, ['blue', 'red', 'white', 'white', 'white'])
  choose(restored, 'ResearchClues', 1)
  assert.equal(restored.sheetClues, 3)
  assert.equal(restored.investigators['agnes-baker'].clues, 2)
  const ritual = restored.codex.find(entry => entry.number === 4)
  assert.equal(ritual.flipped, true)
  assert.ok(restored.codex.some(entry => entry.number === 3))
  assert.equal(restored.seed, layout.seed)
  const locations = ['arkham-advertiser', 'black-cave', 'independence-square', 'unvisited-isle', 'velmas-diner']
  assert.deepEqual(locations.map(id => restored.board.spaces[id].markers), layout.cards.map(color => [{ color, faceUp: false }]))
})

function addCodexFixture(game, number, flipped, tokens = {}) {
  const card = game.nextCardId++
  game.cards[card] = 'archive-' + number
  game.codex.push({ number, card, flipped, tokens })
}

function anomalyEncounter(number, doom, elsewhere = {}) {
  const { game } = actionFixture([])
  game.monsters = {}
  game.cup = ['BlankToken', 'BlankToken']
  const neighborhood = game.board.neighborhoods.northside
  neighborhood.anomaly = true
  for (const id of neighborhood.spaces) game.board.spaces[id].doom = elsewhere[id] ?? 0
  game.board.spaces['train-station'].doom = doom
  const code = 'temporal-fissure-' + String(number).padStart(2, '0')
  const card = game.scenarioAnomalies.deck.find(id => game.cards[id] === code)
  assert.ok(card)
  game.scenarioAnomalies.deck = [card, ...game.scenarioAnomalies.deck.filter(id => id !== card)]
  choose(game, 'EndTurn')
  assert.equal(game.encounter.deck.tag, 'AnomalyDeck')
  return game
}

test('Temporal Fissure uses a local doom band, saves its neighborhood choice and returns to the bottom', () => {
  let game = anomalyEncounter(1, 1, { 'arkham-advertiser': 1 })
  const card = game.encounter.card
  const deck = [...game.scenarioAnomalies.deck]
  assert.deepEqual(game.encounter.section, [0, 3])
  assert.equal(game.activeCard, card)
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'RemoveEncounterDoom', 'arkham-advertiser')
  assert.equal(game.investigators['agnes-baker'].money, 1)
  assert.equal(game.board.spaces['arkham-advertiser'].doom, 0)
  assert.equal(game.board.spaces['train-station'].doom, 1)
  assert.equal(game.activeCard, card)
  choose(game, 'FinishEncounter')
  assert.deepEqual(game.scenarioAnomalies.deck, [...deck, card])
  assert.equal(game.phase, 'MythosPhase')
})

test('Temporal Fissure can remove the final doom after resolving harm in the same branch', () => {
  const game = anomalyEncounter(2, 2)
  assert.deepEqual(game.encounter.section, [1, 3])
  choose(game, 'ResolveEncounter')
  const investigator = game.investigators['agnes-baker']
  assert.equal(investigator.damage, 2)
  assert.equal(investigator.remnants, 1)
  assert.equal(game.board.spaces['train-station'].doom, 0)
  assert.equal(game.board.neighborhoods.northside.anomaly, false)
  choose(game, 'FinishEncounter')
})

test('a two-doom Temporal Fissure can trade delay for removing doom', () => {
  const game = anomalyEncounter(8, 2)
  assert.deepEqual(game.encounter.section, [2, 3])
  choose(game, 'ResolveEncounter')
  choose(game, 'ChooseEncounterEffect')
  assert.equal(game.investigators['agnes-baker'].delayed, true)
  assert.equal(game.investigators['agnes-baker'].remnants, 1)
  assert.equal(game.board.spaces['train-station'].doom, 0)
  choose(game, 'FinishEncounter')
})

test('revealing the blue ritual marker spawns cultists from the bottom and cleans up after both discoveries', () => {
  let expected
  const { game } = actionFixture([], state => {
    addCodexFixture(state, 4, true, { red: 1 })
    state.board.spaces['train-station'].markers = [{ color: 'blue', faceUp: false }]
    state.board.spaces['black-cave'].markers = [{ color: 'white', faceUp: false }]
    state.board.spaces['velmas-diner'].markers = [{ color: 'red', faceUp: true }]
    const [priest, stalker, servant, watcher] = ['high-priest', 'hooded-stalker', 'abyssal-servant', 'eyeless-watcher']
      .map(code => state.monsterDeck.find(id => state.cards[id] === code))
    state.monsterDeck = [watcher, priest, servant, stalker]
    expected = { priest, stalker, servant, watcher }
  })
  choose(game, 'RevealRitualMarker')
  assert.ok(game.codex.some(card => card.number === 6 && !card.flipped))
  assert.ok(!game.codex.some(card => card.number === 4))
  assert.deepEqual(game.monsterDeck, [expected.servant, expected.watcher])
  for (const card of [expected.priest, expected.stalker]) {
    assert.equal(game.monsters[card].space, 'train-station')
    assert.equal(game.monsters[card].state.tag, 'Engaged')
  }
  assert.deepEqual(game.board.spaces['black-cave'].markers, [])
  assert.deepEqual(game.board.spaces['train-station'].markers, [{ color: 'blue', faceUp: true }])
  assert.deepEqual(game.board.spaces['velmas-diner'].markers, [{ color: 'red', faceUp: true }])
})

test('the red barrier expels the investigator and prevents moving back in', () => {
  const { game } = actionFixture([], state => {
    addCodexFixture(state, 4, true)
    state.board.spaces['train-station'].markers = [{ color: 'red', faceUp: false }]
  })
  choose(game, 'RevealRitualMarker')
  assert.ok(game.codex.some(card => card.number === 7 && !card.flipped))
  const restored = JSON.parse(JSON.stringify(game))
  choose(restored, 'LeaveEpicenter')
  assert.notEqual(restored.investigators['agnes-baker'].space, 'train-station')
  choose(restored, 'Move')
  assert.ok(!restored.questions[1].choices.some(option => option.label.contents === 'train-station'))
})

test('stopping the ritual flips the barrier and the ensuing protective ward wins the game', () => {
  const { game } = actionFixture([], state => {
    addCodexFixture(state, 6, false)
    addCodexFixture(state, 7, false)
    state.monsters = {}
    state.sheetClues = 8
    const space = 'train-station'
    const epicenter = Object.keys(state.board.borders[space])[0]
    state.board.spaces[space].markers = [{ color: 'blue', faceUp: true }]
    state.board.spaces[epicenter].markers = [{ color: 'red', faceUp: true }]
  })
  choose(game, 'StopRitual')
  assert.equal(game.sheetClues, 3)
  assert.equal(game.board.spaces['train-station'].markers.length, 0)
  assert.ok(game.codex.some(card => card.number === 7 && card.flipped))
  // Evading every engaged monster can leave three actions in the same turn.
  game.investigators['agnes-baker'].bonusActions = 1
  choose(game, 'Move')
  const epicenter = Object.keys(game.board.borders['train-station'])[0]
  choose(game, 'MoveInvestigator', epicenter)
  choose(game, 'FinishMove')
  choose(game, 'ErectProtectiveWard')
  assert.equal(azathothView(game).game.status, 'Won')
  assert.equal(game.sheetClues, 0)
  assert.ok(game.codex.some(card => card.number === 5 && card.flipped))
  assert.deepEqual(game.questions, {})
  assert.deepEqual(game.queue, [])
})

test('two acknowledged blank draws return the empty cup’s tokens and start a new round', () => {
  let game = startMythos('BlankToken')
  const investigator = game.investigators['agnes-baker']
  investigator.delayed = true
  investigator.performed = ['GatherResources']
  investigator.actionsTaken = 2
  assert.deepEqual(game.drawnTokens, ['BlankToken'])
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ResolveMythosToken')
  assert.equal(game.activeToken, 'BlankToken')
  assert.deepEqual(game.drawnTokens, ['BlankToken'])
  choose(game, 'ResolveMythosToken')
  assert.equal(game.phase, 'ActionPhase')
  assert.equal(game.round, 2)
  assert.equal(game.activeToken, null)
  assert.equal(game.investigators['agnes-baker'].actionsTaken, 0)
  assert.deepEqual(game.investigators['agnes-baker'].performed, [])
  choose(game, 'StandUp')
  assert.equal(game.investigators['agnes-baker'].delayed, false)
  assert.equal(game.investigators['agnes-baker'].actionsTaken, 1)
})

test('Spawn Clue finishes the event acknowledgement before drawing the next token', () => {
  const game = startMythos('SpawnClueToken')
  const nextCard = game.scenarioEvents.deck[0]
  const neighborhood = azathothEvents[game.cards[nextCard]].neighborhood
  const before = game.board.neighborhoods[neighborhood].clues
  choose(game, 'ResolveMythosToken')
  assert.equal(game.activeToken, null)
  assert.equal(game.activeCard, nextCard)
  assert.equal(game.board.neighborhoods[neighborhood].clues, before + 1)
  assert.ok(game.scenarioEvents.neighborhoods[neighborhood].slice(0, 3).includes(nextCard))
  choose(game, 'ClearActiveCard')
  assert.equal(game.activeCard, null)
  assert.equal(game.activeToken, 'SpawnClueToken')
})

test('Spread Doom flips Déjà Vu, archives it after acknowledgement, and preserves the second draw', () => {
  let game = startMythos('SpreadDoomToken')
  const card = game.scenarioEvents.deck.at(-1)
  const { doomSpace, neighborhood } = azathothEvents[game.cards[card]]
  game.board.neighborhoods[neighborhood].anomaly = true
  game.sheetDoom = 2
  game.cup = ['BlankToken']
  const dejaVu = game.codex.find(entry => entry.number === 3).card
  const cultist = game.monsterDeck.find(id => game.cards[id] === 'high-priest')
  const watcher = game.monsterDeck.find(id => game.cards[id] === 'eyeless-watcher')
  game.monsterDeck = [cultist, watcher]
  const before = game.board.spaces[doomSpace].doom
  choose(game, 'ResolveMythosToken')
  assert.equal(game.scenarioEvents.discard[0], card)
  assert.equal(game.board.spaces[doomSpace].doom, before)
  assert.equal(game.sheetDoom, 3)
  assert.equal(game.status, 'InProgress')
  assert.ok(game.codex.some(entry => entry.number === 3 && entry.flipped))
  if (game.questions[1].choices[0].messages[0].tag === 'PlaceMonster') {
    game = JSON.parse(JSON.stringify(game))
    choose(game, 'PlaceMonster')
  }
  assert.equal(game.board.spaces[game.monsters[cultist].space].kind.tag, 'StreetSpace')
  assert.deepEqual(game.monsterDeck, [watcher])
  assert.ok(game.codex.some(entry => entry.number === 5 && !entry.flipped))
  assert.ok(game.queue.some(command => command.tag === 'DrawMythosToken'))
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ArchiveDejaVu')
  assert.ok(!game.codex.some(entry => entry.number === 3))
  assert.equal(azathothView(game).game.decks.archive[0], dejaVu)
  assert.equal(game.activeToken, 'BlankToken')
})

test('an older save paused at Déjà Vu continues without placing doom twice', () => {
  const game = startMythos('BlankToken')
  game.questions = {}
  game.activeToken = null
  game.cup = ['BlankToken']
  game.sheetDoom = 3
  game.status = 'Preview complete'
  game.pendingMythos = 'The Déjà Vu codex threshold has been reached. Its resolution is pending migration.'
  game.monsterDeck = []
  resumeActionPreview(game)
  choose(game, 'FlipDejaVu')
  choose(game, 'ArchiveDejaVu')
  assert.equal(game.sheetDoom, 3)
  assert.equal(game.pendingMythos, undefined)
  assert.ok(game.codex.some(entry => entry.number === 5))
  assert.equal(game.activeToken, 'BlankToken')
})

function startAwakening() {
  const game = startMythos('ReadHeadlineToken')
  game.codex = game.codex.filter(entry => entry.number !== 3)
  addCodexFixture(game, 5, false)
  addCodexFixture(game, 4, true)
  addCodexFixture(game, 6, false)
  addCodexFixture(game, 7, false)
  game.board.spaces['black-cave'].markers = [{ color: 'white', faceUp: false }]
  game.sheetDoom = 6
  game.coreDrawPiles.headline = []
  game.cup = ['BlankToken']
  choose(game, 'ResolveMythosToken')
  return game
}

test('seven doom awakens Azathoth and the Elder Sign action can win in The Future', () => {
  let game = startAwakening()
  assert.equal(game.sheetDoom, 7)
  assert.deepEqual(game.cup, ['BlankToken', 'SpreadDoomToken', 'GateBurstToken'])
  assert.deepEqual(game.board.spaces['train-station'].markers, [{ color: 'red', faceUp: true }])
  assert.deepEqual(game.board.spaces['black-cave'].markers, [])
  assert.equal(game.board.spaces['the-future'], undefined)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ArchiveCodex')
  game.cup = ['BlankToken']
  choose(game, 'AddFuture')
  assert.deepEqual(game.codex.map(entry => entry.number), [2, 8, 9])
  assert.equal(game.board.spaces['the-future'].kind.tag, 'SpecialSpace')
  assert.equal(game.board.borders['the-future'], undefined)
  game.investigators['agnes-baker'].space = 'train-station'
  game.sheetClues = 1
  game.codex.find(entry => entry.number === 8).tokens.clues = 4
  choose(game, 'ResolveMythosToken')
  choose(game, 'MoveToFuture')
  assert.equal(game.investigators['agnes-baker'].space, 'the-future')
  choose(game, 'PrepareElderSign')
  assert.equal(game.test.skill, 'Lore')
  assert.equal(game.test.modifier, -2)
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.sheetClues, 0)
  assert.equal(game.codex.find(entry => entry.number === 8).tokens.clues, 5)
  assert.ok(game.codex.find(entry => entry.number === 9).flipped)
  assert.equal(game.status, 'Won')
  assert.deepEqual(game.queue, [])
})

test('The Future encounter deals horror and thirteen doom ends play with Blind Chaos', () => {
  const game = startAwakening()
  choose(game, 'ArchiveCodex')
  game.cup = ['BlankToken']
  choose(game, 'AddFuture')
  game.cup = ['ReadHeadlineToken']
  const investigator = game.investigators['agnes-baker']
  investigator.space = 'the-future'
  game.monsters = {}
  choose(game, 'ResolveMythosToken')
  choose(game, 'EndTurn')
  assert.equal(investigator.horror, 2)
  assert.equal(game.phase, 'MythosPhase')
  assert.equal(game.activeToken, 'ReadHeadlineToken')
  game.sheetDoom = 12
  choose(game, 'ResolveMythosToken')
  assert.equal(game.sheetDoom, 13)
  assert.equal(game.status, 'Lost')
  assert.deepEqual(game.queue, [])
  assert.deepEqual(azathothView(game).game.status, { tag: 'Lost', contents: 'Blind Chaos' })
  assert.ok(game.codex.find(entry => entry.number === 9).flipped)
})

test('Gate Burst shuffles the revealed event with the discard and asks where to place doom', () => {
  const game = startMythos('GateBurstToken')
  const [card, ...rest] = game.scenarioEvents.deck
  const discard = [...game.scenarioEvents.discard]
  const { neighborhood } = azathothEvents[game.cards[card]]
  const location = game.board.neighborhoods[neighborhood]
  for (const space of location.spaces) game.board.spaces[space].doom = 0
  choose(game, 'ResolveMythosToken')
  assert.deepEqual(game.scenarioEvents.deck.slice(0, rest.length), rest)
  assert.deepEqual(new Set(game.scenarioEvents.deck.slice(rest.length)), new Set([card, ...discard]))
  assert.deepEqual(game.scenarioEvents.discard, [])
  assert.equal(game.activeCard, card)
  choose(game, 'PlaceInitialDoom', location.spaces[1])
  choose(game, 'PlaceInitialDoom', location.spaces[0])
  assert.ok(location.spaces.every(space => game.board.spaces[space].doom === 1))
  assert.equal(game.activeToken, 'GateBurstToken')
})

test('a previously paused Dark Pact headline resumes its saved draw', () => {
  const game = startMythos('ReadHeadlineToken')
  const card = putHeadlineOnTop(game, 'we-have-no-one-to-blame-but-ourselves')
  game.coreDrawPiles.headline.shift()
  const after = [...game.coreDrawPiles.headline]
  game.status = 'Preview complete'
  game.questions = {}
  game.activeToken = null
  game.activeCard = card
  game.headline = { card, asked: false }
  game.pendingMythos = 'headline:we-have-no-one-to-blame-but-ourselves'
  resumeActionPreview(game)
  choose(game, 'ResumeRevealedHeadline')
  choose(game, 'ChooseEncounterEffect', 'Gain a DARK PACT')
  const assets = game.investigators['agnes-baker'].assets
  const pact = assets.find(id => game.cards[id].startsWith('dark-pact-'))
  assert.ok(pact)
  assert.ok(!game.returnedAssets.conditions.includes(pact))
  assert.deepEqual(game.coreDrawPiles.headline, after)
  assert.deepEqual(game.headlineDiscard, [card])
  assert.equal(game.activeToken, 'ReadHeadlineToken')
})

function holdPact(game, code) {
  const investigator = game.investigators['agnes-baker']
  const card = game.returnedAssets.conditions.find(id => game.cards[id] === code)
  assert.ok(card)
  game.returnedAssets.conditions = game.returnedAssets.conditions.filter(id => id !== card)
  investigator.assets.push(card)
  game.assets[card] = { card, owner: investigator.id, damage: 0, horror: 0, flipped: false }
  return card
}

function triggerPact(game, card) {
  choose(game, 'ResolveMythosToken')
  let seed = 0
  while (drawInt(String(seed), 1, 6).value !== 1) seed++
  game.seed = String(seed)
  choose(game, 'ResolveReckoning', { tag: 'SourceCard', contents: card })
}

test('Forbidden Knowledge saves a source choice, discards both clues and returns the pact to its pile', () => {
  let game = startMythos('ReckoningToken')
  const card = holdPact(game, 'dark-pact-forbidden-knowledge')
  game.sheetClues = 1
  game.investigators['agnes-baker'].clues = 1
  triggerPact(game, card)
  assert.equal(game.assets[card].flipped, true)
  assert.equal(game.questions[1].prompt, 'Discard a clue')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'PactDiscardClue', 'Scenario sheet')
  assert.equal(game.sheetClues, 0)
  assert.equal(game.investigators['agnes-baker'].clues, 0)
  assert.equal(game.sheetDoom, 0)
  assert.equal(game.assets[card], undefined)
  assert.equal(game.returnedAssets.conditions[0], card)
})

test('Dark Destiny resolves all six extra draws before discarding its pact', () => {
  const game = startMythos('ReckoningToken')
  const card = holdPact(game, 'dark-pact-dark-destiny')
  game.cup = Array(8).fill('BlankToken')
  triggerPact(game, card)
  for (let index = 0; index < 6; index++) {
    assert.equal(game.activeToken, 'BlankToken')
    assert.equal(game.assets[card].flipped, true)
    choose(game, 'ResolveMythosToken')
  }
  assert.equal(game.assets[card], undefined)
  assert.equal(game.drawnTokens.length, 7)
  assert.equal(game.questions[1].prompt, 'Choose the next reckoning to resolve')
})

test('all 32 Core Set headlines have a solo effect mapping', () => {
  const headlines = Object.entries(coreDrawCards).filter(([, card]) => card.deck === 'headline')
  assert.equal(headlines.length, 32)
  for (const [code] of headlines) {
    assert.ok(headlineEffects(code, { doom: 0, neighborhoodMonsters: 0, neighborhoodClues: 0, clues: 0, items: [], spellCount: 0 }), code)
  }
})

function putHeadlineOnTop(game, code) {
  const card = Number(Object.keys(game.cards).find(id => game.cards[id] === code))
  assert.ok(card, code)
  game.coreDrawPiles.headline = [card, ...game.coreDrawPiles.headline.filter(id => id !== card)]
  return card
}

test('a headline applies its effect, waits for acknowledgement, and discards before the next draw', () => {
  const game = startMythos('ReadHeadlineToken')
  const card = putHeadlineOnTop(game, 'asylum-overflowing')
  const investigator = game.investigators['agnes-baker']
  game.board.spaces[investigator.space].doom = 2
  choose(game, 'ResolveMythosToken')
  assert.equal(investigator.horror, 2)
  assert.equal(game.activeCard, card)
  assert.equal(game.questions[1].prompt, 'Headline read')
  choose(game, 'FinishHeadline')
  assert.equal(game.activeCard, null)
  assert.equal(game.activeToken, 'ReadHeadlineToken')
  assert.deepEqual(azathothView(game).game.decks.headlineDiscard, [card])
})

test('a graded headline can resume a test and resolve the three-success branch', () => {
  let game = startMythos('ReadHeadlineToken')
  const card = putHeadlineOnTop(game, 'church-leaders-bless-city')
  const monsterDeck = [...game.monsterDeck]
  choose(game, 'ResolveMythosToken')
  assert.equal(game.activeCard, card)
  assert.equal(game.test.kind.tag, 'OtherTest')
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 6 })
  choose(game, 'FinishEncounterTest')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ContinueEncounterTest')
  const investigator = game.investigators['agnes-baker']
  assert.ok(investigator.assets.some(id => game.cards[id] === 'blessed' && !game.assets[id].flipped))
  assert.deepEqual(game.monsterDeck, monsterDeck)
  assert.deepEqual(game.headlineDiscard, [card])
  assert.equal(game.activeToken, 'ReadHeadlineToken')
})

test('an empty headline deck places doom on the scenario sheet', () => {
  const game = startMythos('ReadHeadlineToken')
  game.coreDrawPiles.headline = []
  const before = game.sheetDoom
  choose(game, 'ResolveMythosToken')
  assert.equal(game.sheetDoom, before + 1)
  assert.equal(game.headline, undefined)
})

test('Big City Burglars Busted discards only the named item before asking about the next one', () => {
  const game = startMythos('ReadHeadlineToken')
  const headline = putHeadlineOnTop(game, 'big-city-burglars-busted')
  const investigator = game.investigators['agnes-baker']
  const first = investigator.assets.find(card => game.cards[card] === 'heirloom-of-hyperborea')
  const second = holdCard(game, investigator, 'shotgun', game.coreDrawPiles.item.some(id => game.cards[id] === 'shotgun') ? 'item' : 'display')
  choose(game, 'ResolveMythosToken')
  assert.match(game.questions[1].prompt, /Heirloom of Hyperborea/)
  choose(game, 'DiscardHeadlineAsset', ['Discard Heirloom of Hyperborea', [first]])
  assert.equal(game.assets[first], undefined)
  assert.equal(game.assets[second].owner, investigator.id)
  assert.match(game.questions[1].prompt, /Shotgun/)
  choose(game, 'ResolveHeadlineSplit')
  assert.equal(investigator.damage, 1)
  assert.deepEqual(game.headlineDiscard, [headline])
})

test('a previously revealed Magician headline moves the investigator without drawing another headline', () => {
  const game = startMythos('ReadHeadlineToken')
  const headline = putHeadlineOnTop(game, 'magician-vanishes-rabbit-self')
  game.coreDrawPiles.headline.shift()
  const deck = [...game.coreDrawPiles.headline]
  const investigator = game.investigators['agnes-baker']
  const oldSpace = investigator.space
  const card = putMonsterOnBottom(game, 'robed-figure')
  game.monsterDeck.pop()
  game.monsters[card] = { card, space: oldSpace, damage: 0, state: { tag: 'Engaged', contents: [investigator.id] } }
  game.pendingMythos = 'headline:magician-vanishes-rabbit-self'
  game.status = 'Preview complete'
  game.questions = {}
  game.activeToken = null
  game.activeCard = headline
  game.headline = { card: headline, asked: false }
  resumeActionPreview(game)
  choose(game, 'ResumeRevealedHeadline')
  assert.equal(investigator.space, azathothView(game).unstable[0])
  assert.equal(game.monsters[card].space, oldSpace)
  assert.equal(game.monsters[card].state.tag, 'Ready')
  assert.deepEqual(game.coreDrawPiles.headline, deck)
  assert.deepEqual(game.headlineDiscard, [headline])
})

test('Wild Animal Attacks assigns the remaining monster health as harm before defeating it', () => {
  let game = startMythos('ReadHeadlineToken')
  const headline = putHeadlineOnTop(game, 'wild-animal-attacks-spike')
  const card = putMonsterOnBottom(game, 'abyssal-servant')
  game.monsterDeck.pop()
  game.monsters[card] = { card, space: 'train-station', damage: 2, state: { tag: 'Ready' } }
  const investigator = game.investigators['agnes-baker']
  const ally = holdCard(game, investigator, 'sachiko-higa', 'ally')
  choose(game, 'ResolveMythosToken')
  assert.equal(game.questions[1].prompt, 'Assign 2 damage')
  choose(game, 'AssignHarm', ally)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ContinueHarm', 1)
  assert.equal(game.assets[ally].damage, 1)
  assert.equal(game.investigators['agnes-baker'].damage, 1)
  assert.equal(game.monsters[card], undefined)
  assert.equal(game.monsterDeck[0], card)
  assert.deepEqual(game.headlineDiscard, [headline])
})

test('scenario Reckoning places Cultist doom in an adjacent location when on a street', () => {
  const game = startMythos('ReckoningToken')
  const cultist = Number(Object.keys(game.cards).find(id => game.cards[id] === 'robed-figure'))
  game.monsters[cultist] = { card: cultist, space: 'northside--downtown', state: { tag: 'Ready' }, damage: 0 }
  const destination = 'train-station'
  const before = game.board.spaces[destination].doom
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveReckoning', { tag: 'SourceScenario' })
  assert.equal(game.questions[1].prompt, 'Choose the neighborhood space for the doom')
  choose(game, 'PlaceInitialDoom', destination)
  assert.equal(game.board.spaces[destination].doom, before + 1)
  assert.equal(game.board.spaces['northside--downtown'].doom, 0)
  assert.equal(game.activeToken, 'ReckoningToken')
})

test('reading a rumor installs it in the codex and replaces the previous rumor', () => {
  const game = startMythos('ReadHeadlineToken')
  const old = putHeadlineOnTop(game, 'rogue-comet-approaches')
  game.coreDrawPiles.headline.shift()
  game.rumor = { card: old, doom: 2 }
  const replacement = putHeadlineOnTop(game, 'truckers-strike-leads-to-shortages')
  choose(game, 'ResolveMythosToken')
  assert.equal(game.questions[1].prompt, 'Headline read')
  choose(game, 'FinishHeadline')
  assert.deepEqual(game.rumor, { card: replacement, doom: 0 })
  assert.deepEqual(game.headlineDiscard, [old])
  assert.equal(game.activeToken, 'ReadHeadlineToken')
})

function activeRumor(game, code, doom = 0) {
  const card = putHeadlineOnTop(game, code)
  game.coreDrawPiles.headline.shift()
  game.rumor = { card, doom }
  return card
}

test('a Full Moon reckoning can precede the scenario, assign horror, and be discarded for a clue', () => {
  let game = startMythos('ReckoningToken')
  const rumor = activeRumor(game, 'full-moon-linked-to-aberrant-behavior')
  game.investigators['agnes-baker'].clues = 1
  choose(game, 'ResolveMythosToken')
  assert.equal(game.questions[1].choices.length, 2)
  choose(game, 'ResolveReckoning', { tag: 'SourceHeadline', contents: rumor })
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.investigators['agnes-baker'].horror, 2)
  choose(game, 'PayToDiscardRumor')
  assert.equal(game.investigators['agnes-baker'].clues, 0)
  assert.equal(game.rumor, undefined)
  assert.deepEqual(game.headlineDiscard, [rumor])
  choose(game, 'ResolveReckoning', { tag: 'SourceScenario' })
  assert.equal(game.activeToken, 'ReckoningToken')
})

test('Astronomers places doom after a failed Will test and keeps the rumor when no clue can be paid', () => {
  const game = startMythos('ReckoningToken')
  const rumor = activeRumor(game, 'astronomers-chuffed-as-stars-align')
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveReckoning', { tag: 'SourceHeadline', contents: rumor })
  choose(game, 'RollEncounterTest')
  game.test.dice.forEach(die => { die.value = 1 })
  choose(game, 'FinishEncounterTest')
  choose(game, 'ContinueEncounterTest')
  assert.equal(game.questions[1].prompt, 'Choose the neighborhood space for the doom')
  const space = game.questions[1].choices[0].label.contents
  const before = game.board.spaces[space].doom
  choose(game, 'PlaceInitialDoom', space)
  assert.equal(game.board.spaces[space].doom, before + 1)
  assert.deepEqual(game.rumor, { card: rumor, doom: 0 })
  assert.equal(game.questions[1].prompt, 'Choose the next reckoning to resolve')
})

test('the Comet’s third doom resolves the whole Gate Burst before discarding the rumor', () => {
  const game = startMythos('ReckoningToken')
  const rumor = activeRumor(game, 'rogue-comet-approaches', 2)
  const event = game.scenarioEvents.deck[0]
  const location = game.board.neighborhoods[azathothEvents[game.cards[event]].neighborhood]
  for (const space of location.spaces) game.board.spaces[space].doom = 0
  choose(game, 'ResolveMythosToken')
  choose(game, 'ResolveReckoning', { tag: 'SourceHeadline', contents: rumor })
  assert.deepEqual(game.rumor, { card: rumor, doom: 3 })
  assert.equal(game.activeCard, event)
  choose(game, 'PlaceInitialDoom', location.spaces[0])
  assert.ok(game.rumor)
  choose(game, 'PlaceInitialDoom', location.spaces[1])
  assert.ok(location.spaces.every(space => game.board.spaces[space].doom === 1))
  assert.equal(game.rumor, undefined)
  assert.deepEqual(game.headlineDiscard, [rumor])
  assert.equal(game.questions[1].prompt, 'Choose the next reckoning to resolve')
})

test('Truckers’ Strike raises the value before halving it or can be ignored on an Influence success', () => {
  for (const ignore of [false, true]) {
    const game = eventEncounter('aoa-event-13', 'curiositie-shoppe', 'agnes-baker', undefined, false)
    activeRumor(game, 'truckers-strike-leads-to-shortages')
    const piles = game.coreDrawPiles
    const curio = Number(Object.keys(game.cards).find(id => game.cards[id] === 'secret-page'))
    const remaining = [...piles.display, ...piles.item].filter(id => id !== curio)
    piles.display = [curio, ...remaining.slice(0, 4)]
    piles.item = remaining.slice(4)
    choose(game, 'ResolveEncounter')
    choose(game, 'ChooseEncounterEffect', ignore ? 'Test influence −1 to ignore it this round' : 'Buy at the raised prices')
    if (ignore) {
      choose(game, 'RollEncounterTest')
      assert.equal(game.test.dice.length, 1)
      game.test.dice[0].value = 6
      choose(game, 'FinishEncounterTest')
      choose(game, 'ContinueEncounterTest')
      assert.equal(game.rumorIgnored, true)
    }
    choose(game, 'BuyDisplayCard', curio)
    assert.equal(game.investigators['agnes-baker'].money, ignore ? 1 : 0)
  }
})

function putMonsterOnBottom(game, code) {
  const card = game.monsterDeck.find(id => game.cards[id] === code)
  assert.ok(card)
  game.monsterDeck = [...game.monsterDeck.filter(id => id !== card), card]
  return card
}

test('Spawn Monster removes the bottom card and serializes a tied maximum-doom location choice', () => {
  let game = startMythos('SpawnMonsterToken')
  const card = putMonsterOnBottom(game, 'high-priest')
  const original = game.monsterDeck.slice(0, -1)
  const locations = ['independence-square', 'black-cave']
  for (const [space, state] of Object.entries(game.board.spaces)) state.doom = locations.includes(space) ? 2 : 0
  choose(game, 'ResolveMythosToken')
  assert.equal(game.questions[1].prompt, 'Choose where the monster spawns')
  assert.deepEqual(game.questions[1].choices.map(option => option.label.contents), [...locations].sort())
  assert.deepEqual(game.monsterDeck, original)
  assert.equal(game.monsters[card], undefined)
  game = JSON.parse(JSON.stringify(game))
  choose(game, 'PlaceMonster', 'black-cave')
  assert.deepEqual(game.monsters[card].state, { tag: 'Ready' })
  assert.equal(game.monsters[card].space, 'black-cave')
  assert.equal(game.activeToken, 'SpawnMonsterToken')
})

test('an old unhandled spawn can now place an Eyeless Watcher at the unstable space', () => {
  const game = startMythos('SpawnMonsterToken')
  const card = putMonsterOnBottom(game, 'eyeless-watcher')
  const unstable = azathothView(game).unstable[0]
  game.investigators['agnes-baker'].space = unstable
  game.status = 'Preview complete'
  game.pendingMythos = 'SpawnMonsterToken'
  game.activeToken = null
  game.questions = {}
  resumeActionPreview(game)
  choose(game, 'ResolveMythosToken')
  assert.equal(game.pendingMythos, undefined)
  assert.deepEqual(game.monsters[card].state, { tag: 'Engaged', contents: ['agnes-baker'] })
  assert.equal(game.monsters[card].space, unstable)
  assert.ok(!game.monsterDeck.includes(card))
})

test('an Elusive Ritualist stays ready on arrival at the nearest street', () => {
  const game = startMythos('SpawnMonsterToken')
  const card = putMonsterOnBottom(game, 'occult-ritualist')
  const space = game.investigators['agnes-baker'].space
  choose(game, 'ResolveMythosToken')
  assert.equal(game.monsters[card].space, space)
  assert.equal(game.monsters[card].state.tag, 'Ready')
})

test('a Hunter uses printed movement and attack values in the next monster phase', () => {
  const game = newAzathothGame(1, '0')
  choose(game, 'SelectInvestigator', 'agnes-baker')
  choose(game, 'GainStartingPossession')
  for (let i = 0; i < 3; i++) choose(game, 'ClearActiveCard')
  const card = game.monsterDeck.find(id => game.cards[id] === 'abyssal-servant')
  game.monsterDeck = game.monsterDeck.filter(id => id !== card)
  game.monsters = { [card]: { card, space: 'arkham-advertiser', state: { tag: 'Ready' }, damage: 0 } }
  choose(game, 'EndTurn')
  choose(game, 'ActivateMonster')
  assert.equal(game.monsters[card].space, 'train-station')
  assert.equal(game.monsters[card].state.tag, 'Engaged')
  const investigator = game.investigators['agnes-baker']
  assert.equal(investigator.damage, 1)
  assert.equal(investigator.horror, 2)
  assert.equal(game.phase, 'MythosPhase')
})
