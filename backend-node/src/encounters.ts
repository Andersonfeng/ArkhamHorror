export type Skill = 'Lore' | 'Influence' | 'Observation' | 'Strength' | 'Will'
export type EncounterCost = { kind: 'money' | 'remnants'; amount: number } | { kind: 'delay' }

export type EncounterEffect =
  | { kind: 'recover'; harm: 'damage' | 'horror'; amount: number }
  | { kind: 'focus' }
  | { kind: 'test'; skill: Skill; onPass?: EncounterEffect[]; onFail?: EncounterEffect[]; reward?: 'remnant' | 'blessed' }
  | { kind: 'trade-remnant' }
  | { kind: 'neighborhood-clue' }
  | { kind: 'gain'; resource: 'money' | 'remnants'; amount: number | 'successes' }
  | { kind: 'blessed' }
  | { kind: 'may-pay'; cost: EncounterCost; then: EncounterEffect[] }
  | { kind: 'choose'; options: { label: string; cost?: EncounterCost; effects: EncounterEffect[] }[] }
  | { kind: 'buy'; trait: 'Common' | 'Curio'; limit?: number; halfPrice?: boolean; ifBought?: EncounterEffect[] }

const clue: EncounterEffect = { kind: 'neighborhood-clue' }
const gain = (resource: 'money' | 'remnants', amount: number | 'successes'): EncounterEffect => ({ kind: 'gain', resource, amount })
const recover = (harm: 'damage' | 'horror', amount: number): EncounterEffect => ({ kind: 'recover', harm, amount })
const pass = (skill: Skill, ...onPass: EncounterEffect[]): EncounterEffect => ({ kind: 'test', skill, onPass })
const mayPay = (cost: EncounterCost, ...effects: EncounterEffect[]): EncounterEffect => ({ kind: 'may-pay', cost, then: effects })
const money = (amount: number): EncounterCost => ({ kind: 'money', amount })
const remnant: EncounterCost = { kind: 'remnants', amount: 1 }
const delay: EncounterCost = { kind: 'delay' }
const threeDollars = gain('money', 3)
const clueThenSanity = [clue, mayPay(money(1), recover('horror', 3))]
const clueThenHealth = [clue, mayPay(money(1), recover('damage', 3))]
const clueThenTrade = [clue, { kind: 'trade-remnant' }] satisfies EncounterEffect[]
const tradeForClue = [mayPay(remnant, threeDollars, clue)]
const buy = (trait: 'Common' | 'Curio', limit?: number, ifBought?: EncounterEffect[], halfPrice?: boolean): EncounterEffect =>
  ({ kind: 'buy', trait, limit, ifBought, halfPrice })

export const eventEncounterRules: Partial<Record<string, Record<string, EncounterEffect[]>>> = {
  'aoa-event-01': {
    'hibbs-roadhouse': [recover('horror', 2), pass('Observation', clue)],
    'police-station': [pass('Observation', clue)],
    'velmas-diner': [recover('damage', 2), mayPay(money(1), recover('damage', 2), clue)],
  },
  'aoa-event-02': { 'general-store': [clue, buy('Common')], graveyard: [pass('Strength', threeDollars, clue)] },
  'aoa-event-03': { 'general-store': [buy('Common', undefined, [clue])], graveyard: [{ kind: 'choose', options: [
    { label: 'Test strength', effects: [pass('Strength', threeDollars, clue)] },
    { label: 'Become delayed', cost: delay, effects: [threeDollars, clue] },
  ] }] },
  'aoa-event-04': {
    'hibbs-roadhouse': [mayPay(money(1), recover('horror', 3), clue)],
    'velmas-diner': clueThenHealth,
  },
  'aoa-event-05': {
    'arkham-asylum': [recover('horror', 2), pass('Observation', clue)],
    'la-bella-luna': [pass('Influence', threeDollars, clue)],
  },
  'aoa-event-06': {
    'arkham-advertiser': [gain('money', 2), pass('Observation', clue)],
    'curiositie-shoppe': [clue, buy('Curio')],
  },
  'aoa-event-07': {
    'hibbs-roadhouse': [mayPay(money(1), recover('horror', 3)), pass('Observation', clue)],
    'velmas-diner': [clue, mayPay(money(5), recover('damage', 3))],
  },
  'aoa-event-08': { 'river-docks': tradeForClue, 'tick-tock-club': clueThenSanity },
  'aoa-event-09': { 'arkham-advertiser': clueThenTrade, 'curiositie-shoppe': [buy('Curio'), pass('Lore', clue)] },
  'aoa-event-10': {
    'river-docks': clueThenTrade,
    'tick-tock-club': [{ kind: 'choose', options: [
      { label: 'Test influence', effects: [pass('Influence', recover('horror', 3), clue)] },
      { label: 'Spend $1', cost: money(1), effects: [recover('horror', 3), clue] },
    ] }],
    'unvisited-isle': [mayPay(delay, clue, gain('remnants', 1))],
  },
  'aoa-event-11': {
    'arkham-asylum': [mayPay(money(1), recover('horror', 3), clue)],
    'independence-square': [clue, buy('Common', 1)],
    'la-bella-luna': [gain('money', 2), pass('Observation', clue)],
  },
  'aoa-event-12': { 'tick-tock-club': [recover('damage', 1), recover('horror', 1), pass('Lore', clue)] },
  'aoa-event-13': { 'arkham-advertiser': tradeForClue, 'curiositie-shoppe': [buy('Curio', 1, [clue], true)] },
  'aoa-event-14': {
    'river-docks': clueThenTrade,
    'tick-tock-club': [mayPay(money(1), recover('damage', 3)), pass('Observation', clue)],
  },
  'aoa-event-15': { 'arkham-advertiser': [mayPay(delay, clue, threeDollars)], 'curiositie-shoppe': [clue, buy('Curio')] },
  'aoa-event-16': {
    'arkham-asylum': clueThenSanity,
    'independence-square': [buy('Curio'), pass('Observation', clue)],
    'la-bella-luna': [pass('Observation', threeDollars, clue)],
  },
  'aoa-event-17': { 'arkham-advertiser': clueThenTrade },
  'aoa-event-18': { graveyard: [clue, pass('Strength', gain('money', 'successes'))] },
  'aoa-event-19': {
    'hibbs-roadhouse': clueThenSanity,
    'velmas-diner': [mayPay(money(1), recover('damage', 3)), pass('Observation', clue)],
  },
  'aoa-event-20': {
    'tick-tock-club': [mayPay(money(1), recover('damage', 2), recover('horror', 2), clue)],
  },
  'aoa-event-21': { 'general-store': [clue, buy('Common')], graveyard: [gain('money', 2), pass('Will', clue)] },
  'aoa-event-22': {
    'river-docks': [{ kind: 'choose', options: [
      { label: 'Test lore', effects: [pass('Lore', clue, threeDollars)] },
      { label: 'Spend one remnant', cost: remnant, effects: [clue, threeDollars] },
    ] }],
    'tick-tock-club': clueThenHealth,
  },
  'aoa-event-23': {
    'arkham-asylum': [mayPay(money(1), recover('horror', 2), clue)],
    'la-bella-luna': [clue, pass('Observation', threeDollars)],
  },
  'aoa-event-24': { 'arkham-advertiser': tradeForClue, 'curiositie-shoppe': [buy('Curio'), pass('Observation', clue)] },
}

export const encounterRules = {
  'street-05': {
    Residential: [
      { kind: 'recover', harm: 'horror', amount: 1 },
      { kind: 'focus' },
    ],
    Scenic: [{ kind: 'recover', harm: 'damage', amount: 2 }],
    Bridge: [{ kind: 'test', skill: 'Observation', reward: 'remnant' }],
  },
  'northside-05': {
    'train-station': [{ kind: 'test', skill: 'Will', reward: 'blessed' }],
    'arkham-advertiser': [{ kind: 'trade-remnant' }],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>
