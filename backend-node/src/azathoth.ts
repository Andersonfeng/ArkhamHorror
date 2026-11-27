import { randomInt } from 'node:crypto'
import { azathothBoard, printedDoomSpaces } from './azathoth-board.ts'
import { temporalFissure } from './azathoth-anomalies.ts'
import { azathothEvents, type EventCode } from './azathoth-events.ts'
import { azathothMonsters, monsterDefinition, type AzathothMonsterCode } from './azathoth-monsters.ts'
import { coreDrawCards, type CoreDrawCode } from './core-draw-cards.ts'
import { closestSpaces, shortestSteps } from './board-path.ts'
import {
  downtownEncounterRules, easttownEncounterRules, encounterSpecials, eventEncounterRules, merchantDistrictEncounterRules,
  northsideEncounterRules, rivertownEncounterRules, streetEncounterRules,
  type EncounterCost, type EncounterEffect, type EncounterSpecial, type Skill,
} from './encounters.ts'
import { drawInt, shuffleCards } from './game-random.ts'
import { submitChoice } from './game-queue.ts'
import { drawBottom, drawTop, shuffleIntoTopTwo } from './game-deck.ts'
import { investigatorDefs } from './investigators.ts'
import { headlineEffects, rumorReckoning } from './headlines.ts'
import { darkPacts, isDarkPact, type DarkPactCode } from './dark-pacts.ts'

export const azathothCode = 'approach-of-azathoth'
export const azathothPreview = 'TypeScript preview · Core Set solo Standard'

const starting = {
  'agnes-baker': ['heirloom-of-hyperborea', 'storm-of-spirits', 'flesh-ward'],
  'daniela-reyes': ['gabriel', 'ace-of-swords', 'wrench'],
  'tommy-muldoon': ['becky', 'handcuffs', 'motorcycle'],
  'jenny-barnes': ['search-for-izzie', 'dressed-to-the-nines', 'jennys-twin-45s'],
  'michael-mcglen': ['chicago-typewriter', 'obannion-member', 'ol-boiler'],
  'rex-murphy': ['search-for-the-truth', 'it-all-comes-together', 'overcome-all-odds'],
  'minh-thi-phan': ['king-in-yellow', 'analytical-mind', 'synergy'],
} as const

const cards = {
  'heirloom-of-hyperborea': ['Heirloom of Hyperborea', 'starting/heirloom-of-hyperborea'],
  'storm-of-spirits': ['Storm of Spirits', 'starting/storm-of-spirits'],
  'flesh-ward': ['Flesh Ward', 'spells/flesh-ward'],
  gabriel: ['Gabriel', 'starting/gabriel'],
  'ace-of-swords': ['Ace of Swords', 'starting/ace-of-swords'],
  wrench: ['Wrench', 'starting/wrench'],
  becky: ['Becky', 'starting/becky'],
  handcuffs: ['Handcuffs', 'starting/handcuffs'],
  motorcycle: ['Motorcycle', 'starting/motorcycle'],
  'search-for-izzie': ['Search for Izzie', 'starting/search-for-izzie'],
  'dressed-to-the-nines': ['Dressed to the Nines', 'starting/dressed-to-the-nines'],
  'jennys-twin-45s': ["Jenny's Twin 45s", 'starting/jennys-twin-45s'],
  'chicago-typewriter': ['Chicago Typewriter', 'starting/chicago-typewriter'],
  'obannion-member': ["O'Bannion Member", 'starting/obannion-member'],
  'ol-boiler': ["Ol' Boiler", 'starting/ol-boiler'],
  'search-for-the-truth': ['Search for the Truth', 'starting/search-for-the-truth'],
  'the-tower': ['The Tower', 'starting/the-tower'],
  'it-all-comes-together': ['It All Comes Together', 'starting/it-all-comes-together'],
  'overcome-all-odds': ['Overcome All Odds', 'starting/overcome-all-odds'],
  'king-in-yellow': ['King in Yellow', 'starting/king-in-yellow'],
  'analytical-mind': ['Analytical Mind', 'starting/analytical-mind'],
  synergy: ['Synergy', 'starting/synergy'],
  'archive-2': ['Anomalies', 'archive/002'],
  'archive-3': ['Déjà Vu', 'archive/003'],
  'archive-4': ['Profane Ritual', 'archive/004'],
  'archive-5': ['Time Unstuck', 'archive/005'],
  'archive-6': ['Ritual Site', 'archive/006'],
  'archive-7': ['A Strange Barrier', 'archive/007'],
  'archive-8': ['Azathoth Awakens!', 'archive/008'],
  'archive-9': ['The Future', 'archive/009'],
  blessed: ['Blessed / Cursed', 'conditions/blessed'],
} as const
type StreetCardCode = keyof typeof streetEncounterRules
const streetCodes = Object.keys(streetEncounterRules) as StreetCardCode[]
const neighborhoodDeckRules = { northside: northsideEncounterRules, rivertown: rivertownEncounterRules,
  easttown: easttownEncounterRules, 'merchant-district': merchantDistrictEncounterRules, downtown: downtownEncounterRules }
const neighborhoodRules = { ...northsideEncounterRules, ...rivertownEncounterRules, ...easttownEncounterRules,
  ...merchantDistrictEncounterRules, ...downtownEncounterRules }
type NeighborhoodCardCode = keyof typeof neighborhoodRules
type CardCode = keyof typeof cards | EventCode | AzathothMonsterCode | CoreDrawCode | DarkPactCode
  | StreetCardCode | NeighborhoodCardCode | EncounterSpecial
type AnomalyCode = `temporal-fissure-${string}`
const anomalyCodes = Array.from({ length: 12 }, (_, index): AnomalyCode =>
  `temporal-fissure-${String(index + 1).padStart(2, '0')}`,
)
type InvestigatorId = keyof typeof starting
const skills: Skill[] = ['Lore', 'Influence', 'Observation', 'Strength', 'Will']
type Action = 'GatherResources' | 'Focus' | 'Move' | 'Attack' | 'Evade' | 'Ward' | 'Research'
  | 'RevealRitualMarker' | 'StopRitual' | 'ErectProtectiveWard' | 'MoveToFuture' | 'PrepareElderSign'
  | 'OpenLuggage' | 'TrustFund' | 'UseFirstAidKit' | 'UseGrimmsFairyTales' | 'CastHealingWords'
interface MoveState {
  investigator: InvestigatorId
  remaining: number
  paidSteps: number
  maxPaidSteps: number
  voluntary: boolean
  ignoringMonsters: boolean
}
type RerollCost = { kind: 'focus'; skill: Skill } | { kind: 'clue' } | { kind: 'free'; card: number }
type SpecialRerollSource = 'daniel-chesterfield' | 'ace-of-rods' | 'dressed-to-the-nines' | 'search-for-izzie' | 'all-around-you'
type CastingTest = { kind: 'attack'; monster: number } | { kind: 'evade'; modifier: number } | { kind: 'heal' }
type TestSpell = { card: number; test: CastingTest }
type HarmStat = 'damage' | 'horror'
type ReckoningSource = { tag: 'SourceScenario' } | { tag: 'SourceHeadline' | 'SourceCard'; contents: number }
const mythosLabels: Record<string, string> = {
  SpreadDoomToken: 'Spread doom', SpawnMonsterToken: 'Spawn monster', ReadHeadlineToken: 'Read headline',
  SpawnClueToken: 'Spawn clue', GateBurstToken: 'Gate burst', ReckoningToken: 'Reckoning', BlankToken: 'Blank',
}
interface HarmPlan {
  source: string
  damage: number
  horror: number
  damageTo?: [number, number]
  horrorTo?: [number, number]
  resume: 'monster-attacks' | 'encounter' | 'queue'
  defeatMonster?: number
  attackingMonster?: number
}
type Command =
  | { tag: 'SelectInvestigator'; contents: InvestigatorId }
  | { tag: 'GainStartingPossession'; contents: CardCode }
  | { tag: Action | 'EndTurn' | 'FinishMove' | 'DeclineFocus' }
  | { tag: 'FocusSkill'; contents: Skill }
  | { tag: 'MoveInvestigator'; contents: [MoveState, string] }
  | { tag: 'BeginVehicleMove'; contents: boolean }
  | { tag: 'OfferHandcuffs' | 'ContinueEvade'; contents: number }
  | { tag: 'UseHandcuffs'; contents: [number, number] }
  | { tag: 'SkipHandcuffs' }
  | { tag: 'ActivateMonster' | 'MonsterAttacks'; contents: number }
  | { tag: 'MoveMonsterTo'; contents: [number, string, number] }
  | { tag: 'ContinueToMonsters' }
  | { tag: 'ResolveEncounter' | 'RollEncounterTest' | 'FinishEncounter' | 'TradeRemnant' }
  | { tag: 'DropFocus'; contents: [Skill, Skill] }
  | { tag: 'PlaceAtStartingSpace' | 'BeginActionPhase' }
  | { tag: 'SpawnInitialClue' | 'SpreadInitialDoom' | 'AddInitialCodex' | 'SetupEncounterDecks' }
  | { tag: 'ClearActiveCard'; contents: number }
  | { tag: 'PlaceInitialDoom'; contents: string }
  | { tag: 'SkipEncounterEffect' | 'FinishEncounterTest' | 'ContinueEncounterTest' }
  | { tag: 'ChooseEncounterEffect'; contents: number }
  | { tag: 'SpendForReroll'; contents: RerollCost }
  | { tag: 'RerollDie'; contents: [RerollCost, number] }
  | { tag: 'AceOfSwords'; contents: boolean }
  | { tag: 'FinishBuying'; contents?: number }
  | { tag: 'BuyDisplayCard'; contents: { card: number; price: number } }
  | { tag: 'CycleDisplayCard'; contents: { card: number; remaining: number } }
  | { tag: 'GainEncounterAsset'; contents: number | null }
  | { tag: 'RecoverEncounterTarget'; contents: number | null }
  | { tag: 'AssignHarm'; contents: { plan: HarmPlan; stat: HarmStat; card: number; most: number } }
  | { tag: 'ContinueHarm'; contents: { plan: HarmPlan; stat: HarmStat } }
  | { tag: 'BeginMythosPhase' | 'DrawMythosToken' | 'EndRound' | 'StandUp' }
  | { tag: 'ContinueMonsterAttacks' | 'ResumeAfterDefeat' | 'ReplaceInvestigator' }
  | { tag: 'ResolveMythosToken'; contents: string }
  | { tag: 'PlaceDoomInOrder'; contents: string[] }
  | { tag: 'PlaceMonster'; contents: [number, string, boolean?] }
  | { tag: 'ContinueMonsterActivation' }
  | { tag: 'FinishHeadline' | 'ResumeRevealedHeadline' | 'AdvanceCardEffect' }
  | { tag: 'ChooseReckoning'; contents: ReckoningSource[] }
  | { tag: 'ResolveReckoning'; contents: ReckoningSource }
  | { tag: 'DiscardRumor' | 'PayToDiscardRumor' | 'KeepRumor' }
  | { tag: 'DiscardPact' | 'PactAllianceAttacks' | 'PactAttack'; contents: number }
  | { tag: 'PactSpawn'; contents: string }
  | { tag: 'PactDiscardClue'; contents: { card: number; remaining: number; sheet: boolean } }
  | { tag: 'ResolveHeadlineSplit'; contents: [number, number] }
  | { tag: 'DiscardHeadlineAsset' | 'ChooseWildAnimal'; contents: number }
  | { tag: 'ChooseHeadlineDiscard' }
  | { tag: 'AttackMonster'; contents: number }
  | { tag: 'BeginAttackTest'; contents: [number, 'Strength' | 'Lore'] }
  | { tag: 'ByakheeMove'; contents: boolean }
  | { tag: 'EvadeMonster'; contents: [number, number] }
  | { tag: 'ServantDrag'; contents: [number, string] }
  | { tag: 'ResearchClues'; contents: number }
  | { tag: 'RemoveEncounterDoom'; contents: [string, number] }
  | { tag: 'HomunculusReroll'; contents: [number, boolean] }
  | { tag: 'HomunculusRerollDie'; contents: number }
  | { tag: 'UseStrayCat' | 'UseWhiskey'; contents: number }
  | { tag: 'TestGravedigger' | 'TestServerAtVelmas' | 'FinishGatherResources' }
  | { tag: 'TestMerchantTalent'; contents: 'stevedore' | 'performer' | 'obannion-member' }
  | { tag: 'OutForRevenge' | 'RevengeSanity' | 'RevengeFocus' }
  | { tag: 'UseBoiler'; contents: number }
  | { tag: 'BoilerDamage'; contents: number }
  | { tag: 'DiscardEncounterFocus'; contents: Skill }
  | { tag: 'CloverClubGamble' }
  | { tag: 'UseDanielChesterfield'; contents: number }
  | { tag: 'UseAceOfRods'; contents: [number, Skill] }
  | { tag: 'RerollSpecialDie'; contents: [SpecialRerollSource, number, number] }
  | { tag: 'FinishSpecialReroll'; contents: SpecialRerollSource }
  | { tag: 'UseSearchForIzzie'; contents: number }
  | { tag: 'RerollForIzzie' }
  | { tag: 'OfferRexFocus'; contents: 'test' | 'encounter' }
  | { tag: 'GainRexFocus'; contents: Skill }
  | { tag: 'ToggleTestAsset'; contents: number }
  | { tag: 'CastForTest'; contents: TestSpell }
  | { tag: 'PaySpellCost'; contents: [TestSpell, number, HarmStat] }
  | { tag: 'ResumeTestSpell'; contents: [TestSpell, number] }
  | { tag: 'BeginEvadeTest'; contents: number }
  | { tag: 'HeirloomFocus' }
  | { tag: 'RecoverWithItem'; contents: [HarmStat, number | null, number?] }
  | { tag: 'UseAllAroundYou'; contents: number }
  | { tag: 'KingInYellowResearch'; contents: number }
  | { tag: 'ContinueAfterHarm'; contents: HarmPlan }
  | { tag: 'LeaveEpicenter'; contents: string }
  | { tag: 'ContinueActionTurn' | 'RemoveProfaneRitual' }
  | { tag: 'FlipDejaVu' | 'FinishDejaVu' }
  | { tag: 'ArchiveDejaVu' }
  | { tag: 'AwakenAzathoth' | 'TurnAzathoth' | 'AddFuture' | 'BlindChaos' | 'ResolveFutureEncounter' }
  | { tag: 'RemoveCodex' | 'ArchiveCodex'; contents: number }

type Choice = { label: { tag: string; contents: unknown }; messages: Command[] }
type Question = { prompt: string; choices: Choice[] }

interface Investigator {
  id: InvestigatorId
  player: number
  status: 'Joining' | 'Playing' | 'Defeated' | 'Devoured' | 'Retired'
  space: string | null
  money: number
  damage: number
  horror: number
  clues: number
  remnants: number
  assets: number[]
  focus: Partial<Record<Skill, number>>
  active: boolean
  delayed: boolean
  actionsTaken: number
  bonusActions?: number
  performed: Action[]
  lastAllAroundYouRound?: number
}

export interface AzathothGame {
  scenario: typeof azathothCode
  status: 'InProgress' | 'Preview complete' | 'Won' | 'Lost'
  phase: 'SetupPhase' | 'ActionPhase' | 'MonsterPhase' | 'EncounterPhase' | 'MythosPhase'
  round: number
  seed?: string
  phasesEntered: string[]
  mode: 'StandardMode'
  expansions: string[]
  leader: number
  players: [{ id: number; investigator: InvestigatorId | null }]
  turn: InvestigatorId | null
  questions: Record<string, Question>
  queue?: Command[]
  board: ReturnType<typeof azathothBoard>
  investigators: Partial<Record<InvestigatorId, Investigator>>
  cards: Record<string, CardCode | AnomalyCode>
  assets: Record<string, {
    card: number; owner: InvestigatorId; damage: number; horror: number; flipped: boolean
    attachedTo?: number; usedInRound?: number
  }>
  monsters: Record<string, {
    card: number; space: string; damage: number
    state: { tag: 'Ready' | 'Exhausted' } | { tag: 'Engaged'; contents: InvestigatorId[] }
  }>
  activatedMonsters?: number[]
  attackedMonsters?: number[]
  codex: { number: number; card: number; flipped: boolean; tokens: Record<string, number> }[]
  nextCardId: number
  cup: string[]
  drawnTokens: string[]
  activeToken?: string | null
  mythosStarted?: boolean
  pendingMythos?: string
  headline?: { card: number; asked: boolean; reckoning?: boolean }
  headlineDiscard?: number[]
  rumor?: { card: number; doom: number }
  rumorIgnored?: boolean
  log: string[]
  sheetClues: number
  sheetDoom: number
  dejaVuObjectiveResolved?: boolean
  archivedCodexCards?: number[]
  sheetMarkers: number
  moving: number
  bonusFocus: boolean
  motorcyclePaidStep?: boolean
  remainingPaidMoveSteps?: number
  movingForAction?: boolean
  pendingAfterCast?: boolean
  revengeAfterMove?: boolean
  usedGatherSources?: (EncounterSpecial | 'obannion-member')[]
  encounter?: {
    card: number
    investigator: InvestigatorId
    deck: { tag: 'StreetDeck' | 'AnomalyDeck' } | { tag: 'NeighborhoodDeck'; contents: string }
    section?: [number, number]
    gainedNeighborhoodClue?: boolean
  } | null
  encounterEffects?: EncounterEffect[]
  encounterTestSuccesses?: number
  encounterPurchases?: number
  encounterDecks?: { street: number[] } & Partial<Record<keyof typeof neighborhoodDeckRules, number[]>>
  specialDeck?: number[]
  scenarioEvents?: { deck: number[]; discard: number[]; neighborhoods: Record<string, number[]> }
  monsterDeck?: number[]
  coreDrawPiles?: { headline: number[]; item: number[]; ally: number[]; spell: number[]; display: number[] }
  scenarioAnomalies?: { deck: number[]; setAside: number[] }
  returnedAssets?: { conditions: number[]; starting: number[] }
  baseConditionsReady?: boolean
  activeCard?: number | null
  revealedEvent?: number | null
  test?: {
    investigator: InvestigatorId
    kind: { tag: 'EncounterTest' | 'OtherTest' }
    skill: Skill
    modifier?: number
    attackTarget?: number
    evade?: boolean
    bonusSuccesses?: number
    chosenAssets?: number[]
    assetDice?: number
    scenarioAction?: { kind: 'Ward'; space: string }
      | { kind: 'Research' | 'ElderSign' | 'Gravedigger' | 'ServerAtVelmas' | 'HealingWords' }
      | { kind: 'OpenLuggage'; card: number }
      | { kind: 'MerchantTalent'; code: 'stevedore' | 'performer' | 'obannion-member' }
    step: 'DeterminePool' | 'ManipulateDice' | 'TestResolved'
    dice: { value: number }[]
  } | null
}

export const azathothCardArt = Object.fromEntries(
  [
    ...Object.entries(cards).flatMap(([code, [, art]]) => art ? [[code, art]] : []),
    ...Object.keys(azathothMonsters).map(code => [code, 'monsters/' + code]),
    ...Object.entries(coreDrawCards).map(([code, def]) => [code, def.art]),
    ...anomalyCodes.map(code => [code, 'anomalies/' + code]),
    ...Object.keys(darkPacts).map(code => [code, 'conditions/' + code]),
    ...Object.keys(encounterSpecials).map(code => [code, 'special/' + code]),
  ],
)

function choice(tag: string, contents: unknown, ...messages: Command[]): Choice {
  return { label: { tag, contents }, messages }
}

function ask(game: AzathothGame, prompt: string, choices: Choice[]) {
  if (game.headline) game.headline.asked = true
  game.questions = { [game.leader]: { prompt, choices } }
}

function addCard(game: AzathothGame, code: CardCode | AnomalyCode) {
  const id = game.nextCardId++
  game.cards[id] = code
  return id
}

function gainAsset(game: AzathothGame, investigator: Investigator, code: CardCode) {
  attachAsset(game, investigator, addCard(game, code))
}

function attachAsset(game: AzathothGame, investigator: Investigator, card: number) {
  investigator.assets.push(card)
  game.assets[card] = { card, owner: investigator.id, damage: 0, horror: 0, flipped: false }
}

export function newAzathothGame(player: number, seed = String(randomInt(0, 2 ** 30 + 1))): AzathothGame {
  const game: AzathothGame = {
    scenario: azathothCode, status: 'InProgress', phase: 'SetupPhase', round: 0, phasesEntered: [], seed,
    mode: 'StandardMode', expansions: ['CoreSet'], leader: player, players: [{ id: player, investigator: null }],
    turn: null, questions: {}, board: azathothBoard(), investigators: {}, cards: {}, assets: {},
    monsters: {}, codex: [], nextCardId: 1, drawnTokens: [], log: ['Scenario: Approach of Azathoth'],
    cup: [
      'SpreadDoomToken', 'SpreadDoomToken', 'SpreadDoomToken', 'SpawnMonsterToken', 'SpawnMonsterToken',
      'ReadHeadlineToken', 'ReadHeadlineToken', 'SpawnClueToken', 'SpawnClueToken',
      'GateBurstToken', 'ReckoningToken', 'BlankToken', 'BlankToken', 'BlankToken',
    ],
    sheetClues: 0, sheetDoom: 0, sheetMarkers: 0, moving: 0, bonusFocus: false,
  }
  const drawPiles: NonNullable<AzathothGame['coreDrawPiles']> = { headline: [], item: [], ally: [], spell: [], display: [] }
  for (const code of Object.keys(coreDrawCards).sort() as CoreDrawCode[]) {
    drawPiles[coreDrawCards[code].deck].push(addCard(game, code))
  }
  prepareConditions(game)
  game.scenarioAnomalies = { deck: [], setAside: anomalyCodes.map(code => addCard(game, code)) }
  prepareEncounterDecks(game)
  const events = shuffleCards(game.seed!, (Object.keys(azathothEvents) as EventCode[]).map(code => addCard(game, code)))
  game.seed = events.seed
  const { street: _street, ...neighborhoods } = game.encounterDecks!
  game.scenarioEvents = { deck: events.cards, discard: [], neighborhoods }
  prepareMonsterDeck(game)
  prepareCoreDrawPiles(game, drawPiles)
  ask(game, 'Choose your investigator', (Object.keys(starting) as InvestigatorId[]).map(id =>
    choice('InvestigatorLabel', id, { tag: 'SelectInvestigator', contents: id }),
  ))
  return game
}

function prepareCoreDrawPiles(game: AzathothGame, piles: NonNullable<AzathothGame['coreDrawPiles']>) {
  for (const pile of ['headline', 'item', 'ally', 'spell'] as const) {
    const shuffled = shuffleCards(game.seed!, piles[pile])
    game.seed = shuffled.seed
    piles[pile] = shuffled.cards
  }
  piles.headline = piles.headline.slice(0, 13)
  refillDisplay(piles)
  game.coreDrawPiles = piles
}

function refillDisplay(piles: NonNullable<AzathothGame['coreDrawPiles']>) {
  if (piles.display.length < 5) piles.display.push(...piles.item.splice(0, 5 - piles.display.length))
}

function prepareMonsterDeck(game: AzathothGame) {
  const codes = Object.keys(azathothMonsters) as AzathothMonsterCode[]
  const monsters = codes.flatMap(code => Array.from({ length: azathothMonsters[code].copies }, () => addCard(game, code)))
  for (const space of ['independence-square', 'black-cave']) {
    const candidates = monsters.filter(card => game.cards[card] === 'robed-figure')
    const drawn = drawInt(game.seed!, 0, candidates.length - 1)
    game.seed = drawn.seed
    const card = candidates[drawn.value]
    monsters.splice(monsters.indexOf(card), 1)
    game.monsters[card] = { card, space, state: { tag: 'Ready' }, damage: 0 }
  }
  const shuffled = shuffleCards(game.seed!, monsters)
  game.seed = shuffled.seed
  game.monsterDeck = shuffled.cards
}

function prepareEncounterDecks(game: AzathothGame) {
  game.encounterDecks ??= { street: [], northside: [] }
  let seed = game.seed ?? String(randomInt(0, 2 ** 30 + 1))
  const allocated = new Set(Object.values(game.cards))
  const piles = game.scenarioEvents?.neighborhoods ?? game.encounterDecks
  const decks = (Object.keys(neighborhoodDeckRules) as (keyof typeof neighborhoodDeckRules)[]).map(key =>
    [Object.keys(neighborhoodDeckRules[key]) as NeighborhoodCardCode[], piles[key] ??= []] as const,
  )
  for (const [codes, deck] of [...decks, [streetCodes, game.encounterDecks.street] as const]) {
    const missing = codes.filter(code => !allocated.has(code))
    if (missing.length === 0) continue
    const shuffled = shuffleCards(seed, missing.map(code => addCard(game, code)))
    seed = shuffled.seed
    deck.push(...shuffled.cards)
  }
  game.seed = seed
  game.specialDeck ??= []
  for (const code of Object.keys(encounterSpecials) as EncounterSpecial[]) {
    if (!allocated.has(code)) game.specialDeck.push(addCard(game, code))
  }
  return game.encounterDecks
}

function eventDefinition(game: AzathothGame, card: number) {
  const code = game.cards[card]
  if (!Object.hasOwn(azathothEvents, code)) throw new Error('Expected an Approach of Azathoth event')
  return azathothEvents[code as EventCode]
}

function cardName(code: CardCode | AnomalyCode) {
  if (Object.hasOwn(streetEncounterRules, code)) return 'Street ' + Number(code.slice(-2)) + '/8'
  if (Object.hasOwn(neighborhoodRules, code)) {
    const neighborhood = code.slice(0, -3).split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
    return neighborhood + ' ' + Number(code.slice(-2)) + '/8'
  }
  if (Object.hasOwn(encounterSpecials, code)) return encounterSpecials[code as EncounterSpecial]
  if (Object.hasOwn(azathothEvents, code)) return 'Event ' + Number(code.slice(-2)) + '/24'
  if (Object.hasOwn(azathothMonsters, code)) return azathothMonsters[code as AzathothMonsterCode].name
  if (Object.hasOwn(coreDrawCards, code)) return coreDrawCards[code as CoreDrawCode].name
  if (anomalyCodes.includes(code as AnomalyCode)) return 'Temporal Fissure'
  if (isDarkPact(code)) return 'Dark Pact (' + darkPacts[code] + ')'
  return cards[code as keyof typeof cards][0]
}

function prepareConditions(game: AzathothGame) {
  game.returnedAssets ??= { conditions: [], starting: [] }
  if (!game.baseConditionsReady) {
    const defined: CardCode[] = ['blessed', ...Object.keys(darkPacts).sort() as DarkPactCode[]]
    const existing = new Set(Object.values(game.cards))
    for (const code of defined) {
      if (!existing.has(code)) game.returnedAssets.conditions.push(addCard(game, code))
    }
    game.baseConditionsReady = true
  }
  return game.returnedAssets.conditions
}

function gainCondition(game: AzathothGame, investigator: Investigator, kind: 'blessed' | 'cursed' | 'dark-pact') {
  if (investigator.id === 'rex-murphy' && kind !== 'dark-pact') return
  const condition = investigateCondition(game, investigator, kind === 'dark-pact')
  if (condition !== undefined) {
    if (kind !== 'dark-pact' && game.assets[condition].flipped !== (kind === 'cursed')) {
      discardAsset(game, investigator, condition)
    }
    return
  }
  const pile = prepareConditions(game)
  const options = pile.filter(id => kind === 'dark-pact' ? isDarkPact(game.cards[id]) : game.cards[id] === 'blessed')
  if (!options.length) {
    game.log.push('No copies of ' + kind.toUpperCase() + ' remain')
    return
  }
  const draw = drawInt(game.seed ?? String(randomInt(0, 2 ** 30 + 1)), 0, options.length - 1)
  game.seed = draw.seed
  const card = options[draw.value]
  pile.splice(pile.indexOf(card), 1)
  attachAsset(game, investigator, card)
  game.assets[card].flipped = kind === 'cursed'
}

function investigateCondition(game: AzathothGame, investigator: Investigator, pact: boolean) {
  return investigator.assets.find(id => pact
    ? isDarkPact(game.cards[id]) && !game.assets[id].flipped
    : game.cards[id] === 'blessed')
}

function unstableSpace(game: AzathothGame) {
  const event = game.scenarioEvents?.discard[0]
  return event === undefined ? 'train-station' : eventDefinition(game, event).doomSpace
}

function spawnClue(game: AzathothGame) {
  const events = eventDeckForDraw(game)
  if (!events) return
  const draw = drawTop(events.deck)
  if (!draw) return
  const { card, rest } = draw
  const { neighborhood } = eventDefinition(game, card)
  const location = game.board.neighborhoods[neighborhood]
  events.deck = rest
  game.activeCard = card
  game.revealedEvent = card
  location.clues++
  const insertion = shuffleIntoTopTwo(game.seed!, card, events.neighborhoods[neighborhood] ?? [])
  events.neighborhoods[neighborhood] = insertion.cards
  game.seed = insertion.seed
  const message = 'A clue spawns in ' + location.name
  game.log.push(message)
  ask(game, message, [choice('DoneLabel', 'Continue', { tag: 'ClearActiveCard', contents: card })])
}

function spreadDoom(game: AzathothGame) {
  const events = eventDeckForDraw(game)
  if (!events) return
  const draw = drawBottom(events.deck)
  if (!draw) return
  events.deck = draw.rest
  events.discard.unshift(draw.card)
  game.revealedEvent = draw.card
  game.activeCard = draw.card
  game.queue = [
    { tag: 'PlaceInitialDoom', contents: eventDefinition(game, draw.card).doomSpace },
    { tag: 'ClearActiveCard', contents: draw.card },
    ...(game.queue ?? []),
  ]
}

function eventDeckForDraw(game: AzathothGame) {
  const events = game.scenarioEvents
  if (!events) {
    pauseMythos(game, 'Event deck setup is unavailable in this older save.')
    return null
  }
  if (!events.deck.length) {
    const shuffled = shuffleCards(game.seed!, events.discard)
    game.seed = shuffled.seed
    events.deck = shuffled.cards
    events.discard = []
    placeSheetDoom(game)
    return null
  }
  return events
}

export function resumeActionPreview(game: AzathothGame) {
  if (game.status !== 'Preview complete') return
  if (game.log.at(-1) === 'The remaining replacement investigators are pending migration.' &&
    Object.keys(starting).some(id => !Object.hasOwn(game.investigators, id))) {
    game.status = 'InProgress'
    ask(game, 'Continue choosing a replacement', [choice('DoneLabel', 'Continue', { tag: 'ReplaceInvestigator' })])
    return
  }
  if (game.pendingMythos === 'The Déjà Vu codex threshold has been reached. Its resolution is pending migration.') {
    game.status = 'InProgress'
    game.pendingMythos = undefined
    ask(game, 'Continue resolving Déjà Vu', [choice('DoneLabel', 'Continue', { tag: 'FlipDejaVu' })])
    return
  }
  if (game.log.at(-1) === 'Investigator replacement is pending migration.') {
    game.status = 'InProgress'
    ask(game, 'Continue after investigator defeat', [
      choice('DoneLabel', 'Continue', { tag: 'ResumeAfterDefeat' }),
    ])
    return
  }
  if (game.phase === 'MythosPhase' && game.headline && game.pendingMythos?.startsWith('headline:') &&
    revealedHeadlineEffects(game) !== undefined) {
    game.status = 'InProgress'
    ask(game, 'Continue reading the revealed headline', [
      choice('DoneLabel', 'Continue', { tag: 'ResumeRevealedHeadline' }),
    ])
    return
  }
  if (game.phase === 'MythosPhase' && game.pendingMythos === 'ReadHeadlineToken' && game.coreDrawPiles) {
    game.status = 'InProgress'
    ask(game, 'Continue reading the headline', [
      choice('DoneLabel', 'Continue', { tag: 'ResolveMythosToken', contents: 'ReadHeadlineToken' }),
    ])
    return
  }
  if (game.phase === 'MythosPhase' && game.pendingMythos === 'SpawnMonsterToken' && game.monsterDeck) {
    game.status = 'InProgress'
    ask(game, 'Continue the monster spawn', [
      choice('DoneLabel', 'Continue', { tag: 'ResolveMythosToken', contents: 'SpawnMonsterToken' }),
    ])
    return
  }
  if (game.phase === 'EncounterPhase' && !game.encounter) {
    const id = game.players[0].investigator
    const investigator = id && game.investigators[id]
    if (investigator && investigator.status === 'Playing') beginEncounter(game, investigator)
    return
  }
  if (game.phase === 'MythosPhase' && !game.mythosStarted && !game.pendingMythos) {
    game.status = 'InProgress'
    ask(game, 'Continue to Mythos', [choice('DoneLabel', 'Continue', { tag: 'BeginMythosPhase' })])
    return
  }
  if (game.phase !== 'ActionPhase') return
  game.status = 'InProgress'
  ask(game, 'Continue to the monster phase', [
    choice('DoneLabel', 'Continue', { tag: 'ContinueToMonsters' }),
  ])
}

function beginMonsterPhase(game: AzathothGame, investigator: Investigator) {
  investigator.active = false
  game.turn = null
  game.phase = 'MonsterPhase'
  game.phasesEntered = ['MonsterPhase']
  game.activatedMonsters = []
  game.attackedMonsters = []
  nextActivation(game, investigator)
}

function nextActivation(game: AzathothGame, investigator: Investigator) {
  const ready = Object.values(game.monsters).filter(m =>
    m.state.tag === 'Ready' && !game.activatedMonsters?.includes(m.card),
  )
  if (!ready.length) {
    nextAttack(game, investigator)
    return
  }
  ask(game, 'Choose the next monster to activate', ready.map(m =>
    choice('MonsterLabel', m.card, { tag: 'ActivateMonster', contents: m.card }),
  ))
}

function monsterStep(game: AzathothGame, investigator: Investigator, card: number, remaining: number) {
  const monster = game.monsters[card]
  const definition = monsterDefinition(game.cards[card])
  while (monster.state.tag === 'Ready' && remaining > 0) {
    const target = definition.activation === 'patrol' ? unstableSpace(game)
      : investigator.space && !avoidsMonster(game, investigator) ? investigator.space : null
    const steps = target ? shortestSteps(game.board.borders, monster.space, target) : []
    if (!steps.length) break
    if (steps.length > 1) {
      ask(game, 'Choose where the monster moves', steps.map(space =>
        choice('SpaceLabel', space, { tag: 'MoveMonsterTo', contents: [card, space, remaining - 1] }),
      ))
      return
    }
    moveMonster(game, investigator, card, steps[0])
    remaining--
  }
  nextActivation(game, investigator)
}

function moveMonster(game: AzathothGame, investigator: Investigator, card: number, space: string) {
  const monster = game.monsters[card]
  monster.space = space
  game.log.push(cardName(game.cards[card]) + ' moves to ' + game.board.spaces[space].name)
  engageOnArrival(game, investigator, card)
}

function avoidsMonster(game: AzathothGame, investigator: Investigator) {
  return investigator.assets.some(card => game.cards[card] === 'tattered-cloak')
}

function engageOnArrival(game: AzathothGame, investigator: Investigator, card: number) {
  const monster = game.monsters[card]
  const definition = monsterDefinition(game.cards[card])
  if (monster.state.tag !== 'Ready' || monster.space !== investigator.space ||
    investigator.status !== 'Playing' || definition.elusive || avoidsMonster(game, investigator)) return false
  monster.state = { tag: 'Engaged', contents: [investigator.id] }
  game.log.push(definition.name + ' engages ' + investigatorDefs[investigator.id].name)
  return !definition.watcher
}

function hasRestrictingMonster(game: AzathothGame, investigator: Investigator) {
  return Object.values(game.monsters).some(monster =>
    monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id) &&
    !monsterDefinition(game.cards[monster.card]).watcher,
  )
}

function activateMonster(game: AzathothGame, investigator: Investigator, card: number) {
  game.activatedMonsters!.push(card)
  const definition = monsterDefinition(game.cards[card])
  const monster = game.monsters[card]
  switch (definition.activation) {
    case 'hunter':
    case 'patrol':
      monsterStep(game, investigator, card, definition.speed)
      break
    case 'doom-here':
      game.queue = [
        { tag: 'PlaceInitialDoom', contents: monster.space }, { tag: 'ContinueMonsterActivation' }, ...(game.queue ?? []),
      ]
      break
    case 'doom-adjacent': {
      const spaces = Object.keys(game.board.borders[monster.space] ?? {}).sort()
      const after = { tag: 'ContinueMonsterActivation' } as const
      if (spaces.length === 0) nextActivation(game, investigator)
      else if (spaces.length === 1) {
        game.queue = [{ tag: 'PlaceInitialDoom', contents: spaces[0] }, after, ...(game.queue ?? [])]
      } else ask(game, 'Choose a space for the doom', spaces.map(space =>
        choice('SpaceLabel', space, { tag: 'PlaceInitialDoom', contents: space }, after),
      ))
      break
    }
  }
}

function attack(game: AzathothGame, investigator: Investigator, card: number) {
  game.attackedMonsters!.push(card)
  const { name, damage, horror } = monsterDefinition(game.cards[card])
  promptHarm(game, investigator, {
    source: name, damage, horror, resume: 'monster-attacks', attackingMonster: card,
  }, 'damage')
}

function nextAttack(game: AzathothGame, investigator: Investigator) {
  const pending = Object.values(game.monsters).filter(m =>
    m.state.tag === 'Engaged' && !game.attackedMonsters?.includes(m.card),
  )
  if (pending.length > 1) {
    ask(game, 'Choose the next monster to attack', pending.map(m =>
      choice('MonsterLabel', m.card, { tag: 'MonsterAttacks', contents: m.card }),
    ))
    return
  }
  if (pending.length === 1) attack(game, investigator, pending[0].card)
  else {
    for (const monster of Object.values(game.monsters)) {
      if (monster.state.tag !== 'Exhausted') continue
      monster.state = { tag: 'Ready' }
      engageOnArrival(game, investigator, monster.card)
    }
    beginEncounter(game, investigator)
  }
}

function harmCapacity(game: AzathothGame, card: number, stat: HarmStat) {
  if (game.cards[card] === 'ol-boiler') return stat === 'damage' ? 5 : 0
  if (game.cards[card] === 'search-for-izzie') return 2
  if (game.cards[card] === 'becky') return stat === 'damage' ? 2 : 3
  if (game.cards[card] === 'daniel-chesterfield') return stat === 'damage' ? 3 : 1
  if (game.cards[card] === 'the-moon') return stat === 'horror' ? 3 : 0
  if (game.cards[card] === 'stray-dog') return stat === 'damage' ? 3 : 1
  if (game.cards[card] === 'stray-cat') return stat === 'damage' ? 1 : 2
  if (game.cards[card] === 'contraband-whiskey') return stat === 'horror' ? 3 : 0
  if (game.cards[card] === 'wooden-homunculus') return stat === 'damage' ? 3 : 0
  const def = coreCard(game, card)
  if (!def) return 0
  if (stat === 'damage') return 'health' in def ? def.health : 0
  return 'sanity' in def ? def.sanity : 0
}

function promptHarm(game: AzathothGame, investigator: Investigator, plan: HarmPlan, stat: HarmStat) {
  const options = investigator.assets.flatMap(card => {
    const room = harmCapacity(game, card, stat) - game.assets[card][stat]
    const most = Math.min(room, plan[stat])
    return most > 0 ? [choice('CardLabel', card, { tag: 'AssignHarm', contents: { plan, stat, card, most } })] : []
  })
  if (!options.length) {
    continueHarm(game, investigator, plan, stat)
    return
  }
  ask(game, 'Assign ' + plan[stat] + ' ' + stat, [
    choice('TextLabel', 'Suffer it yourself', { tag: 'ContinueHarm', contents: { plan, stat } }),
    ...options,
  ])
}

function assignHarm(
  game: AzathothGame, investigator: Investigator, plan: HarmPlan, stat: HarmStat, card: number, most: number,
) {
  const assign = (amount: number): HarmPlan => stat === 'damage'
    ? { ...plan, damageTo: [card, amount] }
    : { ...plan, horrorTo: [card, amount] }
  if (most === 1) {
    continueHarm(game, investigator, assign(most), stat)
    return
  }
  ask(game, 'How much ' + stat + ' does ' + cardName(game.cards[card]) + ' take?',
    Array.from({ length: most }, (_, index) => {
      const amount = most - index
      return choice('AmountLabel', amount, { tag: 'ContinueHarm', contents: { plan: assign(amount), stat } })
    }),
  )
}

function continueHarm(game: AzathothGame, investigator: Investigator, plan: HarmPlan, stat: HarmStat) {
  if (stat === 'damage') {
    promptHarm(game, investigator, plan, 'horror')
    return
  }
  for (const kind of ['damage', 'horror'] as const) {
    const assignment = kind === 'damage' ? plan.damageTo : plan.horrorTo
    if (!assignment) continue
    const [card, amount] = assignment
    const asset = game.assets[card]
    const protectiveCode = kind === 'damage' ? 'bulletproof-vest' : 'elder-sign-amulet'
    const prevents = amount >= 2 && asset.usedInRound !== game.round && game.cards[card] === protectiveCode
    if (prevents) {
      asset.usedInRound = game.round
      game.log.push(cardName(game.cards[card]) + ' prevents 1 ' + kind)
    }
    asset[kind] += amount - Number(prevents)
  }
  const hit = new Set([plan.damageTo?.[0], plan.horrorTo?.[0]].filter(card => card !== undefined))
  for (const card of hit) {
    const asset = game.assets[card]
    const health = harmCapacity(game, card, 'damage')
    const sanity = harmCapacity(game, card, 'horror')
    if ((health > 0 && asset.damage >= health) || (sanity > 0 && asset.horror >= sanity)) {
      game.log.push(cardName(game.cards[card]) + ' is discarded')
      discardAsset(game, investigator, card)
    }
  }
  const damage = plan.damage - (plan.damageTo?.[1] ?? 0)
  const horror = plan.horror - (plan.horrorTo?.[1] ?? 0)
  investigator.damage += damage
  investigator.horror += horror
  const suffered = [damage ? damage + ' damage' : '', horror ? horror + ' horror' : ''].filter(Boolean).join(' and ')
  if (suffered) game.log.push('@' + investigator.id + ' suffers ' + suffered + ' from ' + plan.source)
  const definition = investigatorDefs[investigator.id]
  if (investigator.damage >= definition.health || investigator.horror >= definition.sanity) {
    defeatInvestigator(game, investigator)
    if (plan.defeatMonster !== undefined) discardMonster(game, plan.defeatMonster)
    return
  }
  const monster = plan.attackingMonster === undefined ? undefined : game.monsters[plan.attackingMonster]
  const dog = investigator.assets.find(card => game.cards[card] === 'stray-dog')
  if (monster && dog !== undefined && (damage > 0 || plan.damageTo?.[0] === dog)) {
    monster.damage++
    if (monster.damage >= monsterDefinition(game.cards[monster.card]).health) discardMonster(game, monster.card)
  }
  const assignedHorror = plan.horrorTo?.[0]
  if (assignedHorror !== undefined && investigator.assets.includes(assignedHorror) && game.cards[assignedHorror] === 'token-of-faith') {
    investigator.horror = Math.max(0, investigator.horror - 1)
  }
  if (plan.defeatMonster !== undefined) discardMonster(game, plan.defeatMonster)
  const king = investigator.assets.find(card =>
    game.cards[card] === 'king-in-yellow' && game.assets[card].usedInRound !== game.round,
  )
  if (plan.horror > 0 && investigator.clues > 0 && king !== undefined) {
    const after: Command = { tag: 'ContinueAfterHarm', contents: plan }
    ask(game, 'King in Yellow: research one clue?', [
      choice('DoneLabel', 'Skip', after),
      choice('TextLabel', 'Research one clue', { tag: 'KingInYellowResearch', contents: king }, after),
    ])
    return
  }
  finishHarm(game, investigator, plan)
}

function finishHarm(game: AzathothGame, investigator: Investigator, plan: HarmPlan) {
  if (plan.resume === 'monster-attacks') {
    if (plan.damage > 0 && plan.attackingMonster !== undefined &&
      queueHandcuffs(game, investigator, [plan.attackingMonster], { tag: 'ContinueMonsterAttacks' })) return
    nextAttack(game, investigator)
  }
  else if (plan.resume === 'encounter') advanceEncounter(game, investigator)
}

function defeatInvestigator(game: AzathothGame, investigator: Investigator, status: 'Defeated' | 'Devoured' | 'Retired' = 'Defeated') {
  if (investigator.status !== 'Playing' && investigator.status !== 'Joining') return
  for (const enemy of Object.values(game.monsters)) {
    if (enemy.state.tag === 'Engaged' && enemy.state.contents.includes(investigator.id)) enemy.state = { tag: 'Exhausted' }
  }
  for (const card of investigator.assets) discardAsset(game, investigator, card)
  investigator.status = status
  investigator.space = null
  investigator.money = 0
  investigator.clues = 0
  investigator.remnants = 0
  investigator.focus = {}
  investigator.delayed = false
  investigator.active = false
  game.pendingAfterCast = undefined
  game.turn = null
  if (game.headline) discardHeadline(game)
  clearEncounter(game)
  game.log.push(investigatorDefs[investigator.id].name + ' is ' + status.toLowerCase())
  continueAfterDefeat(game)
  if (status !== 'Retired') placeSheetDoom(game)
}

function continueAfterDefeat(game: AzathothGame) {
  if (game.phase === 'ActionPhase') {
    game.queue = [{ tag: 'EndTurn' }, ...(game.queue ?? [])]
  } else if (game.phase === 'MonsterPhase') {
    game.queue = [{ tag: 'ContinueMonsterAttacks' }, ...(game.queue ?? [])]
  } else if (game.phase === 'EncounterPhase' && !game.queue?.some(command => command.tag === 'BeginMythosPhase')) {
    game.queue = [{ tag: 'BeginMythosPhase' }, ...(game.queue ?? [])]
  }
}

function beginEncounter(game: AzathothGame, investigator: Investigator) {
  game.phase = 'EncounterPhase'
  if (!game.phasesEntered.includes('EncounterPhase')) game.phasesEntered.push('EncounterPhase')
  if (investigator.status !== 'Playing') {
    finishEncounter(game)
    return
  }
  if (hasRestrictingMonster(game, investigator)) {
    game.log.push('The engaged investigator skips their encounter.')
    finishEncounter(game)
    return
  }
  const space = game.board.spaces[investigator.space ?? '']
  if (space?.id === 'the-future' && game.codex.some(card => card.number === 9)) {
    game.queue = [{ tag: 'ResolveFutureEncounter' }, ...(game.queue ?? [])]
    return
  }
  const street = space?.kind.tag === 'StreetSpace'
  const type = space?.kind.contents
  const neighborhood = space?.neighborhood
  if (neighborhood && game.board.neighborhoods[neighborhood].anomaly) {
    game.status = 'InProgress'
    const pile = game.scenarioAnomalies
    const draw = pile && drawTop(pile.deck)
    if (!draw) {
      finishEncounter(game)
      return
    }
    const { card, rest } = draw
    const { section, effects } = temporalFissure(game.cards[card], space.doom)
    pile.deck = rest
    game.activeCard = card
    game.turn = investigator.id
    game.encounter = { card, investigator: investigator.id, deck: { tag: 'AnomalyDeck' }, section: [section, 3] }
    game.encounterEffects = [...effects]
    game.log.push('Encounter: Temporal Fissure at ' + space.name)
    ask(game, 'Resolve the anomaly at ' + space.name, [
      choice('DoneLabel', 'Resolve encounter', { tag: 'ResolveEncounter' }),
    ])
    return
  }
  const decks = prepareEncounterDecks(game)
  const neighborhoodDeck = neighborhood
    ? game.scenarioEvents?.neighborhoods[neighborhood] ?? decks[neighborhood as keyof typeof neighborhoodDeckRules] ?? []
    : []
  const top = street ? decks.street[0] : neighborhoodDeck[0]
  const eventCode = top !== undefined && Object.hasOwn(azathothEvents, game.cards[top]) ? game.cards[top] : null
  const eventEffects = eventCode ? eventEncounterRules[eventCode]?.[space.id] : undefined
  if (eventCode && !eventEffects) {
    game.status = 'Preview complete'
    game.activeCard = top
    const message = cardName(game.cards[top]) + ' encounter at ' + space.name + ' is pending migration.'
    if (game.log.at(-1) !== message) game.log.push(message)
    return
  }
  const streetCard = top === undefined ? undefined : streetEncounterRules[game.cards[top] as StreetCardCode]
  const neighborhoodCard: Record<string, EncounterEffect[]> | undefined = top === undefined
    ? undefined : neighborhoodRules[game.cards[top] as NeighborhoodCardCode]
  const effects = eventEffects ?? (street && type
    ? streetCard?.[type as keyof typeof streetEncounterRules['street-05']]
    : neighborhoodCard?.[space?.id])
  if (!effects) {
    game.status = 'Preview complete'
    if (game.log.at(-1) !== 'Encounter for this location is pending migration.') {
      game.log.push('Encounter for this location is pending migration.')
    }
    return
  }
  game.status = 'InProgress'
  const draw = drawTop(street ? decks.street : neighborhoodDeck)
  if (!draw) throw new Error('The encounter deck is empty')
  const { card } = draw
  if (street) decks.street = draw.rest
  else if (game.scenarioEvents) game.scenarioEvents.neighborhoods[neighborhood!] = draw.rest
  else decks.northside = draw.rest
  game.turn = investigator.id
  game.encounter = {
    card, investigator: investigator.id,
    deck: street ? { tag: 'StreetDeck' } : { tag: 'NeighborhoodDeck', contents: neighborhood! },
    ...(street && { section: [['Residential', 'Bridge', 'Scenic'].indexOf(type!), 3] as [number, number] }),
  }
  game.encounterEffects = [...effects]
  game.log.push('Encounter: ' + cardName(game.cards[card]) + ' at ' + space.name)
  ask(game, 'Resolve the encounter at ' + space.name, [
    choice('DoneLabel', 'Resolve encounter', { tag: 'ResolveEncounter' }),
  ])
}

function finishEncounter(game: AzathothGame) {
  game.turn = null
  clearEncounter(game)
  beginMythos(game)
}

function beginMythos(game: AzathothGame) {
  game.phase = 'MythosPhase'
  game.phasesEntered.push('MythosPhase')
  game.mythosStarted = true
  game.queue = [{ tag: 'DrawMythosToken' }, { tag: 'DrawMythosToken' }, { tag: 'EndRound' }, ...(game.queue ?? [])]
}

function drawMythosToken(game: AzathothGame) {
  if (game.cup.length === 0) {
    game.cup = game.drawnTokens
    game.drawnTokens = []
  }
  if (!game.cup.length) return
  const draw = drawInt(game.seed ?? String(randomInt(0, 2 ** 30 + 1)), 0, game.cup.length - 1)
  game.seed = draw.seed
  const [token] = game.cup.splice(draw.value, 1)
  game.drawnTokens.push(token)
  game.activeToken = token
  game.log.push('Mythos: ' + token)
  ask(game, 'Mythos: ' + (mythosLabels[token] ?? token), [
    choice('DoneLabel', 'Continue', { tag: 'ResolveMythosToken', contents: token }),
  ])
}

function pauseMythos(game: AzathothGame, message: string, token?: string) {
  game.pendingMythos = token ?? message
  game.status = 'Preview complete'
  game.log.push(message)
}

function resolveMythosToken(game: AzathothGame, token: string) {
  game.activeToken = null
  switch (token) {
    case 'BlankToken':
      return
    case 'SpawnClueToken':
      spawnClue(game)
      return
    case 'SpreadDoomToken':
      spreadDoom(game)
      return
    case 'GateBurstToken': {
      const events = eventDeckForDraw(game)
      if (!events) return
      const draw = drawTop(events.deck)!
      const { neighborhood } = eventDefinition(game, draw.card)
      const shuffled = shuffleCards(game.seed!, [draw.card, ...events.discard])
      game.seed = shuffled.seed
      events.deck = [...draw.rest, ...shuffled.cards]
      events.discard = []
      game.activeCard = draw.card
      game.revealedEvent = draw.card
      const location = game.board.neighborhoods[neighborhood]
      game.log.push('Gate burst in ' + location.name)
      game.queue = [
        { tag: 'PlaceDoomInOrder', contents: [...location.spaces] },
        { tag: 'ClearActiveCard', contents: draw.card },
        ...(game.queue ?? []),
      ]
      return
    }
    case 'ReckoningToken': {
      const sources: ReckoningSource[] = [{ tag: 'SourceScenario' }]
      if (game.rumor && rumorReckoning(game.cards[game.rumor.card])) {
        sources.push({ tag: 'SourceHeadline', contents: game.rumor.card })
      }
      const investigator = game.players[0].investigator
      if (investigator) {
        for (const card of game.investigators[investigator]?.assets ?? []) {
          if (isDarkPact(game.cards[card])) sources.push({ tag: 'SourceCard', contents: card })
        }
      }
      chooseReckoning(game, sources)
      return
    }
    case 'SpawnMonsterToken':
      spawnMonster(game)
      return
    case 'ReadHeadlineToken':
      readHeadline(game)
      return
    default:
      pauseMythos(game, (mythosLabels[token] ?? token) + ' is pending migration.', token)
  }
}

function spawnMonster(game: AzathothGame, at?: string, exhausted = false) {
  if (!game.monsterDeck) {
    pauseMythos(game, 'Monster deck setup is unavailable in this older save.', 'SpawnMonsterToken')
    return
  }
  game.pendingMythos = undefined
  const drawn = drawBottom(game.monsterDeck)
  if (!drawn) return
  game.monsterDeck = drawn.rest
  const { card } = drawn
  const definition = monsterDefinition(game.cards[card])
  const player = game.players[0].investigator
  const investigator = player ? game.investigators[player] : undefined
  const spaces = Object.values(game.board.spaces).sort((a, b) => a.id.localeCompare(b.id))
  const streets = spaces.filter(space => space.kind.tag === 'StreetSpace').map(space => space.id)
  const locations = spaces.filter(space => space.neighborhood)
  const mostDoom = Math.max(0, ...locations.map(space => space.doom))
  const targets = at ? [at]
    : definition.spawn === 'most-doom' ? locations.filter(space => space.doom === mostDoom).map(space => space.id)
    : definition.spawn === 'unstable' ? [unstableSpace(game)].filter(space => game.board.spaces[space])
      : investigator?.space ? closestSpaces(game.board.borders, investigator.space, streets) : streets
  if (targets.length === 0) {
    game.monsterDeck.unshift(card)
    return
  }
  if (targets.length === 1) {
    game.queue = [{ tag: 'PlaceMonster', contents: exhausted ? [card, targets[0], true] : [card, targets[0]] }, ...(game.queue ?? [])]
    return
  }
  ask(game, 'Choose where the monster spawns', targets.map(space =>
    choice('SpaceLabel', space, { tag: 'PlaceMonster', contents: [card, space] }),
  ))
}

function readHeadline(game: AzathothGame) {
  if (!game.coreDrawPiles) {
    pauseMythos(game, 'Headline deck setup is unavailable in this older save.', 'ReadHeadlineToken')
    return
  }
  game.pendingMythos = undefined
  const drawn = drawTop(game.coreDrawPiles.headline)
  if (!drawn) {
    placeSheetDoom(game)
    return
  }
  game.coreDrawPiles.headline = drawn.rest
  game.activeCard = drawn.card
  game.headline = { card: drawn.card, asked: false }
  game.log.push('Headline: ' + cardName(game.cards[drawn.card]))
  resolveRevealedHeadline(game)
}

function revealedHeadlineEffects(game: AzathothGame) {
  if (!game.headline) return undefined
  const id = game.players[0].investigator
  const investigator = id && game.investigators[id]
  if (!investigator) throw new Error('A headline requires an investigator')
  const location = game.board.spaces[investigator.space ?? '']
  const neighborhood = location?.neighborhood ? game.board.neighborhoods[location.neighborhood] : undefined
  return headlineEffects(game.cards[game.headline.card], {
    doom: location?.doom ?? 0,
    neighborhoodMonsters: Object.values(game.monsters).filter(enemy => neighborhood?.spaces.includes(enemy.space)).length,
    neighborhoodClues: neighborhood?.clues ?? 0,
    clues: investigator.clues,
    items: investigator.assets.filter(card => matchesAssetType(game, card, 'item')),
    spellCount: investigator.assets.filter(card => matchesAssetType(game, card, 'spell')).length,
  })
}

function resolveRevealedHeadline(game: AzathothGame) {
  if (!game.headline) throw new Error('A revealed headline is required')
  const card = game.headline.card
  const effects = revealedHeadlineEffects(game)
  if (effects === undefined) {
    pauseMythos(game, cardName(game.cards[card]) + ' headline effect is pending migration.',
      'headline:' + game.cards[card])
    return
  }
  const id = game.players[0].investigator
  const investigator = id && game.investigators[id]
  if (!investigator) throw new Error('A headline requires an investigator')
  game.pendingMythos = undefined
  game.encounterEffects = effects
  nextEncounterEffect(game, investigator)
}

function discardHeadline(game: AzathothGame) {
  const headline = game.headline!
  if (!headline.reckoning) {
    const card = coreCard(game, headline.card)
    if (card?.deck === 'headline' && card.rumor) {
      discardRumor(game)
      game.rumor = { card: headline.card, doom: 0 }
      game.log.push(card.name + ' is added to the codex')
    } else game.headlineDiscard = [headline.card, ...(game.headlineDiscard ?? [])]
  }
  if (game.activeCard === headline.card) game.activeCard = null
  game.headline = undefined
  game.encounterEffects = []
  game.encounterTestSuccesses = undefined
  game.test = null
}

function discardRumor(game: AzathothGame) {
  if (!game.rumor) return
  game.headlineDiscard = [game.rumor.card, ...(game.headlineDiscard ?? [])]
  game.log.push(cardName(game.cards[game.rumor.card]) + ' is discarded')
  game.rumor = undefined
  game.rumorIgnored = false
}

function chooseReckoning(game: AzathothGame, sources: ReckoningSource[]) {
  const available = sources.filter(source => source.tag === 'SourceScenario' ||
    (source.tag === 'SourceHeadline' ? source.contents === game.rumor?.card : game.assets[source.contents] !== undefined))
  if (available.length === 0) return
  ask(game, 'Choose the next reckoning to resolve', available.map(source =>
    choice('SourceLabel', source, { tag: 'ResolveReckoning', contents: source },
      { tag: 'ChooseReckoning', contents: available.filter(other => other !== source) }),
  ))
}

function resolveReckoning(game: AzathothGame, investigator: Investigator, source: ReckoningSource) {
  if (source.tag === 'SourceScenario') {
    const spaces = Object.values(game.monsters).filter(enemy => monsterDefinition(game.cards[enemy.card]).cultist)
      .map(enemy => enemy.space)
    placeDoomInOrder(game, spaces)
    return
  }
  if (source.tag === 'SourceCard') {
    resolveDarkPact(game, investigator, source.contents)
    return
  }
  const effects = rumorReckoning(game.cards[source.contents])
  if (!effects || game.rumor?.card !== source.contents) return
  game.headline = { card: source.contents, asked: false, reckoning: true }
  game.encounterEffects = effects
  nextEncounterEffect(game, investigator)
}

function keepRumor(game: AzathothGame, investigator: Investigator) {
  const effect = game.encounterEffects?.[0]
  if (effect?.kind !== 'rumor-discard-offer') throw new Error('Missing rumor discard offer')
  if (effect.comet && game.rumor && ++game.rumor.doom >= 3) {
    game.queue = [
      { tag: 'ResolveMythosToken', contents: 'GateBurstToken' }, { tag: 'DiscardRumor' },
      { tag: 'AdvanceCardEffect' }, ...(game.queue ?? []),
    ]
  } else advanceEncounter(game, investigator)
}

function resolveDarkPact(game: AzathothGame, investigator: Investigator, card: number) {
  const asset = game.assets[card]
  if (!asset || asset.flipped) return
  const { value } = rollDie(game)
  game.log.push('Dark pact: rolled [' + value + ']')
  if (value !== 1) return
  asset.flipped = true
  game.log.push('Your debt has come due')
  const discard = { tag: 'DiscardPact', contents: card } as const
  switch (game.cards[card]) {
    case 'dark-pact-the-world-undone':
      game.queue = [
        ...(investigator.space ? [{ tag: 'PlaceDoomInOrder', contents: Array<string>(3).fill(investigator.space) }] as const : []),
        discard, ...(game.queue ?? []),
      ]
      break
    case 'dark-pact-pact-of-sacrifice':
      game.log.push('No other investigator to sacrifice')
      break
    case 'dark-pact-the-ultimate-price':
      defeatInvestigator(game, investigator, 'Devoured')
      break
    case 'dark-pact-an-alliance-of-evil': {
      const neighborhood = game.board.spaces[investigator.space ?? '']?.neighborhood
      const spaces = neighborhood ? game.board.neighborhoods[neighborhood].spaces : []
      game.queue = [
        ...spaces.map(contents => ({ tag: 'PactSpawn', contents }) as const),
        { tag: 'PactAllianceAttacks', contents: card }, ...(game.queue ?? []),
      ]
      break
    }
    case 'dark-pact-dark-destiny':
      game.queue = [...Array.from({ length: 6 }, () => ({ tag: 'DrawMythosToken' }) as const), discard, ...(game.queue ?? [])]
      break
    case 'dark-pact-forbidden-knowledge':
      discardForbiddenClues(game, investigator, card, 3)
      break
  }
}

function discardForbiddenClues(game: AzathothGame, investigator: Investigator, card: number, remaining: number) {
  while (remaining > 0 && (investigator.clues > 0 || game.sheetClues > 0)) {
    if (investigator.clues > 0 && game.sheetClues > 0) {
      ask(game, 'Discard a clue', [
        choice('InvestigatorLabel', investigator.id, { tag: 'PactDiscardClue', contents: { card, remaining, sheet: false } }),
        choice('TextLabel', 'Scenario sheet', { tag: 'PactDiscardClue', contents: { card, remaining, sheet: true } }),
      ])
      return
    }
    if (investigator.clues > 0) investigator.clues--
    else game.sheetClues--
    remaining--
  }
  discardAsset(game, investigator, card)
  if (remaining >= 2) placeSheetDoom(game)
}

function placeDoomInOrder(game: AzathothGame, spaces: string[]) {
  const distinct = [...new Set(spaces)]
  if (distinct.length < 2) {
    game.queue = [...spaces.map(contents => ({ tag: 'PlaceInitialDoom', contents }) as const), ...(game.queue ?? [])]
    return
  }
  ask(game, 'Choose where to place the next doom', distinct.map(space => {
    const remaining = [...spaces]
    remaining.splice(remaining.indexOf(space), 1)
    return choice('SpaceLabel', space, { tag: 'PlaceInitialDoom', contents: space }, { tag: 'PlaceDoomInOrder', contents: remaining })
  }))
}

function placeSheetDoom(game: AzathothGame) {
  game.sheetDoom++
  if (game.sheetDoom >= 3 && game.codex.some(card => card.number === 3 && !card.flipped)) {
    game.queue = [{ tag: 'FlipDejaVu' }, ...(game.queue ?? [])]
  } else if (game.sheetDoom >= 7 && game.codex.some(card => card.number === 5 && !card.flipped) &&
    !game.codex.some(card => card.number === 8)) {
    game.queue = [{ tag: 'AwakenAzathoth' }, ...(game.queue ?? [])]
  } else if (game.sheetDoom >= 13 && game.codex.some(card => card.number === 8 && card.flipped)) {
    game.queue = [{ tag: 'BlindChaos' }, ...(game.queue ?? [])]
  }
}

function finishFuture(game: AzathothGame, status: 'Won' | 'Lost') {
  const future = game.codex.find(card => card.number === 9)
  if (future) future.flipped = true
  game.status = status
  game.queue = []
  game.log.push(...(status === 'Won'
    ? ['Lost in Time: Investigators win the game!', 'The investigators win']
    : ['Blind Chaos: Investigators lose the game.', 'The investigators lose: Blind Chaos']))
}

function placeDoom(game: AzathothGame, id: string) {
  const space = game.board.spaces[id]
  if (!space) return
  if (space.kind.tag === 'SpecialSpace') {
    placeSheetDoom(game)
    return
  }
  if (space.kind.tag === 'StreetSpace') {
    const adjacent = Object.keys(game.board.borders[id] ?? {}).filter(key => game.board.spaces[key].neighborhood)
    if (adjacent.length === 1) placeDoom(game, adjacent[0])
    else if (adjacent.length > 1) {
      ask(game, 'Choose the neighborhood space for the doom', adjacent.map(contents =>
        choice('SpaceLabel', contents, { tag: 'PlaceInitialDoom', contents }),
      ))
    }
    return
  }
  const location = space.neighborhood ? game.board.neighborhoods[space.neighborhood] : undefined
  if (location?.anomaly) {
    placeSheetDoom(game)
    return
  }
  space.doom++
  if (location && game.codex.some(card => card.number === 2) &&
      (space.doom >= 3 || location.spaces.reduce((total, key) => total + game.board.spaces[key].doom, 0) >= 5)) {
    location.anomaly = true
    game.log.push('An anomaly opens in ' + location.name)
  }
}

function removeDoom(game: AzathothGame, id: string, amount: number) {
  const space = game.board.spaces[id]
  const removed = Math.min(space.doom, amount)
  space.doom -= removed
  const neighborhood = space.neighborhood && game.board.neighborhoods[space.neighborhood]
  if (neighborhood && neighborhood.spaces.every(key => game.board.spaces[key].doom === 0)) neighborhood.anomaly = false
  return removed
}

function clearEncounter(game: AzathothGame) {
  if (game.encounter) {
    const deck = game.encounter.deck
    const card = game.encounter.card
    if (deck.tag === 'AnomalyDeck') {
      game.scenarioAnomalies!.deck.push(card)
    } else if (game.scenarioEvents && Object.hasOwn(azathothEvents, game.cards[card])) {
      const events = game.scenarioEvents
      if (game.encounter.gainedNeighborhoodClue) events.discard.unshift(card)
      else {
        const { neighborhood } = eventDefinition(game, card)
        const insertion = shuffleIntoTopTwo(game.seed!, card, events.neighborhoods[neighborhood] ?? [])
        events.neighborhoods[neighborhood] = insertion.cards
        game.seed = insertion.seed
      }
    } else {
      const decks = prepareEncounterDecks(game)
      const pile = deck.tag === 'NeighborhoodDeck' ? game.scenarioEvents?.neighborhoods[deck.contents] ??
        decks[deck.contents as keyof typeof neighborhoodDeckRules]!
        : decks.street
      pile.push(card)
    }
    if (game.activeCard === card) game.activeCard = null
  }
  game.encounter = null
  game.encounterEffects = []
  game.encounterTestSuccesses = undefined
  game.encounterPurchases = undefined
  game.test = null
}

function nextEncounterEffect(game: AzathothGame, investigator: Investigator) {
  const effect = game.encounterEffects?.[0]
  switch (effect?.kind) {
    case 'neighborhood-clue': {
      const space = game.board.spaces[investigator.space ?? '']
      const neighborhood = space?.neighborhood && game.board.neighborhoods[space.neighborhood]
      if (neighborhood && neighborhood.clues > 0 && game.encounter) {
        neighborhood.clues--
        investigator.clues++
        if (investigator.assets.some(card => game.cards[card] === 'reporting-gig')) {
          investigator.money += 2
          game.log.push('@' + investigator.id + ' gains 2 dollars from Reporting Gig')
        }
        game.encounter.gainedNeighborhoodClue = true
        game.log.push('@' + investigator.id + ' gains 1 clue from ' + neighborhood.name)
        if (investigator.assets.some(card => game.cards[card] === 'search-for-the-truth')) {
          investigator.money++
          offerRexFocus(game, investigator, 'encounter')
          break
        }
      }
      game.encounterEffects!.shift()
      nextEncounterEffect(game, investigator)
      break
    }
    case 'recover':
    case 'recover-both':
      promptRecovery(game, investigator, effect)
      break
    case 'harm':
      applyCardHarm(game, investigator, effect.damage, effect.horror)
      break
    case 'discard-or-harm': {
      if (effect.card !== undefined && !investigator.assets.includes(effect.card)) {
        advanceEncounter(game, investigator)
        break
      }
      const candidates = headlineDiscardCandidates(game, investigator, effect)
      if (!candidates.length) {
        applyCardHarm(game, investigator, effect.damage, effect.horror)
        break
      }
      const damage = effect.damage > 0
      const decline = 'Suffer ' + (damage ? effect.damage + ' damage' : effect.horror + ' horror')
      const name = effect.card === undefined ? null : cardName(game.cards[effect.card])
      ask(game, name ? 'Big City Burglars Busted: ' + name : 'Choose one', [
        ...(effect.card === undefined ? [] : [
          choice('CardsLabel', ['Discard ' + name, [effect.card]], { tag: 'DiscardHeadlineAsset', contents: effect.card }),
        ]),
        choice('TextLabel', decline, { tag: 'ResolveHeadlineSplit', contents: [effect.damage, effect.horror] }),
        ...(effect.card === undefined ? [
          choice('TextLabel', 'Discard one ' + effect.assetType, { tag: 'ChooseHeadlineDiscard' }),
        ] : []),
      ])
      break
    }
    case 'move-to-unstable': {
      const space = unstableSpace(game)
      if (game.board.spaces[space]) {
        for (const monster of Object.values(game.monsters)) {
          if (monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id)) {
            monster.state = { tag: 'Ready' }
          }
        }
        if (!isBlockedEpicenter(game, space)) enterSpace(game, investigator, space)
      }
      advanceEncounter(game, investigator)
      break
    }
    case 'wild-animal': {
      const monsters = Object.values(game.monsters)
      if (!monsters.length) advanceEncounter(game, investigator)
      else if (monsters.length === 1) resolveWildAnimal(game, investigator, monsters[0].card)
      else ask(game, 'Choose a non-epic monster', monsters.map(monster =>
        choice('MonsterLabel', monster.card, { tag: 'ChooseWildAnimal', contents: monster.card }),
      ))
      break
    }
    case 'test-harm': {
      const harm = Math.max(0, effect.amount - (game.encounterTestSuccesses ?? 0))
      applyCardHarm(game, investigator, effect.stat === 'damage' ? harm : 0, effect.stat === 'horror' ? harm : 0)
      break
    }
    case 'split-rolled-harm': {
      const { value } = rollDie(game)
      game.log.push('Rolled ' + value)
      ask(game, 'Split ' + value + ' between damage and horror', Array.from({ length: value + 1 }, (_, horror) =>
        choice('TextLabel', (value - horror) + ' damage, ' + horror + ' horror',
          { tag: 'ResolveHeadlineSplit', contents: [value - horror, horror] }),
      ))
      break
    }
    case 'doom-here':
      if (investigator.space) {
        game.queue = [
          { tag: 'PlaceDoomInOrder', contents: Array<string>(effect.amount).fill(investigator.space) },
          { tag: 'AdvanceCardEffect' }, ...(game.queue ?? []),
        ]
      } else advanceEncounter(game, investigator)
      break
    case 'remove-doom': {
      const space = game.board.spaces[investigator.space ?? '']
      const neighborhood = space?.neighborhood ? game.board.neighborhoods[space.neighborhood] : undefined
      const targets = (effect.scope === 'here' ? (space ? [space.id] : []) : neighborhood?.spaces ?? [])
        .filter(id => game.board.spaces[id].doom > 0 && (effect.scope !== 'other' || id !== space.id)).sort()
      if (targets.length > 1) {
        ask(game, 'Choose a space to take doom from', targets.map(id =>
          choice('SpaceLabel', id, { tag: 'RemoveEncounterDoom', contents: [id, effect.amount] }),
        ))
      } else {
        if (targets.length) removeDoom(game, targets[0], effect.amount)
        advanceEncounter(game, investigator)
      }
      break
    }
    case 'become-delayed':
      investigator.delayed = true
      advanceEncounter(game, investigator)
      break
    case 'gain-special': {
      const deck = game.specialDeck ?? []
      const card = deck.find(id => game.cards[id] === effect.code)
      if (card !== undefined) {
        deck.splice(deck.indexOf(card), 1)
        attachAsset(game, investigator, card)
        game.log.push('@' + investigator.id + ' gains ' + cardName(game.cards[card]))
        if (effect.code === 'abandoned-luggage') {
          for (const item of game.coreDrawPiles?.item.splice(0, 2) ?? []) {
            game.assets[item] = { card: item, owner: investigator.id, damage: 0, horror: 0, flipped: true, attachedTo: card }
          }
        }
      }
      advanceEncounter(game, investigator)
      break
    }
    case 'retire':
      defeatInvestigator(game, investigator, 'Retired')
      break
    case 'spawn-monster': {
      const at = effect.at === 'here' ? investigator.space : unstableSpace(game)
      if (at) {
        game.queue = [{ tag: 'AdvanceCardEffect' }, ...(game.queue ?? [])]
        spawnMonster(game, at, effect.exhausted)
      } else advanceEncounter(game, investigator)
      break
    }
    case 'spawn-clue':
      game.queue = [{ tag: 'AdvanceCardEffect' }, ...(game.queue ?? [])]
      spawnClue(game)
      break
    case 'move-up-to':
      game.moving = effect.steps
      moveQuestion(game, investigator)
      break
    case 'lose-money':
      investigator.money = Math.max(0, investigator.money - effect.amount)
      advanceEncounter(game, investigator)
      break
    case 'craps': {
      const first = rollDie(game).value
      const second = rollDie(game).value
      const total = first + second
      game.log.push('@' + investigator.id + ' rolls ' + first + ' and ' + second + ' (' + total + ')')
      if (total === 7 || total === 11) investigator.money += 5
      else if (total === 2 || total === 3 || total === 12) investigator.money = Math.max(0, investigator.money - 3)
      advanceEncounter(game, investigator)
      break
    }
    case 'rumor-discard-offer':
      if (investigator.clues > 0) {
        ask(game, 'Spend a clue to discard the rumor?', [
          choice('InvestigatorLabel', investigator.id, { tag: 'PayToDiscardRumor' }),
          choice('TextLabel', 'Keep the rumor', { tag: 'KeepRumor' }),
        ])
      } else keepRumor(game, investigator)
      break
    case 'ignore-rumor':
      game.rumorIgnored = true
      advanceEncounter(game, investigator)
      break
    case 'gain': {
      const amount = effect.amount === 'successes' ? game.encounterTestSuccesses ?? 0 : effect.amount
      investigator[effect.resource] += amount
      game.log.push('@' + investigator.id + ' gains ' + amount + ' ' + effect.resource)
      advanceEncounter(game, investigator)
      break
    }
    case 'blessed':
    case 'cursed': {
      gainCondition(game, investigator, effect.kind)
      advanceEncounter(game, investigator)
      break
    }
    case 'may-pay':
    case 'repeat-pay':
      if (!canPay(game, investigator, effect.cost)) {
        advanceEncounter(game, investigator)
        break
      }
      ask(game, 'Pay the cost?', [
        choice('TextLabel', costLabel(effect.cost), { tag: 'ChooseEncounterEffect', contents: 0 }),
        choice('DoneLabel', 'Decline', { tag: 'SkipEncounterEffect' }),
      ])
      break
    case 'choose': {
      const choices = effect.options.flatMap(({ label, cost }, index) =>
        !cost || canPay(game, investigator, cost) ? [choice('TextLabel', label, { tag: 'ChooseEncounterEffect', contents: index })] : [],
      )
      if (choices.length) ask(game, 'Choose one', choices)
      else advanceEncounter(game, investigator)
      break
    }
    case 'buy':
      promptPurchase(game, investigator, effect)
      break
    case 'acquire':
      promptAcquisition(game, investigator, effect)
      break
    case 'focus':
      if (skills.some(skill => !investigator.focus[skill])) focusQuestion(game, investigator)
      else advanceEncounter(game, investigator)
      break
    case 'discard-focus': {
      const focused = skills.filter(skill => !!investigator.focus[skill])
      if (focused.length) ask(game, 'Discard a focus', focused.map(skill =>
        choice('SkillLabel', skill, { tag: 'DiscardEncounterFocus', contents: skill }),
      ))
      else advanceEncounter(game, investigator)
      break
    }
    case 'trade-remnant':
      ask(game, 'Spend 1 remnant to gain $3?', [
        ...(investigator.remnants ? [choice('TextLabel', 'Spend 1 remnant', { tag: 'TradeRemnant' })] : []),
        choice('DoneLabel', 'Continue', { tag: 'FinishEncounter' }),
      ])
      break
    case 'test': {
      const deputy = game.phase === 'EncounterPhase' && effect.skill === 'Observation' &&
        investigator.assets.some(card => game.cards[card] === 'deputy-of-arkham')
      game.test = {
        investigator: investigator.id, kind: { tag: game.headline ? 'OtherTest' : 'EncounterTest' },
        skill: effect.skill, modifier: deputy ? (effect.modifier ?? 0) + 1 : effect.modifier, step: 'DeterminePool', dice: [],
      }
      const pool = testPool(game, investigator, game.test)
      ask(game, 'Roll ' + pool + ' dice', [choice('TextLabel', 'Roll dice', { tag: 'RollEncounterTest' })])
      break
    }
    default:
      if (game.encounter?.deck.tag === 'AnomalyDeck') {
        ask(game, 'Encounter resolved', [choice('DoneLabel', 'Continue', { tag: 'FinishEncounter' })])
      } else if (!game.headline) finishEncounter(game)
      else if (game.headline.asked || game.headline.reckoning) discardHeadline(game)
      else ask(game, 'Headline read', [choice('DoneLabel', 'Continue', { tag: 'FinishHeadline' })])
  }
}

function applyCardHarm(game: AzathothGame, investigator: Investigator, damage: number, horror: number, defeatMonster?: number) {
  if (damage === 0 && horror === 0) {
    if (defeatMonster !== undefined) discardMonster(game, defeatMonster)
    advanceEncounter(game, investigator)
    return
  }
  const card = game.headline?.card ?? game.encounter?.card
  if (card === undefined) throw new Error('No source for card harm')
  promptHarm(game, investigator, {
    source: cardName(game.cards[card]), damage, horror, resume: 'encounter', defeatMonster,
  }, 'damage')
}

function matchesAssetType(game: AzathothGame, card: number, type: 'item' | 'spell') {
  const code = game.cards[card]
  const def = coreCard(game, card)
  if (def) return def.deck === type
  return type === 'spell' ? code === 'storm-of-spirits'
    : ['gabriel', 'wrench', 'ace-of-swords', 'heirloom-of-hyperborea', 'wooden-homunculus',
      'abandoned-luggage', 'contraband-whiskey', 'service-piece', 'ace-of-rods', 'the-moon',
      'becky', 'handcuffs', 'motorcycle', 'jennys-twin-45s', 'chicago-typewriter', 'ol-boiler',
      'king-in-yellow', 'the-tower'].includes(code)
}

function headlineDiscardCandidates(
  game: AzathothGame, investigator: Investigator, effect: Extract<EncounterEffect, { kind: 'discard-or-harm' }>,
) {
  return investigator.assets.filter(card => effect.card === undefined
    ? matchesAssetType(game, card, effect.assetType) : card === effect.card)
}

function discardHeadlineAsset(game: AzathothGame, investigator: Investigator, card: number) {
  discardAsset(game, investigator, card)
  advanceEncounter(game, investigator)
}

function resolveWildAnimal(game: AzathothGame, investigator: Investigator, card: number) {
  const monster = game.monsters[card]
  const hp = monsterDefinition(game.cards[card]).health
  applyCardHarm(game, investigator, Math.max(0, hp - monster.damage), 0, card)
}

function discardMonster(game: AzathothGame, card: number) {
  delete game.monsters[card]
  game.monsterDeck ??= []
  game.monsterDeck.unshift(card)
  game.log.push(cardName(game.cards[card]) + ' is defeated')
}

type Acquisition = Extract<EncounterEffect, { kind: 'acquire' }>
type Recovery = Extract<EncounterEffect, { kind: 'recover' | 'recover-both' }>

function coreCard(game: AzathothGame, id: number) {
  return coreDrawCards[game.cards[id] as CoreDrawCode]
}

function matchesAcquisition(game: AzathothGame, id: number, effect: Acquisition) {
  const def = coreCard(game, id)
  if (def?.deck !== effect.pile || (effect.trait && !('traits' in def && (def.traits as readonly string[]).includes(effect.trait)))) return false
  if (effect.minValue === undefined && effect.maxValue === undefined) return true
  return 'value' in def && typeof def.value === 'number' &&
    def.value >= (effect.minValue ?? 0) && def.value <= (effect.maxValue ?? Infinity)
}

function promptAcquisition(game: AzathothGame, investigator: Investigator, effect: Acquisition) {
  const piles = game.coreDrawPiles
  if (!piles) {
    game.status = 'Preview complete'
    game.log.push('This save predates the asset deck setup.')
    return
  }
  if (effect.pile !== 'item') {
    acquireEncounterAsset(game, investigator, null)
    return
  }
  const matches = piles.display.filter(id => matchesAcquisition(game, id, effect))
  ask(game, 'Gain an item', [
    ...matches.map(id => choice('CardLabel', id, { tag: 'GainEncounterAsset', contents: id })),
    choice('TextLabel', 'Draw from the item deck', { tag: 'GainEncounterAsset', contents: null }),
  ])
}

function acquireEncounterAsset(game: AzathothGame, investigator: Investigator, fromDisplay: number | null) {
  const effect = game.encounterEffects?.[0]
  const piles = game.coreDrawPiles
  if (effect?.kind !== 'acquire' || !piles) throw new Error('Missing asset acquisition')
  let gained: number
  if (fromDisplay !== null) {
    if (!piles.display.includes(fromDisplay) || !matchesAcquisition(game, fromDisplay, effect)) {
      throw new Error('Invalid asset acquisition')
    }
    gained = fromDisplay
    piles.display = piles.display.filter(id => id !== gained)
  } else {
    const deck = piles[effect.pile]
    const index = deck.findIndex(id => matchesAcquisition(game, id, effect))
    if (index === -1) {
      advanceEncounter(game, investigator)
      return
    }
    gained = deck[index]
    const skipped = shuffleCards(game.seed!, deck.slice(0, index))
    game.seed = skipped.seed
    piles[effect.pile] = [...deck.slice(index + 1), ...skipped.cards]
  }
  attachAsset(game, investigator, gained)
  refillDisplay(piles)
  game.log.push('@' + investigator.id + ' gains ' + cardName(game.cards[gained]))
  const afterGain: EncounterEffect[] = game.cards[gained] === 'leland-williams'
    ? [{ kind: 'acquire', pile: 'item', trait: 'Curio' }]
    : []
  advanceEncounter(game, investigator, afterGain)
}

function recoveryAmounts(effect: Recovery) {
  return effect.kind === 'recover-both' ? [effect.health, effect.sanity] as const
    : effect.harm === 'damage' ? [effect.amount, 0] as const : [0, effect.amount] as const
}

function promptRecovery(game: AzathothGame, investigator: Investigator, effect: Recovery) {
  if (effect.selfOnly) {
    recoverEncounterTarget(game, investigator, null)
    return
  }
  const targets = injuredRecoveryTargets(game, investigator, recoveryAmounts(effect))
  if (targets.length < 2) {
    if (targets.length === 0) advanceEncounter(game, investigator)
    else recoverEncounterTarget(game, investigator, targets[0])
    return
  }
  ask(game, 'Choose who recovers', targets.map(id => id === null
    ? choice('InvestigatorLabel', investigator.id, { tag: 'RecoverEncounterTarget', contents: null })
    : choice('CardLabel', id, { tag: 'RecoverEncounterTarget', contents: id }),
  ))
}

function injuredRecoveryTargets(game: AzathothGame, investigator: Investigator, [health, sanity]: readonly [number, number]) {
  const hurt = (target: { damage: number; horror: number }) =>
    (health > 0 && target.damage > 0) || (sanity > 0 && target.horror > 0)
  const targets: (number | null)[] = hurt(investigator) ? [null] : []
  for (const id of investigator.assets) {
    if ((coreCard(game, id)?.deck === 'ally' || ['stray-cat', 'stray-dog', 'daniel-chesterfield'].includes(game.cards[id])) &&
      hurt(game.assets[id])) targets.push(id)
  }
  return targets
}

function recoverEncounterTarget(game: AzathothGame, investigator: Investigator, card: number | null) {
  const effect = game.encounterEffects?.[0]
  if (effect?.kind !== 'recover' && effect?.kind !== 'recover-both') throw new Error('Missing recovery')
  recoverHarm(game, investigator, card, recoveryAmounts(effect))
  advanceEncounter(game, investigator)
}

function recoverHarm(game: AzathothGame, investigator: Investigator, card: number | null, [health, sanity]: readonly [number, number]) {
  const target = card === null ? investigator : game.assets[card]
  const healed = Math.min(health, target.damage)
  const calmed = Math.min(sanity, target.horror)
  target.damage -= healed
  target.horror -= calmed
  const name = card === null ? '@' + investigator.id : cardName(game.cards[card])
  if (healed > 0) game.log.push(name + ' recovers ' + healed + ' damage')
  if (calmed > 0) game.log.push(name + ' recovers ' + calmed + ' horror')
}

function recoverAfterAction(game: AzathothGame, investigator: Investigator, stat: HarmStat, amount: number) {
  const amounts = stat === 'damage' ? [amount, 0] as const : [0, amount] as const
  const targets = injuredRecoveryTargets(game, investigator, amounts)
  if (targets.length < 2) {
    if (targets.length) recoverHarm(game, investigator, targets[0], amounts)
    actionTurn(game, investigator)
    return
  }
  ask(game, 'Choose who recovers', targets.map(id => id === null
    ? choice('InvestigatorLabel', investigator.id, { tag: 'RecoverWithItem', contents: [stat, null, amount] })
    : choice('CardLabel', id, { tag: 'RecoverWithItem', contents: [stat, id, amount] }),
  ))
}

function promptPurchase(game: AzathothGame, investigator: Investigator, effect: Extract<EncounterEffect, {kind: 'buy'}>) {
  const piles = game.coreDrawPiles
  if (!piles) {
    game.status = 'Preview complete'
    game.log.push('This save predates the item display setup.')
    return
  }
  const bought = game.encounterPurchases ?? 0
  const strike = game.rumor && game.cards[game.rumor.card] === 'truckers-strike-leads-to-shortages' && !game.rumorIgnored
  if (strike && !effect.rumorChecked) {
    const buy = { ...effect, rumorChecked: true }
    advanceEncounter(game, investigator, [{
      kind: 'choose', options: [
        { label: 'Test influence −1 to ignore it this round', effects: [
          { kind: 'test', skill: 'Influence', modifier: -1, onPass: [{ kind: 'ignore-rumor' }] }, buy,
        ] },
        { label: 'Buy at the raised prices', effects: [buy] },
      ],
    }])
    return
  }
  if (effect.limit !== undefined && bought >= effect.limit) {
    advanceBuying(game, investigator, effect)
    return
  }
  const options = piles.display.flatMap(card => {
    const def = coreDrawCards[game.cards[card] as CoreDrawCode]
    if (def?.deck !== 'item' || !(def.traits as readonly string[]).includes(effect.trait)) return []
    const value = def.value + (strike ? 2 : 0)
    const price = effect.halfPrice ? Math.ceil(value / 2) : value
    if (price > investigator.money) return []
    return [choice('CardLabel', card, { tag: 'BuyDisplayCard', contents: { card, price } })]
  })
  ask(game, 'Buy from the display', [
    choice('DoneLabel', 'Done', { tag: 'FinishBuying' }),
    ...options,
  ])
}

function advanceBuying(game: AzathothGame, investigator: Investigator, effect: Extract<EncounterEffect, {kind: 'buy'}>) {
  const bought = game.encounterPurchases ?? 0
  game.encounterPurchases = undefined
  advanceEncounter(game, investigator, bought > 0 ? effect.ifBought : undefined)
}

function promptDisplayCycle(game: AzathothGame, investigator: Investigator, remaining: number) {
  const effect = game.encounterEffects?.[0]
  if (effect?.kind !== 'buy' || !game.coreDrawPiles) throw new Error('Missing display purchase')
  if (remaining === 0 || game.coreDrawPiles.display.length === 0) {
    advanceBuying(game, investigator, effect)
    return
  }
  ask(game, 'You may discard a card from the display', [
    choice('DoneLabel', 'Done', { tag: 'FinishBuying', contents: 0 }),
    ...game.coreDrawPiles.display.map(card =>
      choice('CardLabel', card, { tag: 'CycleDisplayCard', contents: { card, remaining: remaining - 1 } }),
    ),
  ])
}

function advanceEncounter(game: AzathothGame, investigator: Investigator, prepend: EncounterEffect[] = []) {
  game.encounterEffects = [...prepend, ...(game.encounterEffects?.slice(1) ?? [])]
  nextEncounterEffect(game, investigator)
}

function canPay(game: AzathothGame, investigator: Investigator, cost: EncounterCost) {
  if (cost.kind === 'delay') return !investigator.delayed
  if (cost.kind === 'dark-pact') return investigateCondition(game, investigator, true) === undefined
  return investigator[cost.kind] >= cost.amount
}

function costLabel(cost: EncounterCost) {
  if (cost.kind === 'delay') return 'Become delayed'
  if (cost.kind === 'dark-pact') return 'Gain a DARK PACT'
  if (cost.kind === 'money') return 'Spend $' + cost.amount
  if (cost.kind === 'clues') return 'Spend ' + cost.amount + (cost.amount === 1 ? ' clue' : ' clues')
  return 'Spend ' + cost.amount + (cost.amount === 1 ? ' remnant' : ' remnants')
}

function chooseEncounterEffect(game: AzathothGame, investigator: Investigator, index: number) {
  const effect = game.encounterEffects?.[0]
  const option = effect?.kind === 'may-pay' ? { cost: effect.cost, effects: effect.then }
    : effect?.kind === 'repeat-pay' ? { cost: effect.cost, effects: [...effect.then, effect] }
    : effect?.kind === 'choose' ? effect.options[index] : undefined
  if (!option) throw new Error('No encounter effect choice')
  const { cost } = option
  if (cost) {
    if (!canPay(game, investigator, cost)) throw new Error('Cannot pay encounter cost')
    if (cost.kind === 'delay') investigator.delayed = true
    else if (cost.kind === 'dark-pact') gainCondition(game, investigator, 'dark-pact')
    else investigator[cost.kind] -= cost.amount
    game.log.push('@' + investigator.id + ' pays: ' + costLabel(cost))
  }
  advanceEncounter(game, investigator, option.effects)
}

function rollDie(game: AzathothGame) {
  const roll = drawInt(game.seed ?? String(randomInt(0, 2 ** 30 + 1)), 1, 6)
  game.seed = roll.seed
  return { value: roll.value }
}

function focusLimit(game: AzathothGame, investigator: Investigator) {
  const printed = investigatorDefs[investigator.id].focusLimit
  return printed === null ? null : printed +
    investigator.assets.filter(card => ['deputy-of-arkham', 'the-moon', 'synergy'].includes(game.cards[card])).length
}

function focusCount(investigator: Investigator) {
  return Object.values(investigator.focus).reduce((total, held) => total + held, 0)
}

function testPool(game: AzathothGame, investigator: Investigator, effect: { skill: Skill; modifier?: number; assetDice?: number }) {
  const limit = focusLimit(game, investigator)
  const analyticalMind = (effect.skill === 'Will' || effect.skill === 'Observation') &&
    limit !== null && focusCount(investigator) >= limit && investigator.assets.some(card => game.cards[card] === 'analytical-mind')
  return Math.max(1, investigatorDefs[investigator.id].skills[effect.skill] +
    (effect.modifier ?? 0) + (effect.assetDice ?? 0) + Number(analyticalMind))
}

const strengthWeapons: Partial<Record<CardCode, [dice: number, hands: number]>> = {
  becky: [4, 2], 'chicago-typewriter': [4, 2], 'jennys-twin-45s': [3, 2], 'service-piece': [2, 1],
  '38-revolver': [2, 1], '45-automatic': [3, 1], '45-thompson': [5, 2], knife: [1, 1],
}

function promptTestEquipment(game: AzathothGame, investigator: Investigator) {
  const test = game.test!
  const eligible = investigator.assets.flatMap(card => {
    const code = game.cards[card]
    if (test.attackTarget !== undefined && test.skill === 'Strength') {
      const weapon = strengthWeapons[code as CardCode]
      return weapon ? [{ card, dice: weapon[0], hands: weapon[1] }] : []
    }
    const kind = test.scenarioAction?.kind
    if (kind === 'Research' && code === 'magnifying-glass') return [{ card, dice: 1, hands: 1 }]
    if (kind === 'Research' && code === 'occult-scripture') return [{ card, dice: 2, hands: 1 }]
    if (kind === 'Ward' && code === 'otherworld-codex') return [{ card, dice: 3, hands: 2 }]
    if (kind === 'Ward' && code === 'secret-page') return [{ card, dice: 2, hands: 1 }]
    if (test.evade && test.skill === 'Observation' && code === 'leather-coat') return [{ card, dice: 1, hands: 0 }]
    return []
  })
  test.chosenAssets ??= eligible.filter(asset => asset.hands === 0).map(asset => asset.card)
  const chosen = eligible.filter(asset => test.chosenAssets!.includes(asset.card))
  const hands = chosen.reduce((sum, asset) => sum + asset.hands, 0)
  test.assetDice = chosen.reduce((sum, asset) => sum + asset.dice, 0)
  ask(game, 'Roll ' + testPool(game, investigator, test) + ' dice', [
    choice('TextLabel', 'Roll dice', { tag: 'RollEncounterTest' }),
    ...eligible.filter(asset => test.chosenAssets!.includes(asset.card) || hands + asset.hands <= 2)
      .map(asset => choice('CardLabel', asset.card, { tag: 'ToggleTestAsset', contents: asset.card })),
  ])
}

function rollEncounterTest(game: AzathothGame, investigator: Investigator) {
  const test = game.test
  if (!test) throw new Error('Missing test')
  test.dice = Array.from({ length: testPool(game, investigator, test) }, () => rollTestDie(game, investigator))
  test.step = 'ManipulateDice'
  askForRerolls(game, investigator)
}

function rollTestDie(game: AzathothGame, investigator: Investigator) {
  const die = rollDie(game)
  if (game.test?.scenarioAction?.kind === 'Research' &&
    investigator.assets.some(card => game.cards[card] === 'it-all-comes-together')) die.value++
  return die
}

function askForRerolls(game: AzathothGame, investigator: Investigator) {
  const choices = [choice('DoneLabel', 'Finish test', { tag: 'FinishEncounterTest' })]
  const cat = investigator.assets.find(card => game.cards[card] === 'stray-cat')
  if (game.test?.evade && cat !== undefined) {
    choices.push(choice('TextLabel', 'Stray Cat: discard to add two successes', { tag: 'UseStrayCat', contents: cat }))
  }
  if (game.test?.dice.length) {
    const hood = game.board.spaces[investigator.space ?? '']?.neighborhood
    const localClues = hood ? game.board.neighborhoods[hood].clues : 0
    if (investigator.id === 'minh-thi-phan' && investigator.lastAllAroundYouRound !== game.round && localClues > 0) {
      const amount = Math.min(localClues, game.test.dice.length)
      choices.push(choice('TextLabel', 'All Around You: reroll up to ' + amount + ' dice',
        { tag: 'UseAllAroundYou', contents: amount }))
    }
    const izzie = investigator.assets.find(card =>
      game.cards[card] === 'search-for-izzie' && game.assets[card].usedInRound !== game.round,
    )
    if (izzie !== undefined) choices.push(choice('TextLabel', 'Search for Izzie: suffer one damage and one horror to reroll',
      { tag: 'UseSearchForIzzie', contents: izzie }))
    const daniel = investigator.assets.find(card =>
      game.cards[card] === 'daniel-chesterfield' && game.assets[card].usedInRound !== game.round,
    )
    if (daniel !== undefined) choices.push(choice('TextLabel', 'Daniel Chesterfield: reroll any number of dice, then gain a DARK PACT',
      { tag: 'UseDanielChesterfield', contents: daniel }))
    for (const card of investigator.assets) {
      const code = game.cards[card]
      if (game.assets[card].usedInRound === game.round ||
        (code !== 'the-tower' && (code !== 'wooden-homunculus' || game.test.attackTarget === undefined))) continue
      const name = cardName(code)
      choices.push(
        choice('TextLabel', name + ': reroll one die', { tag: 'HomunculusReroll', contents: [card, false] }),
        choice('TextLabel', name + ': reroll all dice', { tag: 'HomunculusReroll', contents: [card, true] }),
      )
    }
    for (const skill of skills) {
      if (investigator.focus[skill]) choices.push(choice('SkillLabel', skill, {
        tag: 'SpendForReroll', contents: { kind: 'focus', skill },
      }))
    }
    if (investigator.clues > 0) choices.push(choice('TextLabel', 'Spend a clue to reroll a die', {
      tag: 'SpendForReroll', contents: { kind: 'clue' },
    }))
    for (const card of investigator.assets) {
      if (game.cards[card] === 'rabbits-foot' && game.assets[card].usedInRound !== game.round) {
        choices.push(choice('CardLabel', card, { tag: 'SpendForReroll', contents: { kind: 'free', card } }))
      }
    }
  }
  ask(game, 'Modify your dice', choices)
}

function promptSpecialReroll(game: AzathothGame, investigator: Investigator, source: SpecialRerollSource, left: number) {
  if (left <= 0) {
    finishSpecialReroll(game, investigator, source)
    return
  }
  ask(game, 'Choose a die to reroll (' + left + ' left)', [
    choice('DoneLabel', 'Done rerolling', { tag: 'FinishSpecialReroll', contents: source }),
    ...game.test!.dice.map((die, index) =>
      choice('DieLabel', [index, die.value], { tag: 'RerollSpecialDie', contents: [source, left, index] }),
    ),
  ])
}

function finishSpecialReroll(game: AzathothGame, investigator: Investigator, source: SpecialRerollSource) {
  if (source === 'daniel-chesterfield' && investigateCondition(game, investigator, true) === undefined) {
    gainCondition(game, investigator, 'dark-pact')
  }
  finishReroll(game, investigator, source === 'ace-of-rods' || source === 'dressed-to-the-nines')
}

function finishReroll(game: AzathothGame, investigator: Investigator, spentFocus: boolean) {
  if (spentFocus && investigator.assets.some(id => game.cards[id] === 'ace-of-swords')) {
    ask(game, 'Ace of Swords: recover one sanity?', [
      choice('TextLabel', 'Recover one sanity', { tag: 'AceOfSwords', contents: true }),
      choice('DoneLabel', 'Skip', { tag: 'AceOfSwords', contents: false }),
    ])
  } else askForRerolls(game, investigator)
}

function discardAsset(game: AzathothGame, investigator: Investigator, card: number) {
  investigator.assets = investigator.assets.filter(id => id !== card)
  delete game.assets[card]
  for (const asset of Object.values(game.assets)) {
    if (asset.attachedTo === card) discardAsset(game, investigator, asset.card)
  }
  const def = coreCard(game, card)
  if (Object.hasOwn(encounterSpecials, game.cards[card])) {
    game.specialDeck = [card, ...(game.specialDeck ?? [])]
  } else if (game.coreDrawPiles && def && def.deck !== 'headline') {
    game.coreDrawPiles[def.deck].push(card)
  } else {
    game.returnedAssets ??= { conditions: [], starting: [] }
    const code = game.cards[card]
    const pile = code === 'blessed' || isDarkPact(code) ? game.returnedAssets.conditions : game.returnedAssets.starting
    pile.unshift(card)
  }
}

function resolveEncounterTest(game: AzathothGame, investigator: Investigator) {
  const test = game.test
  if (!test) throw new Error('Missing test')
  test.step = 'TestResolved'
  const blessed = investigator.assets.find(id => game.cards[id] === 'blessed')
  const cursed = blessed !== undefined && game.assets[blessed].flipped
  const threshold = cursed || investigator.id === 'rex-murphy' ? 6 : blessed === undefined ? 5 : 4
  const successes = test.dice.filter(die => die.value >= threshold).length + (test.bonusSuccesses ?? 0)
  const passed = successes > 0
  game.encounterTestSuccesses = successes
  if (blessed !== undefined && passed === cursed) discardAsset(game, investigator, blessed)
  game.log.push('@' + investigator.id + (passed ? ' passes' : ' fails') + ' the ' + test.skill + ' test')
  const next: Command = !passed && investigator.id === 'rex-murphy'
    ? { tag: 'OfferRexFocus', contents: 'test' } : { tag: 'ContinueEncounterTest' }
  ask(game, passed ? 'Test passed' : 'Test failed', [choice('DoneLabel', 'Continue', next)])
}

function continueEncounterTest(game: AzathothGame, investigator: Investigator) {
  const scenarioAction = game.test?.scenarioAction
  if (scenarioAction) {
    const successes = game.encounterTestSuccesses ?? 0
    game.test = null
    game.encounterTestSuccesses = undefined
    if (scenarioAction.kind === 'Ward') {
      const space = game.board.spaces[scenarioAction.space]
      const removed = removeDoom(game, space.id, successes)
      if (removed >= 2) investigator.remnants++
      if (removed > 0) game.log.push('@' + investigator.id + ' removes ' + removed + ' doom from ' + space.name)
    } else if (scenarioAction.kind === 'ElderSign') {
      const awakening = game.codex.find(card => card.number === 8 && card.flipped)
      if (successes > 0 && game.sheetClues > 0 && awakening) {
        game.sheetClues--
        awakening.tokens.clues = (awakening.tokens.clues ?? 0) + 1
        if (awakening.tokens.clues >= 5) {
          finishFuture(game, 'Won')
          return
        }
      }
    } else if (scenarioAction.kind === 'HealingWords') {
      recoverAfterAction(game, investigator, 'damage', successes)
      return
    } else if (scenarioAction.kind === 'Gravedigger' || scenarioAction.kind === 'ServerAtVelmas' ||
      scenarioAction.kind === 'MerchantTalent') {
      if (successes > 0) {
        investigator.money += 2
        const name = scenarioAction.kind === 'MerchantTalent' ? cardName(scenarioAction.code)
          : scenarioAction.kind === 'Gravedigger' ? 'Gravedigger' : "Server at Velma's"
        game.log.push('@' + investigator.id + ' gains 2 dollars from ' + name)
      }
      if (scenarioAction.kind === 'MerchantTalent') offerGatherReactions(game, investigator)
      else finishGatherResources(game, investigator)
      return
    } else if (scenarioAction.kind === 'OpenLuggage') {
      if (successes > 0) {
        for (const item of Object.values(game.assets)) {
          if (item.attachedTo !== scenarioAction.card) continue
          item.attachedTo = undefined
          item.flipped = false
          investigator.assets.push(item.card)
        }
        discardAsset(game, investigator, scenarioAction.card)
      }
    } else {
      const max = Math.min(successes, investigator.clues)
      if (max > 0) {
        ask(game, 'Research clues', Array.from({ length: max + 1 }, (_, amount) =>
          choice('AmountLabel', amount, { tag: 'ResearchClues', contents: amount }),
        ))
        return
      }
    }
    actionTurn(game, investigator)
    return
  }
  if (game.test?.evade) {
    const successes = game.encounterTestSuccesses ?? 0
    game.test = null
    game.encounterTestSuccesses = undefined
    resolveEvade(game, investigator, successes)
    return
  }
  const target = game.test?.attackTarget
  if (target !== undefined) {
    resolveAttackDamage(game, investigator, target, game.encounterTestSuccesses ?? 0)
    return
  }
  const effect = game.encounterEffects?.[0]
  if (effect?.kind !== 'test') throw new Error('Missing encounter test')
  const legacyReward: EncounterEffect[] = effect.reward === 'remnant' ? [{ kind: 'gain', resource: 'remnants', amount: 1 }]
    : effect.reward === 'blessed' ? [{ kind: 'blessed' }] : []
  const successes = game.encounterTestSuccesses ?? 0
  const branch = successes >= 3 && effect.onThreePlus ? effect.onThreePlus
    : successes > 0 ? effect.onPass ?? legacyReward : effect.onFail ?? []
  game.test = null
  advanceEncounter(game, investigator, branch)
}

function beginAttackTest(game: AzathothGame, investigator: Investigator, card: number, skill: 'Strength' | 'Lore', castBonus = 0) {
  const modifier = monsterDefinition(game.cards[card]).attackModifier + castBonus
  game.test = {
    investigator: investigator.id, kind: { tag: 'OtherTest' }, skill, modifier,
    attackTarget: card, step: 'DeterminePool', dice: [],
  }
  promptTestEquipment(game, investigator)
}

function beginEvadeTest(game: AzathothGame, investigator: Investigator, modifier: number, skill: 'Observation' | 'Lore' = 'Observation') {
  game.test = {
    investigator: investigator.id, kind: { tag: 'OtherTest' }, skill,
    modifier, evade: true, step: 'DeterminePool', dice: [],
  }
  promptTestEquipment(game, investigator)
}

function spellCost(game: AzathothGame, card: number) {
  const def = coreCard(game, card)
  return def?.deck === 'spell' ? def.castHorror : 1
}

function castForTest(game: AzathothGame, investigator: Investigator, spell: TestSpell) {
  const cost = spellCost(game, spell.card)
  const name = cardName(game.cards[spell.card])
  game.log.push('Casting ' + name)
  const options: Choice[] = []
  for (let spent = 0; spent <= Math.min(cost, investigator.remnants); spent++) {
    const rest = cost - spent
    const stats: HarmStat[] = investigator.id === 'agnes-baker' && rest > 0 ? ['horror', 'damage'] : ['horror']
    for (const stat of stats) {
      const remnants = spent ? 'Spend ' + spent + (spent === 1 ? ' remnant' : ' remnants') : ''
      const harm = rest ? (spent ? ' and suffer ' : 'Suffer ') + rest + ' ' + stat : ''
      options.push(choice('TextLabel', remnants + harm, { tag: 'PaySpellCost', contents: [spell, spent, stat] }))
    }
  }
  if (options.length === 1) game.queue = [...options[0].messages, ...(game.queue ?? [])]
  else ask(game, 'Casting ' + name + ' costs ' + cost + ' horror', options)
}

function engagedMonsters(game: AzathothGame, investigator: Investigator) {
  return Object.values(game.monsters).filter(monster =>
    monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id),
  )
}

function exhaustEvadedMonster(game: AzathothGame, card: number) {
  game.monsters[card].state = { tag: 'Exhausted' }
  game.log.push(cardName(game.cards[card]) + ' is evaded')
}

function handcuffsFor(game: AzathothGame, investigator: Investigator, target: number) {
  if (!game.monsters[target] || !monsterDefinition(game.cards[target]).cultist) return undefined
  return investigator.assets.find(card => game.cards[card] === 'handcuffs' && game.assets[card].usedInRound !== game.round)
}

function queueHandcuffs(game: AzathothGame, investigator: Investigator, targets: number[], after: Command) {
  const offers = targets.filter(target => handcuffsFor(game, investigator, target) !== undefined)
  if (!offers.length) return false
  game.queue = [...offers.map<Command>(contents => ({ tag: 'OfferHandcuffs', contents })), after, ...(game.queue ?? [])]
  return true
}

function resolveEvade(game: AzathothGame, investigator: Investigator, successes: number) {
  const engaged = engagedMonsters(game, investigator)
  if (engaged.length && successes >= engaged.length) {
    for (const monster of engaged) exhaustEvadedMonster(game, monster.card)
    investigator.bonusActions = (investigator.bonusActions ?? 0) + 1
    if (queueHandcuffs(game, investigator, engaged.map(monster => monster.card), { tag: 'ContinueActionTurn' })) return
  } else if (successes > 0 && engaged.length) {
    ask(game, 'Choose a monster to evade', engaged.map(monster =>
      choice('MonsterLabel', monster.card, { tag: 'EvadeMonster', contents: [monster.card, successes - 1] }),
    ))
    return
  } else {
    const servant = engaged.find(monster => game.cards[monster.card] === 'abyssal-servant')
    if (servant) {
      const steps = shortestSteps(game.board.borders, servant.space, unstableSpace(game))
      if (steps.length > 1) {
        ask(game, 'Choose where the servant drags you', steps.map(space =>
          choice('SpaceLabel', space, { tag: 'ServantDrag', contents: [servant.card, space] }),
        ))
        return
      }
      servantDrag(game, investigator, servant.card, steps[0])
      return
    }
  }
  actionTurn(game, investigator)
}

function servantDrag(game: AzathothGame, investigator: Investigator, card: number, space?: string) {
  for (const monster of engagedMonsters(game, investigator)) {
    if (monster.card !== card) monster.state = { tag: 'Ready' }
  }
  if (space !== undefined) {
    if (!isBlockedEpicenter(game, space)) enterSpace(game, investigator, space)
    moveMonster(game, investigator, card, space)
  }
  actionTurn(game, investigator)
}

function resolveAttackDamage(game: AzathothGame, investigator: Investigator, card: number, successes: number) {
  game.test = null
  game.encounterTestSuccesses = undefined
  const monster = game.monsters[card]
  const code = game.cards[card]
  const definition = monsterDefinition(code)
  monster.damage += successes
  if (successes > 0) game.log.push(definition.name + ' suffers ' + successes + ' damage')
  if (monster.damage >= definition.health) {
    discardMonster(game, card)
    if (definition.remnant) investigator.remnants++
    if (code === 'high-priest') {
      const spell = game.coreDrawPiles?.spell.shift()
      if (spell !== undefined) {
        attachAsset(game, investigator, spell)
        game.log.push('@' + investigator.id + ' gains ' + cardName(game.cards[spell]))
      }
    }
    if (code === 'swift-byakhee') {
      if (investigator.id === 'michael-mcglen') game.revengeAfterMove = true
      ask(game, "Break away on the byakhee's wings?", [
        choice('TextLabel', 'Disengage all monsters and move up to three spaces', { tag: 'ByakheeMove', contents: true }),
        choice('TextLabel', 'Stay where you are', { tag: 'ByakheeMove', contents: false }),
      ])
      return
    }
    if (investigator.id === 'michael-mcglen') {
      offerRevenge(game)
      return
    }
  }
  if (successes > 0 && queueHandcuffs(game, investigator, [card], { tag: 'ContinueActionTurn' })) return
  actionTurn(game, investigator)
}

function offerRevenge(game: AzathothGame) {
  game.revengeAfterMove = undefined
  ask(game, 'Use an ability?', [
    choice('DoneLabel', 'Skip', { tag: 'ContinueActionTurn' }),
    choice('TextLabel', 'Out for Revenge', { tag: 'OutForRevenge' }),
  ])
}

function finishMovement(game: AzathothGame, investigator: Investigator) {
  game.moving = 0
  game.motorcyclePaidStep = undefined
  game.remainingPaidMoveSteps = undefined
  if (game.encounterEffects?.[0]?.kind === 'move-up-to') {
    advanceEncounter(game, investigator)
    return
  }
  if (game.revengeAfterMove) {
    offerRevenge(game)
    return
  }
  if (game.movingForAction) {
    game.movingForAction = undefined
    const boiler = investigator.assets.find(card => game.cards[card] === 'ol-boiler')
    if (boiler !== undefined && engagedMonsters(game, investigator).length) {
      ask(game, 'Use an ability?', [
        choice('DoneLabel', 'Skip', { tag: 'ContinueActionTurn' }),
        choice('TextLabel', "Ol' Boiler: two damage to a monster and two to itself", { tag: 'UseBoiler', contents: boiler }),
      ])
      return
    }
  }
  actionTurn(game, investigator)
}

function actionAllowance(game: AzathothGame, investigator: Investigator) {
  return 2 + (investigator.bonusActions ?? 0) + investigator.assets.filter(card => game.cards[card] === 'pocket-watch').length
}

function actionTurn(game: AzathothGame, investigator: Investigator) {
  if (game.pendingAfterCast) {
    game.pendingAfterCast = undefined
    if (investigator.assets.some(card => game.cards[card] === 'heirloom-of-hyperborea') &&
      focusableSkills(game, investigator).length) {
      ask(game, 'Heirloom of Hyperborea: focus one skill?', [
        choice('TextLabel', 'Focus one skill', { tag: 'HeirloomFocus' }),
        choice('DoneLabel', 'Skip', { tag: 'ContinueActionTurn' }),
      ])
      return
    }
  }
  if (investigator.actionsTaken >= actionAllowance(game, investigator)) {
    beginMonsterPhase(game, investigator)
    return
  }
  const endTurn = choice('DoneLabel', 'End turn', { tag: 'EndTurn' })
  if (investigator.delayed) {
    ask(game, 'You are delayed', [choice('TextLabel', 'Stand up (skips this action)', { tag: 'StandUp' }), endTurn])
    return
  }
  const restricted = hasRestrictingMonster(game, investigator)
  const actions: Action[] = restricted ? [] : ['GatherResources', 'Move']
  if (!restricted && investigator.assets.some(card => game.cards[card] === 'first-aid-kit') &&
    injuredRecoveryTargets(game, investigator, [1, 0]).length) actions.push('UseFirstAidKit')
  if (!restricted && investigator.assets.some(card => game.cards[card] === 'grimms-fairy-tales') &&
    injuredRecoveryTargets(game, investigator, [0, 1]).length) actions.push('UseGrimmsFairyTales')
  if (!restricted && investigator.assets.some(card => game.cards[card] === 'healing-words') &&
    injuredRecoveryTargets(game, investigator, [1, 0]).length) actions.push('CastHealingWords')
  if (investigator.id === 'jenny-barnes' && investigator.money < 3) actions.push('TrustFund')
  if (!restricted && investigator.clues > 0) actions.push('Research')
  if (!restricted && investigator.assets.some(card => game.cards[card] === 'abandoned-luggage')) actions.push('OpenLuggage')
  if (!restricted && game.board.spaces[investigator.space ?? '']?.doom > 0) actions.push('Ward')
  if (focusableSkills(game, investigator).length) actions.push('Focus')
  if (Object.values(game.monsters).some(monster => monster.space === investigator.space)) actions.push('Attack')
  if (engagedMonsters(game, investigator).length) actions.push('Evade')
  const space = game.board.spaces[investigator.space ?? '']
  if (!restricted && space) {
    if (game.codex.some(card => card.number === 4 && card.flipped) && space.markers.some(marker => !marker.faceUp)) {
      actions.push('RevealRitualMarker')
    }
    if (game.codex.some(card => card.number === 6 && !card.flipped) &&
      space.markers.some(marker => marker.color === 'blue') && game.sheetClues >= 5) actions.push('StopRitual')
    if (game.codex.some(card => card.number === 7 && card.flipped) &&
      space.markers.some(marker => marker.color === 'red') && game.sheetClues >= 3) actions.push('ErectProtectiveWard')
    if (game.codex.some(card => card.number === 8 && card.flipped) &&
      space.markers.some(marker => marker.color === 'red') && game.board.spaces['the-future']) actions.push('MoveToFuture')
    if (space.id === 'the-future' && game.codex.some(card => card.number === 9)) actions.push('PrepareElderSign')
  }
  const componentLabels: Partial<Record<Action, string>> = {
    RevealRitualMarker: 'Profane Ritual', StopRitual: 'Stop the ritual',
    ErectProtectiveWard: 'Erect a protective ward over Arkham',
    MoveToFuture: 'Move to the future', PrepareElderSign: 'Prepare the Elder Sign ritual',
    OpenLuggage: 'Abandoned Luggage: test observation to open it',
    TrustFund: 'Trust Fund: gain $3',
    UseFirstAidKit: 'First Aid Kit: recover one health',
    UseGrimmsFairyTales: "Grimms' Fairy Tales: recover one sanity",
    CastHealingWords: 'Healing Words: recover health',
  }
  ask(game, 'Choose an action', [
    ...actions.filter(action => !investigator.performed.includes(action)).map(action => {
      const label = componentLabels[action]
      return label ? choice('TextLabel', label, { tag: action }) : choice('ActionLabel', action + 'Action', { tag: action })
    }),
    endTurn,
  ])
}

function focusQuestion(game: AzathothGame, investigator: Investigator) {
  const choices = focusableSkills(game, investigator).map(skill =>
    choice('SkillLabel', skill, { tag: 'FocusSkill', contents: skill }),
  )
  if (game.bonusFocus) choices.push(choice('DoneLabel', 'Skip', { tag: 'DeclineFocus' }))
  ask(game, 'Choose a skill to focus', choices)
}

function focusableSkills(game: AzathothGame, investigator: Investigator) {
  const perSkill = investigator.assets.some(card => game.cards[card] === 'overcome-all-odds') ? 2 : 1
  return skills.filter(skill => (investigator.focus[skill] ?? 0) < perSkill)
}

function offerRexFocus(game: AzathothGame, investigator: Investigator, resume: 'test' | 'encounter') {
  const options = focusableSkills(game, investigator)
  const next: Command = { tag: resume === 'test' ? 'ContinueEncounterTest' : 'AdvanceCardEffect' }
  if (!options.length) {
    game.queue = [next, ...(game.queue ?? [])]
    return
  }
  ask(game, resume === 'test' ? 'Never Give Up: focus one skill' : 'Search for the Truth: focus one skill', [
    choice('DoneLabel', 'Skip', next),
    ...options.map(skill => choice('SkillLabel', skill, { tag: 'GainRexFocus', contents: skill }, next)),
  ])
}

function moveQuestion(game: AzathothGame, investigator: Investigator) {
  const adjacent = Object.keys(game.board.borders[investigator.space ?? ''] ?? {})
    .filter(space => !isBlockedEpicenter(game, space))
  const effect = game.encounterEffects?.[0]
  const paid = game.remainingPaidMoveSteps ?? Number(!!game.motorcyclePaidStep)
  const state: MoveState = {
    investigator: investigator.id, remaining: Math.max(0, game.moving - 1),
    paidSteps: Number(game.moving === 0), maxPaidSteps: paid,
    voluntary: true, ignoringMonsters: effect?.kind === 'move-up-to' && !!effect.ignoringMonsters,
  }
  const choices = (game.moving || (paid > 0 && investigator.money > 0) ? adjacent : []).sort().map(id =>
    choice('SpaceLabel', id, { tag: 'MoveInvestigator', contents: [state, id] }),
  )
  choices.push(choice('DoneLabel', 'Finish moving', { tag: 'FinishMove' }))
  ask(game, game.moving > 0 ? 'Choose an adjacent space' : 'Spend $1 to move one more space?', choices)
}

function enterSpace(game: AzathothGame, investigator: Investigator, space: string, ignoringMonsters = false) {
  investigator.space = space
  let stopped = false
  for (const monster of Object.values(game.monsters)) {
    if (monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id) &&
      monsterDefinition(game.cards[monster.card]).watcher) monster.space = space
    if (!ignoringMonsters && engageOnArrival(game, investigator, monster.card)) stopped = true
  }
  return stopped
}

function isBlockedEpicenter(game: AzathothGame, space: string) {
  return game.codex.some(card => card.number === 7 && !card.flipped) &&
    game.board.spaces[space]?.markers.some(marker => marker.color === 'red')
}

function revealCultists(game: AzathothGame, count: number) {
  const deck = game.monsterDeck ?? []
  const found: number[] = []
  const skipped: number[] = []
  while (deck.length && found.length < count) {
    const card = deck.pop()!
    if (monsterDefinition(game.cards[card]).cultist) found.push(card)
    else skipped.unshift(card)
  }
  const shuffled = shuffleCards(game.seed!, skipped)
  game.seed = shuffled.seed
  game.monsterDeck = [...shuffled.cards, ...deck]
  return found
}

function addProfaneRitualIfReady(game: AzathothGame) {
  if (game.sheetClues < 3 || game.codex.some(card => card.number === 4)) return
  const dejaVu = game.codex.some(card => card.number === 3 && !card.flipped) && !game.dejaVuObjectiveResolved
  const timeUnstuck = game.codex.some(card => card.number === 5 && !card.flipped) &&
    Object.values(game.board.spaces).every(space => !space.markers.length)
  if (!dejaVu && !timeUnstuck) return
  if (dejaVu) game.dejaVuObjectiveResolved = true
  const locations = ['arkham-advertiser', 'black-cave', 'independence-square', 'unvisited-isle', 'velmas-diner']
  const { cards: colors, seed } = shuffleCards(game.seed!, ['blue', 'red', 'white', 'white', 'white'])
  game.seed = seed
  game.codex.push({ number: 4, card: addCard(game, 'archive-4'), flipped: true, tokens: {} })
  for (const [index, space] of locations.entries()) {
    game.board.spaces[space].markers.push({ color: colors[index], faceUp: false })
  }
  game.log.push('Profane Ritual is added to the codex')
}

function revealRitualMarker(game: AzathothGame, investigator: Investigator) {
  const space = game.board.spaces[investigator.space!]
  const index = space.markers.findIndex(marker => !marker.faceUp)
  const marker = space.markers[index]
  const ritual = game.codex.find(card => card.number === 4)!
  game.log.push('Revealed a ' + marker.color + ' marker')
  if (marker.color === 'white') {
    space.markers.splice(index, 1)
    actionTurn(game, investigator)
    return
  }
  marker.faceUp = true
  ritual.tokens[marker.color] = 1
  const continuation: Command[] = [{ tag: 'ContinueActionTurn' }]
  if (ritual.tokens.blue && ritual.tokens.red) {
    for (const location of Object.values(game.board.spaces)) {
      location.markers = location.markers.filter(marker => marker.color === 'blue' || marker.color === 'red')
    }
    continuation.unshift({ tag: 'RemoveProfaneRitual' })
  }
  game.queue = [...continuation, ...(game.queue ?? [])]
  if (marker.color === 'blue') {
    game.codex.push({ number: 6, card: addCard(game, 'archive-6'), flipped: false, tokens: {} })
    const found = revealCultists(game, 2)
    game.queue.unshift(...found.map<Command>(card => ({ tag: 'PlaceMonster', contents: [card, space.id] })))
  } else if (marker.color === 'red') {
    const destroyed = game.codex.some(card => card.number === 6 && card.flipped)
    game.codex.push({ number: 7, card: addCard(game, 'archive-7'), flipped: destroyed, tokens: {} })
    const destinations = Object.keys(game.board.borders[space.id] ?? {}).filter(id => !isBlockedEpicenter(game, id))
    if (!destroyed && destinations.length) {
      ask(game, 'Move one space away from the epicenter', destinations.map(id =>
        choice('SpaceLabel', id, { tag: 'LeaveEpicenter', contents: id }),
      ))
    }
  }
}

function perform(investigator: Investigator, action: Action) {
  investigator.performed.push(action)
  investigator.actionsTaken++
}

function finishGatherResources(game: AzathothGame, investigator: Investigator) {
  game.usedGatherSources = undefined
  game.bonusFocus = investigator.id === 'daniela-reyes'
  if (game.bonusFocus) focusQuestion(game, investigator)
  else actionTurn(game, investigator)
}

function offerGatherReactions(game: AzathothGame, investigator: Investigator) {
  const neighborhood = game.board.spaces[investigator.space ?? '']?.neighborhood
  const available = (code: EncounterSpecial | 'obannion-member') => !game.usedGatherSources?.includes(code) &&
    investigator.assets.find(card => game.cards[card] === code)
  const choices: Choice[] = []
  if (available('obannion-member')) {
    choices.push(choice('TextLabel', "O'Bannion Member: test strength for $2",
      { tag: 'TestMerchantTalent', contents: 'obannion-member' }))
  }
  if (neighborhood === 'rivertown' && available('gravedigger')) {
    choices.push(choice('TextLabel', 'Gravedigger: test for an additional $2', { tag: 'TestGravedigger' }))
  }
  if (neighborhood === 'easttown' && available('server-at-velmas')) {
    choices.push(choice('TextLabel', "Server at Velma's: test for an additional $2", { tag: 'TestServerAtVelmas' }))
  }
  if (neighborhood === 'merchant-district') {
    for (const code of ['performer', 'stevedore'] as const) {
      if (available(code)) choices.push(choice('TextLabel', encounterSpecials[code] + ': test for an additional $2',
        { tag: 'TestMerchantTalent', contents: code }))
    }
  }
  const whiskey = available('contraband-whiskey')
  if (neighborhood === 'downtown' && investigator.money >= 2 && available('clover-club-member')) {
    choices.push(choice('TextLabel', 'Clover Club Member: spend $2 to gamble', { tag: 'CloverClubGamble' }))
  }
  if (whiskey && (neighborhood === 'merchant-district' || neighborhood === 'downtown')) {
    choices.push(choice('TextLabel', 'Contraband Whiskey: place one horror on it to gain $2',
      { tag: 'UseWhiskey', contents: whiskey }))
  }
  if (choices.length) ask(game, 'Use an ability?', [choice('DoneLabel', 'Skip', { tag: 'FinishGatherResources' }), ...choices])
  else finishGatherResources(game, investigator)
}

export function answerAzathoth(game: AzathothGame, player: number, index: number) {
  return submitChoice<Command, AzathothGame>(game, player, index, dispatch)
}

function dispatch(game: AzathothGame, command: Command) {
  if (command.tag === 'SelectInvestigator') {
    const id = command.contents
    const investigator: Investigator = {
      id, player: game.leader, status: 'Joining', space: null,
      money: id === 'jenny-barnes' ? 5 : id === 'tommy-muldoon' ? 2 : 3, damage: 0, horror: 0,
      clues: 0, remnants: 0, assets: [], focus: {}, active: false, delayed: false,
      actionsTaken: 0, performed: [],
    }
    game.players[0].investigator = id
    game.investigators[id] = investigator
    game.log.push(investigatorDefs[id].name + ' joins the investigation')
    const [required, ...options] = starting[id]
    gainAsset(game, investigator, required)
    if (id === 'rex-murphy') gainAsset(game, investigator, 'the-tower')
    ask(game, 'Choose a starting possession', options.map(code =>
      choice('CardCodesLabel', [cards[code][0], [code]], { tag: 'GainStartingPossession', contents: code }),
    ))
    return
  }

  const investigator = game.investigators[game.players[0].investigator!]
  if (!investigator) throw new Error('Missing investigator for an open question')
  switch (command.tag) {
    case 'GainStartingPossession':
      gainAsset(game, investigator, command.contents)
      if (game.round > 0) break
      game.queue = [
        { tag: 'PlaceAtStartingSpace' },
        ...(game.scenarioEvents ? [
          { tag: 'SpawnInitialClue' }, { tag: 'SpawnInitialClue' }, { tag: 'SpawnInitialClue' },
          ...printedDoomSpaces.map(contents => ({ tag: 'PlaceInitialDoom', contents }) as const),
          { tag: 'SpreadInitialDoom' }, { tag: 'AddInitialCodex' }, { tag: 'SetupEncounterDecks' },
        ] as const : []),
        { tag: 'BeginActionPhase' }, ...game.queue ?? [],
      ]
      break
    case 'SpawnInitialClue':
      spawnClue(game)
      break
    case 'ClearActiveCard':
      if (game.activeCard === command.contents) game.activeCard = null
      break
    case 'PlaceInitialDoom':
      placeDoom(game, command.contents)
      break
    case 'SpreadInitialDoom':
      spreadDoom(game)
      break
    case 'AddInitialCodex':
      for (const [number, code] of [[2, 'archive-2'], [3, 'archive-3']] as const) {
        game.codex.push({ number, card: addCard(game, code), flipped: false, tokens: {} })
      }
      break
    case 'SetupEncounterDecks': {
      if (!game.scenarioAnomalies) break
      const shuffled = shuffleCards(game.seed!, game.scenarioAnomalies.setAside)
      game.seed = shuffled.seed
      game.scenarioAnomalies = { deck: shuffled.cards, setAside: [] }
      break
    }
    case 'PlaceAtStartingSpace':
      investigator.space = 'train-station'
      investigator.status = 'Playing'
      break
    case 'BeginActionPhase':
      if (investigator.status === 'Joining') {
        investigator.space = 'train-station'
        investigator.status = 'Playing'
        for (const monster of Object.values(game.monsters)) engageOnArrival(game, investigator, monster.card)
      }
      investigator.active = true
      investigator.performed = []
      investigator.actionsTaken = 0
      investigator.bonusActions = 0
      game.activatedMonsters = []
      game.attackedMonsters = []
      game.rumorIgnored = false
      game.turn = investigator.id
      game.phase = 'ActionPhase'
      game.phasesEntered.push('ActionPhase')
      game.round++
      game.log.push('Round ' + game.round)
      actionTurn(game, investigator)
      break
    case 'BeginMythosPhase':
      beginMythos(game)
      break
    case 'ResolveFutureEncounter':
      game.turn = null
      game.queue = [{ tag: 'BeginMythosPhase' }, ...(game.queue ?? [])]
      promptHarm(game, investigator, { source: 'The Future', damage: 0, horror: 2, resume: 'queue' }, 'damage')
      break
    case 'DrawMythosToken':
      drawMythosToken(game)
      break
    case 'ResolveMythosToken':
      resolveMythosToken(game, command.contents)
      break
    case 'ChooseReckoning':
      chooseReckoning(game, command.contents)
      break
    case 'ResolveReckoning':
      resolveReckoning(game, investigator, command.contents)
      break
    case 'DiscardRumor':
      discardRumor(game)
      break
    case 'PayToDiscardRumor':
      investigator.clues--
      discardRumor(game)
      advanceEncounter(game, investigator)
      break
    case 'KeepRumor':
      keepRumor(game, investigator)
      break
    case 'DiscardPact':
      if (game.assets[command.contents]) discardAsset(game, investigator, command.contents)
      break
    case 'PactSpawn':
      spawnMonster(game, command.contents)
      break
    case 'PactAllianceAttacks': {
      const attacks: Command[] = []
      for (const monster of Object.values(game.monsters)) {
        monster.damage = 0
        if (monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id)) {
          attacks.push({ tag: 'PactAttack', contents: monster.card })
        }
      }
      game.log.push('Every monster recovers all of its health')
      game.queue = [...attacks, { tag: 'DiscardPact', contents: command.contents }, ...(game.queue ?? [])]
      break
    }
    case 'PactAttack': {
      const { name, damage, horror } = monsterDefinition(game.cards[command.contents])
      promptHarm(game, investigator, { source: name, damage, horror, resume: 'queue' }, 'damage')
      break
    }
    case 'PactDiscardClue': {
      const { card, remaining, sheet } = command.contents
      if (sheet) game.sheetClues--
      else investigator.clues--
      discardForbiddenClues(game, investigator, card, remaining - 1)
      break
    }
    case 'PlaceDoomInOrder':
      placeDoomInOrder(game, command.contents)
      break
    case 'EndRound':
      game.queue = [{ tag: 'BeginActionPhase' }, ...(game.queue ?? [])]
      if (investigator.status === 'Defeated' || investigator.status === 'Devoured' || investigator.status === 'Retired') {
        game.queue.unshift({ tag: 'ReplaceInvestigator' })
      }
      break
    case 'Ward':
    case 'Research':
    case 'PrepareElderSign':
      perform(investigator, command.tag)
      game.test = {
        investigator: investigator.id, kind: { tag: 'OtherTest' },
        skill: command.tag === 'Research' ? 'Observation' : 'Lore',
        modifier: command.tag === 'PrepareElderSign' ? -2 : command.tag === 'Research' &&
          investigator.assets.some(card => game.cards[card] === 'reporting-gig') ? 1 : 0,
        scenarioAction: command.tag === 'Ward' ? { kind: 'Ward', space: investigator.space! }
          : { kind: command.tag === 'Research' ? 'Research' : 'ElderSign' },
        step: 'DeterminePool', dice: [],
      }
      promptTestEquipment(game, investigator)
      break
    case 'OpenLuggage': {
      perform(investigator, command.tag)
      const card = investigator.assets.find(id => game.cards[id] === 'abandoned-luggage')!
      game.test = {
        investigator: investigator.id, kind: { tag: 'OtherTest' }, skill: 'Observation', modifier: -1,
        scenarioAction: { kind: 'OpenLuggage', card }, step: 'DeterminePool', dice: [],
      }
      ask(game, 'Roll ' + testPool(game, investigator, game.test) + ' dice', [
        choice('TextLabel', 'Roll dice', { tag: 'RollEncounterTest' }),
      ])
      break
    }
    case 'ResearchClues':
    case 'KingInYellowResearch': {
      const amount = command.tag === 'ResearchClues' ? command.contents : 1
      if (command.tag === 'KingInYellowResearch') game.assets[command.contents].usedInRound = game.round
      investigator.clues -= amount
      game.sheetClues += amount
      if (amount > 0) game.log.push('@' + investigator.id + ' researches ' + amount + ' clues')
      addProfaneRitualIfReady(game)
      if (command.tag === 'ResearchClues') actionTurn(game, investigator)
      break
    }
    case 'ContinueAfterHarm':
      finishHarm(game, investigator, command.contents)
      break
    case 'FlipDejaVu': {
      const entry = game.codex.find(card => card.number === 3 && !card.flipped)
      if (!entry) break
      entry.flipped = true
      game.log.push('Card 3 flips')
      game.queue = [{ tag: 'FinishDejaVu' }, ...(game.queue ?? [])]
      if (!investigator.space) break
      const streets = Object.values(game.board.spaces).filter(space => space.kind.tag === 'StreetSpace')
        .map(space => space.id).sort()
      const targets = closestSpaces(game.board.borders, investigator.space, streets)
      if (!targets.length) break
      const [cultist] = revealCultists(game, 1)
      if (cultist === undefined) break
      if (targets.length === 1) game.queue.unshift({ tag: 'PlaceMonster', contents: [cultist, targets[0]] })
      else ask(game, 'Choose where the cultist spawns', targets.map(space =>
        choice('SpaceLabel', space, { tag: 'PlaceMonster', contents: [cultist, space] }),
      ))
      break
    }
    case 'FinishDejaVu':
      if (!game.codex.some(card => card.number === 5)) {
        game.codex.push({ number: 5, card: addCard(game, 'archive-5'), flipped: false, tokens: {} })
      }
      addProfaneRitualIfReady(game)
      ask(game, 'Card 3 read', [choice('DoneLabel', 'Continue', { tag: 'ArchiveDejaVu' })])
      break
    case 'AwakenAzathoth': {
      game.codex.push({ number: 8, card: addCard(game, 'archive-8'), flipped: false, tokens: {} })
      game.cup.push('SpreadDoomToken', 'GateBurstToken')
      let hasEpicenter = false
      for (const space of Object.values(game.board.spaces)) {
        space.markers = space.markers.filter(marker => marker.color === 'red')
        for (const marker of space.markers) marker.faceUp = true
        hasEpicenter ||= space.markers.length > 0
      }
      if (!hasEpicenter) game.board.spaces['train-station'].markers.push({ color: 'red', faceUp: true })
      game.queue = [
        ...[4, 6, 7].map<Command>(contents => ({ tag: 'RemoveCodex', contents })),
        { tag: 'TurnAzathoth' }, { tag: 'AddFuture' }, { tag: 'RemoveCodex', contents: 5 },
        ...(game.queue ?? []),
      ]
      break
    }
    case 'RemoveCodex': {
      const entry = game.codex.find(card => card.number === command.contents)
      if (!entry) break
      if (entry.flipped) ask(game, 'Card ' + entry.number + ' read', [
        choice('DoneLabel', 'Continue', { tag: 'ArchiveCodex', contents: entry.number }),
      ])
      else game.queue = [{ tag: 'ArchiveCodex', contents: entry.number }, ...(game.queue ?? [])]
      break
    }
    case 'ArchiveDejaVu':
    case 'ArchiveCodex': {
      const number = command.tag === 'ArchiveDejaVu' ? 3 : command.contents
      const entry = game.codex.find(card => card.number === number)
      if (entry) {
        game.archivedCodexCards = [entry.card, ...(game.archivedCodexCards ?? [])]
        game.codex = game.codex.filter(card => card.number !== entry.number)
      }
      break
    }
    case 'TurnAzathoth':
      ask(game, 'Card 8 read', [choice('DoneLabel', 'Continue', { tag: 'AddFuture' })])
      break
    case 'AddFuture': {
      const awakening = game.codex.find(card => card.number === 8)!
      awakening.flipped = true
      if (!game.codex.some(card => card.number === 9)) {
        game.codex.push({ number: 9, card: addCard(game, 'archive-9'), flipped: false, tokens: {} })
        const id = 'the-future'
        game.board.spaces[id] = { id, name: 'The Future', kind: { tag: 'SpecialSpace' },
          neighborhood: null, doom: 0, clues: 0, markers: [] }
      }
      if (game.sheetDoom >= 13) game.queue = [{ tag: 'BlindChaos' }, ...(game.queue ?? [])]
      break
    }
    case 'BlindChaos':
      finishFuture(game, 'Lost')
      break
    case 'MoveToFuture':
      perform(investigator, command.tag)
      enterSpace(game, investigator, 'the-future')
      actionTurn(game, investigator)
      break
    case 'RevealRitualMarker':
      perform(investigator, command.tag)
      revealRitualMarker(game, investigator)
      break
    case 'LeaveEpicenter':
      enterSpace(game, investigator, command.contents)
      break
    case 'RemoveProfaneRitual':
      if (game.codex.some(card => card.number === 3)) game.dejaVuObjectiveResolved = true
      game.codex = game.codex.filter(card => card.number !== 4)
      break
    case 'ContinueActionTurn':
      actionTurn(game, investigator)
      break
    case 'StopRitual': {
      perform(investigator, command.tag)
      game.sheetClues -= 5
      const space = game.board.spaces[investigator.space!]
      space.markers = space.markers.filter(marker => marker.color !== 'blue')
      game.codex.find(card => card.number === 6)!.flipped = true
      const barrier = game.codex.find(card => card.number === 7)
      if (barrier) barrier.flipped = true
      game.log.push('The barrier is destroyed')
      actionTurn(game, investigator)
      break
    }
    case 'ErectProtectiveWard': {
      perform(investigator, command.tag)
      game.sheetClues -= 3
      const time = game.codex.find(card => card.number === 5)
      if (time) time.flipped = true
      else game.codex.push({ number: 5, card: addCard(game, 'archive-5'), flipped: true, tokens: {} })
      game.status = 'Won'
      game.queue = []
      game.log.push('Time Unstuck: Investigators win the game!', 'The investigators win')
      break
    }
    case 'Attack': {
      perform(investigator, 'Attack')
      const targets = Object.values(game.monsters).filter(monster => monster.space === investigator.space)
      ask(game, 'Choose a monster to attack', targets.map(monster =>
        choice('MonsterLabel', monster.card, { tag: 'AttackMonster', contents: monster.card }),
      ))
      break
    }
    case 'Evade': {
      perform(investigator, 'Evade')
      const modifiers = engagedMonsters(game, investigator).map(monster =>
        monsterDefinition(game.cards[monster.card]).evadeModifier,
      )
      const modifier = Math.min(...modifiers)
      const mists = investigator.assets.find(card => game.cards[card] === 'mists-of-rlyeh')
      if (mists === undefined) beginEvadeTest(game, investigator, modifier)
      else ask(game, 'Choose the skill to test', [
        choice('TextLabel', 'Test observation', { tag: 'BeginEvadeTest', contents: modifier }),
        choice('CardsLabel', ["Test lore with Mists of R'lyeh", [mists]], {
          tag: 'CastForTest', contents: { card: mists, test: { kind: 'evade', modifier } },
        }),
      ])
      break
    }
    case 'BeginEvadeTest':
      beginEvadeTest(game, investigator, command.contents)
      break
    case 'EvadeMonster': {
      const [card, remaining] = command.contents
      exhaustEvadedMonster(game, card)
      if (!queueHandcuffs(game, investigator, [card], { tag: 'ContinueEvade', contents: remaining })) {
        resolveEvade(game, investigator, remaining)
      }
      break
    }
    case 'ContinueEvade':
      resolveEvade(game, investigator, command.contents)
      break
    case 'OfferHandcuffs': {
      const target = command.contents
      const cuffs = handcuffsFor(game, investigator, target)
      if (cuffs !== undefined) {
        const name = cardName(game.cards[target])
        ask(game, 'Handcuffs: defeat ' + name + '?', [
          choice('DoneLabel', 'Skip', { tag: 'SkipHandcuffs' }),
          choice('TextLabel', 'Defeat ' + name, { tag: 'UseHandcuffs', contents: [cuffs, target] }),
        ])
      }
      break
    }
    case 'SkipHandcuffs':
      break
    case 'UseHandcuffs': {
      const [cuffs, target] = command.contents
      game.assets[cuffs].usedInRound = game.round
      discardMonster(game, target)
      break
    }
    case 'ServantDrag':
      servantDrag(game, investigator, ...command.contents)
      break
    case 'AttackMonster': {
      const card = command.contents
      const monster = game.monsters[card]
      if (monster.state.tag !== 'Exhausted') monster.state = { tag: 'Engaged', contents: [investigator.id] }
      const storm = investigator.assets.find(id => game.cards[id] === 'storm-of-spirits')
      if (storm === undefined) beginAttackTest(game, investigator, card, 'Strength')
      else ask(game, 'Choose the skill to test', [
        choice('TextLabel', 'Test strength', { tag: 'BeginAttackTest', contents: [card, 'Strength'] }),
        choice('CardsLabel', ['Test lore with Storm of Spirits', [storm]], {
          tag: 'CastForTest', contents: { card: storm, test: { kind: 'attack', monster: card } },
        }),
      ])
      break
    }
    case 'BeginAttackTest': {
      const [monster, skill] = command.contents
      const storm = skill === 'Lore' ? investigator.assets.find(card => game.cards[card] === 'storm-of-spirits') : undefined
      if (storm === undefined) beginAttackTest(game, investigator, monster, skill)
      else castForTest(game, investigator, { card: storm, test: { kind: 'attack', monster } })
      break
    }
    case 'CastForTest':
      castForTest(game, investigator, command.contents)
      break
    case 'PaySpellCost': {
      const [spell, spent, stat] = command.contents
      const rest = spellCost(game, spell.card) - spent
      investigator.remnants -= spent
      const bonus = investigator.id === 'agnes-baker' && (spent > 0 || (rest > 0 && stat === 'damage')) ? 2 : 0
      game.queue = [{ tag: 'ResumeTestSpell', contents: [spell, bonus] }, ...(game.queue ?? [])]
      if (rest > 0) promptHarm(game, investigator, {
        source: cardName(game.cards[spell.card]), damage: stat === 'damage' ? rest : 0,
        horror: stat === 'horror' ? rest : 0, resume: 'queue',
      }, 'damage')
      break
    }
    case 'ResumeTestSpell': {
      if (investigator.status !== 'Playing') break
      const [{ test }, bonus] = command.contents
      game.pendingAfterCast = true
      if (test.kind === 'attack') beginAttackTest(game, investigator, test.monster, 'Lore', bonus)
      else if (test.kind === 'evade') beginEvadeTest(game, investigator, test.modifier + bonus, 'Lore')
      else {
        game.test = {
          investigator: investigator.id, kind: { tag: 'OtherTest' }, skill: 'Lore', modifier: -1 + bonus,
          scenarioAction: { kind: 'HealingWords' }, step: 'DeterminePool', dice: [],
        }
        promptTestEquipment(game, investigator)
      }
      break
    }
    case 'CastHealingWords': {
      perform(investigator, command.tag)
      const card = investigator.assets.find(id => game.cards[id] === 'healing-words')!
      castForTest(game, investigator, { card, test: { kind: 'heal' } })
      break
    }
    case 'HeirloomFocus':
      focusQuestion(game, investigator)
      break
    case 'ByakheeMove':
      if (command.contents) {
        for (const monster of Object.values(game.monsters)) {
          if (monster.state.tag === 'Engaged' && monster.state.contents.includes(investigator.id)) {
            monster.state = { tag: 'Ready' }
          }
        }
        game.moving = 3
        moveQuestion(game, investigator)
      } else finishMovement(game, investigator)
      break
    case 'ReplaceInvestigator': {
      const available = (Object.keys(starting) as (keyof typeof starting)[])
        .filter(id => !Object.hasOwn(game.investigators, id))
      if (available.length === 0) {
        game.status = 'Preview complete'
        game.log.push('The remaining replacement investigators are pending migration.')
        break
      }
      ask(game, 'Choose a new investigator', available.map(id =>
        choice('InvestigatorLabel', id, { tag: 'SelectInvestigator', contents: id }),
      ))
      break
    }
    case 'ContinueMonsterAttacks':
      nextAttack(game, investigator)
      break
    case 'ResumeAfterDefeat':
      continueAfterDefeat(game)
      break
    case 'StandUp':
      investigator.delayed = false
      investigator.actionsTaken++
      game.log.push(investigatorDefs[investigator.id].name + ' stands up')
      actionTurn(game, investigator)
      break
    case 'GatherResources': {
      perform(investigator, 'GatherResources')
      investigator.money++
      game.log.push('@' + investigator.id + ' gains 1 dollar')
      game.usedGatherSources = []
      offerGatherReactions(game, investigator)
      break
    }
    case 'FinishGatherResources':
      finishGatherResources(game, investigator)
      break
    case 'TrustFund': {
      perform(investigator, command.tag)
      const dressed = investigator.assets.some(id => game.cards[id] === 'dressed-to-the-nines')
      const amount = dressed ? 5 : 3
      investigator.money += amount
      game.log.push('@' + investigator.id + ' gains $' + amount + ' from Trust Fund')
      actionTurn(game, investigator)
      break
    }
    case 'UseFirstAidKit':
    case 'UseGrimmsFairyTales': {
      perform(investigator, command.tag)
      const stat = command.tag === 'UseFirstAidKit' ? 'damage' : 'horror'
      recoverAfterAction(game, investigator, stat, 1)
      break
    }
    case 'RecoverWithItem': {
      const [stat, card, amount = 1] = command.contents
      recoverHarm(game, investigator, card, stat === 'damage' ? [amount, 0] : [0, amount])
      actionTurn(game, investigator)
      break
    }
    case 'TestGravedigger':
    case 'TestServerAtVelmas':
      game.test = {
        investigator: investigator.id, kind: { tag: 'OtherTest' },
        skill: command.tag === 'TestGravedigger' ? 'Strength' : 'Influence',
        scenarioAction: { kind: command.tag === 'TestGravedigger' ? 'Gravedigger' : 'ServerAtVelmas' },
        step: 'DeterminePool', dice: [],
      }
      ask(game, 'Roll ' + testPool(game, investigator, game.test) + ' dice', [
        choice('TextLabel', 'Roll dice', { tag: 'RollEncounterTest' }),
      ])
      break
    case 'TestMerchantTalent':
      game.usedGatherSources = [...(game.usedGatherSources ?? []), command.contents]
      game.test = {
        investigator: investigator.id, kind: { tag: 'OtherTest' },
        skill: command.contents === 'performer' ? 'Influence' : 'Strength',
        scenarioAction: { kind: 'MerchantTalent', code: command.contents }, step: 'DeterminePool', dice: [],
      }
      ask(game, 'Roll ' + testPool(game, investigator, game.test) + ' dice', [
        choice('TextLabel', 'Roll dice', { tag: 'RollEncounterTest' }),
      ])
      break
    case 'UseWhiskey':
      if (++game.assets[command.contents].horror >= 3) discardAsset(game, investigator, command.contents)
      investigator.money += 2
      game.log.push('@' + investigator.id + ' gains 2 dollars from Contraband Whiskey')
      game.usedGatherSources = [...(game.usedGatherSources ?? []), 'contraband-whiskey']
      offerGatherReactions(game, investigator)
      break
    case 'CloverClubGamble': {
      investigator.money -= 2
      const amount = rollDie(game).value
      investigator.money += amount
      game.log.push('@' + investigator.id + ' rolls ' + amount + ' and gains $' + amount)
      game.usedGatherSources = [...(game.usedGatherSources ?? []), 'clover-club-member']
      offerGatherReactions(game, investigator)
      break
    }
    case 'Focus':
      perform(investigator, 'Focus')
      focusQuestion(game, investigator)
      break
    case 'FocusSkill': {
      const focused = Object.keys(investigator.focus) as Skill[]
      const effect = game.encounterEffects?.[0]
      const limit = focusLimit(game, investigator)
      if (!(effect?.kind === 'focus' && effect.exceed) &&
        limit !== null && focusCount(investigator) >= limit) {
        ask(game, 'Choose a focus token to replace', focused.map(skill =>
          choice('SkillLabel', skill, { tag: 'DropFocus', contents: [skill, command.contents] }),
        ))
      } else {
        gainFocus(game, investigator, command.contents)
      }
      break
    }
    case 'DropFocus':
      discardFocus(investigator, command.contents[0])
      gainFocus(game, investigator, command.contents[1])
      break
    case 'OfferRexFocus':
      offerRexFocus(game, investigator, command.contents)
      break
    case 'GainRexFocus':
      addFocus(game, investigator, command.contents)
      break
    case 'DiscardEncounterFocus':
      discardFocus(investigator, command.contents)
      advanceEncounter(game, investigator)
      break
    case 'DeclineFocus':
      game.bonusFocus = false
      actionTurn(game, investigator)
      break
    case 'Move': {
      perform(investigator, 'Move')
      game.movingForAction = true
      const vehicle = investigator.assets.find(card => ['motorcycle', 'gabriel'].includes(game.cards[card]))
      if (vehicle !== undefined) {
        ask(game, 'Move', [
          choice('TextLabel', 'Move normally', { tag: 'BeginVehicleMove', contents: false }),
          choice('TextLabel', game.cards[vehicle] === 'motorcycle' ? 'Ride the Motorcycle' : 'Ride Gabriel',
            { tag: 'BeginVehicleMove', contents: true }),
        ])
        break
      }
      game.moving = 2
      game.remainingPaidMoveSteps = 2
      moveQuestion(game, investigator)
      break
    }
    case 'BeginVehicleMove':
      game.moving = command.contents ? 3 : 2
      game.remainingPaidMoveSteps = command.contents ? 1 : 2
      moveQuestion(game, investigator)
      break
    case 'MoveInvestigator': {
      const [movement, space] = command.contents
      const paid = game.remainingPaidMoveSteps ?? Number(!!game.motorcyclePaidStep)
      if (game.moving === 0 && paid > 0) {
        investigator.money--
        game.remainingPaidMoveSteps = paid - 1
        game.motorcyclePaidStep = false
        game.log.push('@' + investigator.id + ' pays $1 to move')
      }
      game.log.push('@' + investigator.id + ' moves to ' + game.board.spaces[space].name)
      const stopped = enterSpace(game, investigator, space, movement.ignoringMonsters)
      game.moving = stopped ? 0 : Math.max(0, game.moving - 1)
      if (!stopped && (game.moving > 0 || ((game.remainingPaidMoveSteps ?? paid) > 0 && investigator.money > 0))) {
        moveQuestion(game, investigator)
      } else finishMovement(game, investigator)
      break
    }
    case 'FinishMove':
      finishMovement(game, investigator)
      break
    case 'UseBoiler': {
      const boiler = game.assets[command.contents]
      boiler.damage += 2
      if (boiler.damage >= 5) discardAsset(game, investigator, boiler.card)
      const targets = Object.values(game.monsters).filter(monster => monster.space === investigator.space)
      ask(game, 'Choose a monster to damage', targets.map(monster =>
        choice('MonsterLabel', monster.card, { tag: 'BoilerDamage', contents: monster.card }),
      ))
      break
    }
    case 'BoilerDamage': {
      const monster = game.monsters[command.contents]
      monster.damage += 2
      game.log.push(cardName(game.cards[monster.card]) + " suffers 2 damage from Ol' Boiler")
      if (monster.damage >= monsterDefinition(game.cards[monster.card]).health) discardMonster(game, monster.card)
      actionTurn(game, investigator)
      break
    }
    case 'OutForRevenge':
      ask(game, 'Out for Revenge', [
        choice('TextLabel', 'Recover one sanity', { tag: 'RevengeSanity' }),
        choice('TextLabel', 'Focus one skill', { tag: 'RevengeFocus' }),
      ])
      break
    case 'RevengeSanity':
      investigator.horror = Math.max(0, investigator.horror - 1)
      actionTurn(game, investigator)
      break
    case 'RevengeFocus':
      if (skills.some(skill => !investigator.focus[skill])) focusQuestion(game, investigator)
      else actionTurn(game, investigator)
      break
    case 'EndTurn':
    case 'ContinueToMonsters':
      beginMonsterPhase(game, investigator)
      break
    case 'ActivateMonster':
      activateMonster(game, investigator, command.contents)
      break
    case 'ContinueMonsterActivation':
      nextActivation(game, investigator)
      break
    case 'PlaceMonster': {
      const [card, space, exhausted] = command.contents
      game.monsters[card] = { card, space, state: { tag: exhausted ? 'Exhausted' : 'Ready' }, damage: 0 }
      game.log.push(cardName(game.cards[card]) + ' spawns at ' + game.board.spaces[space].name)
      engageOnArrival(game, investigator, card)
      break
    }
    case 'MoveMonsterTo': {
      const [card, space, remaining] = command.contents
      moveMonster(game, investigator, card, space)
      monsterStep(game, investigator, card, remaining)
      break
    }
    case 'MonsterAttacks':
      attack(game, investigator, command.contents)
      break
    case 'AssignHarm': {
      const { plan, stat, card, most } = command.contents
      assignHarm(game, investigator, plan, stat, card, most)
      break
    }
    case 'ContinueHarm':
      continueHarm(game, investigator, command.contents.plan, command.contents.stat)
      break
    case 'ResolveHeadlineSplit':
      applyCardHarm(game, investigator, ...command.contents)
      break
    case 'ChooseHeadlineDiscard': {
      const effect = game.encounterEffects?.[0]
      if (effect?.kind !== 'discard-or-harm') throw new Error('No headline discard')
      const candidates = headlineDiscardCandidates(game, investigator, effect)
      if (candidates.length === 1) discardHeadlineAsset(game, investigator, candidates[0])
      else ask(game, 'Choose a card to discard', candidates.map(card =>
        choice('CardLabel', card, { tag: 'DiscardHeadlineAsset', contents: card }),
      ))
      break
    }
    case 'DiscardHeadlineAsset':
      discardHeadlineAsset(game, investigator, command.contents)
      break
    case 'ChooseWildAnimal':
      resolveWildAnimal(game, investigator, command.contents)
      break
    case 'AdvanceCardEffect':
      advanceEncounter(game, investigator)
      break
    case 'RemoveEncounterDoom':
      removeDoom(game, ...command.contents)
      advanceEncounter(game, investigator)
      break
    case 'FinishHeadline':
      discardHeadline(game)
      break
    case 'ResumeRevealedHeadline':
      resolveRevealedHeadline(game)
      break
    case 'ResolveEncounter':
      nextEncounterEffect(game, investigator)
      break
    case 'RollEncounterTest':
      rollEncounterTest(game, investigator)
      break
    case 'ToggleTestAsset': {
      const chosen = game.test!.chosenAssets!
      const index = chosen.indexOf(command.contents)
      if (index < 0) chosen.push(command.contents)
      else chosen.splice(index, 1)
      promptTestEquipment(game, investigator)
      break
    }
    case 'SpendForReroll': {
      const choices = game.test!.dice.map((die, index) =>
        choice('DieLabel', [index, die.value], { tag: 'RerollDie', contents: [command.contents, index] }),
      )
      if (command.contents.kind === 'focus') {
        for (const card of investigator.assets) {
          if (!['ace-of-rods', 'dressed-to-the-nines'].includes(game.cards[card]) ||
            game.assets[card].usedInRound === game.round) continue
          choices.push(choice('TextLabel', cardName(game.cards[card]) + ': reroll any number of dice instead',
            { tag: 'UseAceOfRods', contents: [card, command.contents.skill] }))
        }
      }
      ask(game, 'Choose a die to reroll', choices)
      break
    }
    case 'UseDanielChesterfield':
      game.assets[command.contents].usedInRound = game.round
      promptSpecialReroll(game, investigator, 'daniel-chesterfield', game.test!.dice.length)
      break
    case 'UseAllAroundYou':
      investigator.lastAllAroundYouRound = game.round
      promptSpecialReroll(game, investigator, 'all-around-you', command.contents)
      break
    case 'UseSearchForIzzie':
      game.assets[command.contents].usedInRound = game.round
      game.queue = [{ tag: 'RerollForIzzie' }, ...(game.queue ?? [])]
      promptHarm(game, investigator, { source: 'Search for Izzie', damage: 1, horror: 1, resume: 'queue' }, 'damage')
      break
    case 'RerollForIzzie':
      if (game.test && investigator.status === 'Playing') {
        promptSpecialReroll(game, investigator, 'search-for-izzie', game.test.dice.length)
      }
      break
    case 'UseAceOfRods': {
      const [card, skill] = command.contents
      if (investigator.focus[skill] === 1) delete investigator.focus[skill]
      else investigator.focus[skill]!--
      game.assets[card].usedInRound = game.round
      const source = game.cards[card] === 'dressed-to-the-nines' ? 'dressed-to-the-nines' : 'ace-of-rods'
      promptSpecialReroll(game, investigator, source, game.test!.dice.length)
      break
    }
    case 'RerollSpecialDie': {
      const [source, left, index] = command.contents
      game.test!.dice[index] = rollTestDie(game, investigator)
      promptSpecialReroll(game, investigator, source, left - 1)
      break
    }
    case 'FinishSpecialReroll':
      finishSpecialReroll(game, investigator, command.contents)
      break
    case 'HomunculusReroll': {
      const [card, all] = command.contents
      game.assets[card].usedInRound = game.round
      if (all) {
        game.test!.dice = game.test!.dice.map(() => rollTestDie(game, investigator))
        askForRerolls(game, investigator)
      } else ask(game, 'Choose a die to reroll', game.test!.dice.map((die, index) =>
        choice('DieLabel', [index, die.value], { tag: 'HomunculusRerollDie', contents: index }),
      ))
      break
    }
    case 'HomunculusRerollDie':
      game.test!.dice[command.contents] = rollTestDie(game, investigator)
      askForRerolls(game, investigator)
      break
    case 'UseStrayCat':
      discardAsset(game, investigator, command.contents)
      game.test!.bonusSuccesses = (game.test!.bonusSuccesses ?? 0) + 2
      askForRerolls(game, investigator)
      break
    case 'RerollDie': {
      const [cost, index] = command.contents
      if (cost.kind === 'clue') investigator.clues--
      else if (cost.kind === 'free') game.assets[cost.card].usedInRound = game.round
      else discardFocus(investigator, cost.skill)
      game.test!.dice[index] = rollTestDie(game, investigator)
      finishReroll(game, investigator, cost.kind === 'focus')
      break
    }
    case 'AceOfSwords':
      if (command.contents) investigator.horror = Math.max(0, investigator.horror - 1)
      askForRerolls(game, investigator)
      break
    case 'FinishEncounterTest':
      resolveEncounterTest(game, investigator)
      break
    case 'ContinueEncounterTest':
      continueEncounterTest(game, investigator)
      break
    case 'ChooseEncounterEffect':
      chooseEncounterEffect(game, investigator, command.contents)
      break
    case 'SkipEncounterEffect':
      advanceEncounter(game, investigator)
      break
    case 'FinishBuying': {
      const effect = game.encounterEffects?.[0]
      if (effect?.kind !== 'buy') throw new Error('Missing display purchase')
      if (command.contents !== 0 && !game.encounterPurchases) promptDisplayCycle(game, investigator, 2)
      else advanceBuying(game, investigator, effect)
      break
    }
    case 'BuyDisplayCard': {
      const effect = game.encounterEffects?.[0]
      const piles = game.coreDrawPiles
      const { card, price } = command.contents
      if (!piles || effect?.kind !== 'buy' || !piles.display.includes(card) || investigator.money < price) {
        throw new Error('Invalid display purchase')
      }
      investigator.money -= price
      piles.display = piles.display.filter(id => id !== card)
      attachAsset(game, investigator, card)
      refillDisplay(piles)
      game.encounterPurchases = (game.encounterPurchases ?? 0) + 1
      game.log.push('@' + investigator.id + ' buys ' + cardName(game.cards[card]) + ' for $' + price)
      promptPurchase(game, investigator, effect)
      break
    }
    case 'CycleDisplayCard': {
      const piles = game.coreDrawPiles
      const { card, remaining } = command.contents
      if (!piles?.display.includes(card)) throw new Error('Card is not in the display')
      piles.display = piles.display.filter(id => id !== card)
      piles.item.push(card)
      refillDisplay(piles)
      promptDisplayCycle(game, investigator, remaining)
      break
    }
    case 'GainEncounterAsset':
      acquireEncounterAsset(game, investigator, command.contents)
      break
    case 'RecoverEncounterTarget':
      recoverEncounterTarget(game, investigator, command.contents)
      break
    case 'TradeRemnant':
      investigator.remnants--
      investigator.money += 3
      game.log.push('@' + investigator.id + ' spends 1 remnant and gains $3')
      finishEncounter(game)
      break
    case 'FinishEncounter':
      finishEncounter(game)
      break
  }
}

function addFocus(game: AzathothGame, investigator: Investigator, skill: Skill) {
  investigator.focus[skill] = (investigator.focus[skill] ?? 0) + 1
  game.log.push('@' + investigator.id + ' focuses ' + skill)
}

function discardFocus(investigator: Investigator, skill: Skill) {
  const count = investigator.focus[skill] ?? 0
  if (count > 1) investigator.focus[skill] = count - 1
  else delete investigator.focus[skill]
}

function gainFocus(game: AzathothGame, investigator: Investigator, skill: Skill) {
  addFocus(game, investigator, skill)
  game.bonusFocus = false
  if (game.encounter || game.headline) {
    game.encounterEffects!.shift()
    nextEncounterEffect(game, investigator)
  } else {
    actionTurn(game, investigator)
  }
}

export function azathothView(state: AzathothGame) {
  const decks = {
    neighborhoods: state.scenarioEvents?.neighborhoods ??
      Object.fromEntries(Object.entries(state.encounterDecks ?? {}).filter(([name]) => name !== 'street')),
    street: state.encounterDecks?.street ?? [], travelRoute: [], threshold: [], mysteries: {},
    event: state.scenarioEvents?.deck ?? [], eventDiscard: state.scenarioEvents?.discard ?? [],
    monster: state.monsterDeck ?? [], headline: state.coreDrawPiles?.headline ?? [], headlineDiscard: state.headlineDiscard ?? [],
    item: state.coreDrawPiles?.item ?? [], ally: state.coreDrawPiles?.ally ?? [], spell: state.coreDrawPiles?.spell ?? [],
    display: state.coreDrawPiles?.display ?? [], anomaly: state.scenarioAnomalies?.deck ?? [],
    terror: [], special: state.specialDeck ?? [], starting: state.returnedAssets?.starting ?? [],
    conditions: state.returnedAssets?.conditions ?? [], archive: state.archivedCodexCards ?? [], investigation: [],
    setAside: state.scenarioAnomalies?.setAside ?? [], removed: [],
  }
  return {
    game: { ...state, status: state.status === 'Lost' ? { tag: 'Lost', contents: 'Blind Chaos' } : state.status, decks },
    cardCodes: state.cards,
    cardNames: Object.fromEntries(Object.entries(state.cards).map(([id, code]) => [id, cardName(code)])),
    eventNeighborhoods: Object.fromEntries(Object.entries(state.cards).flatMap(([id, code]) =>
      Object.hasOwn(azathothEvents, code) ? [[id, eventDefinition(state, Number(id)).neighborhood]] : [],
    )),
    unstable: [unstableSpace(state)],
    massive: [],
    monsterHealth: Object.fromEntries(Object.keys(state.monsters).map(id =>
      [id, monsterDefinition(state.cards[id]).health],
    )),
    actionAllowance: Object.fromEntries(Object.values(state.investigators).map(i => [i.id, actionAllowance(state, i)])),
  }
}
