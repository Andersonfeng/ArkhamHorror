export type Skill = 'Lore' | 'Influence' | 'Observation' | 'Strength' | 'Will'
export type EncounterCost = { kind: 'money' | 'remnants' | 'clues'; amount: number } | { kind: 'delay' } | { kind: 'dark-pact' }
export const encounterSpecials = {
  'wooden-homunculus': 'Wooden Homunculus',
  'abandoned-luggage': 'Abandoned Luggage',
  'reporting-gig': 'Reporting Gig',
  'stray-cat': 'Stray Cat',
  'contraband-whiskey': 'Contraband Whiskey',
  gravedigger: 'Gravedigger',
  'deputy-of-arkham': 'Deputy of Arkham',
  'service-piece': 'Service Piece',
  'server-at-velmas': "Server at Velma's",
  'stray-dog': 'Stray Dog',
  performer: 'Performer',
  stevedore: 'Stevedore',
  'ace-of-rods': 'Ace of Rods',
  'clover-club-member': 'Clover Club Member',
  'daniel-chesterfield': 'Daniel Chesterfield',
  'the-moon': 'The Moon',
} as const
export type EncounterSpecial = keyof typeof encounterSpecials

export type EncounterEffect =
  | { kind: 'recover'; harm: 'damage' | 'horror'; amount: number; selfOnly?: boolean }
  | { kind: 'recover-both'; health: number; sanity: number; selfOnly?: boolean }
  | { kind: 'focus'; exceed?: boolean }
  | { kind: 'discard-focus' }
  | { kind: 'craps' }
  | { kind: 'repeat-pay'; cost: EncounterCost; then: EncounterEffect[] }
  | { kind: 'test'; skill: Skill; modifier?: number; onPass?: EncounterEffect[]; onFail?: EncounterEffect[];
      onThreePlus?: EncounterEffect[]; reward?: 'remnant' | 'blessed' }
  | { kind: 'trade-remnant' }
  | { kind: 'neighborhood-clue' }
  | { kind: 'gain'; resource: 'money' | 'remnants'; amount: number | 'successes' }
  | { kind: 'lose-money'; amount: number }
  | { kind: 'blessed' }
  | { kind: 'may-pay'; cost: EncounterCost; then: EncounterEffect[] }
  | { kind: 'choose'; options: { label: string; cost?: EncounterCost; effects: EncounterEffect[] }[] }
  | { kind: 'buy'; trait: 'Common' | 'Curio'; limit?: number; halfPrice?: boolean; ifBought?: EncounterEffect[]; rumorChecked?: boolean }
  | { kind: 'acquire'; pile: 'item' | 'ally' | 'spell'; trait?: string; minValue?: number; maxValue?: number }
  | { kind: 'harm'; damage: number; horror: number }
  | { kind: 'test-harm'; stat: 'damage' | 'horror'; amount: number }
  | { kind: 'split-rolled-harm' }
  | { kind: 'doom-here'; amount: number }
  | { kind: 'remove-doom'; scope: 'here' | 'nearby' | 'other'; amount: number }
  | { kind: 'become-delayed' }
  | { kind: 'gain-special'; code: EncounterSpecial }
  | { kind: 'retire' }
  | { kind: 'spawn-monster'; at: 'here' | 'unstable'; exhausted?: boolean }
  | { kind: 'spawn-clue' }
  | { kind: 'move-up-to'; steps: number; ignoringMonsters?: boolean }
  | { kind: 'cursed' }
  | { kind: 'discard-or-harm'; assetType: 'item' | 'spell'; card?: number; damage: number; horror: number }
  | { kind: 'move-to-unstable' | 'wild-animal' }
  | { kind: 'rumor-discard-offer'; comet?: boolean }
  | { kind: 'ignore-rumor' }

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
const ally = { kind: 'acquire', pile: 'ally' } satisfies EncounterEffect
const spell = { kind: 'acquire', pile: 'spell' } satisfies EncounterEffect
const common = { kind: 'acquire', pile: 'item', trait: 'Common' } satisfies EncounterEffect
const curio = { kind: 'acquire', pile: 'item', trait: 'Curio' } satisfies EncounterEffect
const influenceOrRemnant = (...effects: EncounterEffect[]): EncounterEffect => ({
  kind: 'choose', options: [
    { label: 'Test influence', effects: [pass('Influence', ...effects)] },
    { label: 'Spend one remnant', cost: remnant, effects },
  ],
})

export const eventEncounterRules: Partial<Record<string, Record<string, EncounterEffect[]>>> = {
  'aoa-event-01': {
    'hibbs-roadhouse': [recover('horror', 2), pass('Observation', clue)],
    'police-station': [pass('Observation', clue)],
    'velmas-diner': [recover('damage', 2), mayPay(money(1), recover('damage', 2), clue)],
  },
  'aoa-event-02': { 'black-cave': [pass('Lore', spell, clue)], 'general-store': [clue, buy('Common')], graveyard: [pass('Strength', threeDollars, clue)] },
  'aoa-event-03': { 'black-cave': [clue, pass('Lore', spell)], 'general-store': [buy('Common', undefined, [clue])], graveyard: [{ kind: 'choose', options: [
    { label: 'Test strength', effects: [pass('Strength', threeDollars, clue)] },
    { label: 'Become delayed', cost: delay, effects: [threeDollars, clue] },
  ] }] },
  'aoa-event-04': {
    'hibbs-roadhouse': [mayPay(money(1), recover('horror', 3), clue)],
    'police-station': [influenceOrRemnant(common, clue)],
    'velmas-diner': clueThenHealth,
  },
  'aoa-event-05': {
    'arkham-asylum': [recover('horror', 2), pass('Observation', clue)],
    'independence-square': [clue, pass('Will', curio)],
    'la-bella-luna': [pass('Influence', threeDollars, clue)],
  },
  'aoa-event-06': {
    'arkham-advertiser': [gain('money', 2), pass('Observation', clue)],
    'curiositie-shoppe': [clue, buy('Curio')],
    'train-station': [ally, pass('Influence', clue)],
  },
  'aoa-event-07': {
    'hibbs-roadhouse': [mayPay(money(1), recover('horror', 3)), pass('Observation', clue)],
    'police-station': [pass('Observation', common, clue)],
    'velmas-diner': [clue, mayPay(money(5), recover('damage', 3))],
  },
  'aoa-event-08': { 'river-docks': tradeForClue, 'tick-tock-club': clueThenSanity, 'unvisited-isle': [pass('Will', curio, clue)] },
  'aoa-event-09': {
    'arkham-advertiser': clueThenTrade, 'curiositie-shoppe': [buy('Curio'), pass('Lore', clue)],
    'train-station': [pass('Influence', ally, clue)],
  },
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
  'aoa-event-12': {
    'river-docks': [common, pass('Observation', clue)],
    'tick-tock-club': [{ kind: 'recover-both', health: 1, sanity: 1 }, pass('Lore', clue)],
    'unvisited-isle': [clue, pass('Will', curio)],
  },
  'aoa-event-13': {
    'arkham-advertiser': tradeForClue, 'curiositie-shoppe': [buy('Curio', 1, [clue], true)],
    'train-station': [clue, pass('Influence', ally)],
  },
  'aoa-event-14': {
    'river-docks': clueThenTrade,
    'tick-tock-club': [mayPay(money(1), recover('damage', 3)), pass('Observation', clue)],
    'unvisited-isle': [{
      kind: 'test', skill: 'Lore', onPass: [curio, clue],
      onFail: [{ kind: 'harm', damage: 0, horror: 1 }],
    }],
  },
  'aoa-event-15': {
    'arkham-advertiser': [mayPay(delay, clue, threeDollars)], 'curiositie-shoppe': [clue, buy('Curio')],
    'train-station': [pass('Influence', clue, ally)],
  },
  'aoa-event-16': {
    'arkham-asylum': clueThenSanity,
    'independence-square': [buy('Curio'), pass('Observation', clue)],
    'la-bella-luna': [pass('Observation', threeDollars, clue)],
  },
  'aoa-event-17': {
    'arkham-advertiser': clueThenTrade, 'curiositie-shoppe': [buy('Curio', undefined, [clue])],
    'train-station': [pass('Influence', ally, clue)],
  },
  'aoa-event-18': {
    'black-cave': [pass('Will', clue), mayPay(delay, spell)],
    'general-store': [buy('Common', undefined, [clue])],
    graveyard: [clue, pass('Strength', gain('money', 'successes'))],
  },
  'aoa-event-19': {
    'hibbs-roadhouse': clueThenSanity,
    'police-station': [clue, influenceOrRemnant(common)],
    'velmas-diner': [mayPay(money(1), recover('damage', 3)), pass('Observation', clue)],
  },
  'aoa-event-20': {
    'river-docks': [mayPay(remnant, common, clue)],
    'tick-tock-club': [mayPay(money(1), { kind: 'recover-both', health: 2, sanity: 2 }, clue)],
    'unvisited-isle': [clue, pass('Will', curio)],
  },
  'aoa-event-21': {
    'black-cave': [spell, pass('Will', clue)],
    'general-store': [clue, buy('Common')], graveyard: [gain('money', 2), pass('Will', clue)],
  },
  'aoa-event-22': {
    'river-docks': [{ kind: 'choose', options: [
      { label: 'Test lore', effects: [pass('Lore', clue, threeDollars)] },
      { label: 'Spend one remnant', cost: remnant, effects: [clue, threeDollars] },
    ] }],
    'tick-tock-club': clueThenHealth,
    'unvisited-isle': [curio, pass('Lore', clue)],
  },
  'aoa-event-23': {
    'arkham-asylum': [mayPay(money(1), { kind: 'recover', harm: 'horror', amount: 2, selfOnly: true }, clue)],
    'independence-square': [mayPay(money(1), curio, clue)],
    'la-bella-luna': [clue, pass('Observation', threeDollars)],
  },
  'aoa-event-24': {
    'arkham-advertiser': tradeForClue, 'curiositie-shoppe': [buy('Curio'), pass('Observation', clue)],
    'train-station': [clue, pass('Influence', ally)],
  },
}

export const streetEncounterRules = {
  'street-01': {
    Residential: [buy('Common', 1, undefined, true)],
    Bridge: [mayPay(delay, recover('horror', 2))],
    Scenic: [pass('Will', recover('horror', 3))],
  },
  'street-02': {
    Residential: [mayPay(delay, curio)],
    Bridge: [{ kind: 'choose', options: [
      { label: 'Return the goods', effects: [gain('money', 1), { kind: 'recover-both', health: 1, sanity: 1, selfOnly: true }] },
      { label: 'Keep them', effects: [common] },
    ] }],
    Scenic: [{ kind: 'recover-both', health: 1, sanity: 1 }],
  },
  'street-03': {
    Residential: [{ kind: 'test', skill: 'Influence', onPass: [gain('money', 2)], onFail: [{ kind: 'lose-money', amount: 2 }] }],
    Bridge: [pass('Influence', common)],
    Scenic: [pass('Observation', gain('money', 2))],
  },
  'street-04': {
    Residential: [gain('money', 1)],
    Bridge: [buy('Common', 1, undefined, true)],
    Scenic: [pass('Strength', ally)],
  },
  'street-05': {
    Residential: [
      { kind: 'recover', harm: 'horror', amount: 1 },
      { kind: 'focus' },
    ],
    Scenic: [{ kind: 'recover', harm: 'damage', amount: 2 }],
    Bridge: [{ kind: 'test', skill: 'Observation', reward: 'remnant' }],
  },
  'street-06': {
    Residential: [{
      kind: 'test', skill: 'Observation',
      onPass: [{ kind: 'move-up-to', steps: 2, ignoringMonsters: true }],
      onFail: [{ kind: 'spawn-monster', at: 'here', exhausted: true }],
    }],
    Bridge: [pass('Observation', { kind: 'spawn-clue' })],
    Scenic: [pass('Lore', recover('horror', 2))],
  },
  'street-07': {
    Residential: [{ kind: 'test', skill: 'Observation', onPass: [common], onFail: [{ kind: 'become-delayed' }] }],
    Bridge: [mayPay(money(1), recover('damage', 3))],
    Scenic: [{ kind: 'choose', options: [
      { label: 'Move one space', effects: [{ kind: 'move-up-to', steps: 1 }] },
      { label: 'Decline', effects: [] },
    ] }],
  },
  'street-08': {
    Residential: [pass('Lore', spell)],
    Bridge: [gain('money', 2)],
    Scenic: [{ kind: 'choose', options: [
      { label: 'Eat the fruit', effects: [
        { kind: 'recover', harm: 'damage', amount: 2, selfOnly: true },
        { kind: 'choose', options: [
          { label: 'Spend $1', cost: money(1), effects: [] },
          { label: 'Decline', effects: [{ kind: 'cursed' }] },
        ] },
      ] },
      { label: 'Decline', effects: [] },
    ] }],
  },
} satisfies Record<string, Record<'Residential' | 'Scenic' | 'Bridge', EncounterEffect[]>>

const special = (code: EncounterSpecial): EncounterEffect => ({ kind: 'gain-special', code })
const testOrPay = (skill: Skill, label: string, cost: EncounterCost, ...effects: EncounterEffect[]): EncounterEffect => ({
  kind: 'choose',
  options: [{ label: 'Test ' + skill.toLowerCase(), effects: [pass(skill, ...effects)] }, { label, cost, effects }],
})
const remnantOrTest = (skill: Skill, amount: number) =>
  testOrPay(skill, 'Spend one remnant', remnant, gain('money', amount))
const blessed: EncounterEffect = { kind: 'blessed' }

export const northsideEncounterRules = {
  'northside-01': {
    'arkham-advertiser': [{ kind: 'choose', options: [
      { label: 'Spend one clue', cost: { kind: 'clues', amount: 1 }, effects: [threeDollars] },
      { label: 'Spend one remnant', cost: remnant, effects: [threeDollars] },
      { label: 'Decline', effects: [] },
    ] }],
    'curiositie-shoppe': [testOrPay('Lore', 'Spend $3', money(3), special('wooden-homunculus'))],
    'train-station': [pass('Influence', special('abandoned-luggage'))],
  },
  'northside-02': {
    'arkham-advertiser': [remnantOrTest('Observation', 3)],
    'curiositie-shoppe': [buy('Curio')],
    'train-station': [{ kind: 'test', skill: 'Will', onPass: [ally], onFail: [{ kind: 'harm', damage: 2, horror: 0 }] }],
  },
  'northside-03': {
    'arkham-advertiser': [special('reporting-gig')],
    'curiositie-shoppe': [mayPay(money(3), blessed)],
    'train-station': [mayPay(delay, ally)],
  },
  'northside-04': {
    'arkham-advertiser': [gain('money', 2), remnantOrTest('Influence', 2)],
    'curiositie-shoppe': [buy('Curio')],
    'train-station': [{ kind: 'choose', options: [
      { label: 'Buy one common item', effects: [buy('Common', 1)] },
      { label: 'Test will', effects: [pass('Will', common)] },
    ] }],
  },
  'northside-05': {
    'train-station': [pass('Will', blessed)],
    'arkham-advertiser': [mayPay(remnant, threeDollars)],
    'curiositie-shoppe': [buy('Curio'), pass('Lore', spell)],
  },
  'northside-06': {
    'arkham-advertiser': [mayPay(remnant, blessed)],
    'curiositie-shoppe': [buy('Curio', 1, undefined, true)],
    'train-station': [pass('Influence', ally)],
  },
  'northside-07': {
    'arkham-advertiser': [{ kind: 'spawn-clue' }, remnantOrTest('Influence', 3)],
    'curiositie-shoppe': [{ kind: 'test', skill: 'Will', onPass: [curio], onFail: [{ kind: 'harm', damage: 0, horror: 1 }] }],
    'train-station': [{ kind: 'choose', options: [
      { label: 'Retire your investigator', effects: [{ kind: 'retire' }] },
      { label: "Don't retire", effects: [ally] },
    ] }],
  },
  'northside-08': {
    'arkham-advertiser': [remnantOrTest('Lore', 3)],
    'curiositie-shoppe': [buy('Curio')],
    'train-station': [pass('Influence', common)],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>

const harmTest = (skill: Skill, effect: EncounterEffect, damage: number, horror: number): EncounterEffect =>
  ({ kind: 'test', skill, onPass: [effect], onFail: [{ kind: 'harm', damage, horror }] })
const graveReward = [gain('remnants', 1), threeDollars]

export const rivertownEncounterRules = {
  'rivertown-01': {
    'black-cave': [harmTest('Lore', spell, 0, 1)],
    'general-store': [buy('Common')],
    graveyard: [blessed],
  },
  'rivertown-02': {
    'black-cave': [spell, { kind: 'test', skill: 'Will', onFail: [{ kind: 'harm', damage: 2, horror: 0 }] }],
    'general-store': [testOrPay('Influence', 'Spend $1', money(1), special('stray-cat'))],
    graveyard: [harmTest('Strength', gain('remnants', 1), 1, 0)],
  },
  'rivertown-03': {
    'black-cave': [spell, { kind: 'test', skill: 'Will',
      onPass: [{ kind: 'remove-doom', scope: 'nearby', amount: 1 }], onFail: [{ kind: 'cursed' }] }],
    'general-store': [buy('Common'), { kind: 'choose', options: [
      { label: 'Help Nathan', effects: [{ kind: 'move-up-to', steps: 3 }] },
      { label: 'Decline', effects: [] },
    ] }],
    graveyard: [harmTest('Strength', threeDollars, 0, 1)],
  },
  'rivertown-04': {
    'black-cave': [pass('Lore', special('contraband-whiskey'))],
    'general-store': [buy('Common')],
    graveyard: [{ kind: 'choose', options: [
      { label: 'Test strength', effects: [pass('Strength', ...graveReward)] },
      { label: 'Become delayed', cost: delay, effects: graveReward },
    ] }],
  },
  'rivertown-05': {
    'black-cave': [harmTest('Will', curio, 0, 1)],
    'general-store': [blessed, buy('Common', 1, undefined, true)],
    graveyard: [harmTest('Will', threeDollars, 0, 2)],
  },
  'rivertown-06': {
    'black-cave': [mayPay(delay, blessed)],
    'general-store': [buy('Common')],
    graveyard: [harmTest('Will', threeDollars, 0, 1)],
  },
  'rivertown-07': {
    'black-cave': [testOrPay('Will', 'Spend one remnant', remnant, spell)],
    'general-store': [buy('Common')],
    graveyard: [harmTest('Will', gain('remnants', 1), 0, 1)],
  },
  'rivertown-08': {
    'black-cave': [testOrPay('Lore', 'Spend one clue', { kind: 'clues', amount: 1 }, curio)],
    'general-store': [buy('Common', 1, undefined, true)],
    graveyard: [{ kind: 'choose', options: [
      { label: 'Apply for the position', effects: [special('gravedigger')] },
      { label: 'Take a stroll', effects: [recover('horror', 1)] },
    ] }],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>

const cheapCommon = { ...common, maxValue: 3 }
const costlyCommon = { ...common, minValue: 4 }
const delayEffect = { kind: 'become-delayed' } as const
const halfCommon = buy('Common', 1, undefined, true)
const health = (amount: number) => recover('damage', amount)
const sanity = (amount: number) => recover('horror', amount)

export const easttownEncounterRules = {
  'easttown-01': {
    'hibbs-roadhouse': [sanity(2)],
    'police-station': [testOrPay('Influence', 'Spend one remnant', remnant, special('deputy-of-arkham'), special('service-piece'))],
    'velmas-diner': [health(2), halfCommon],
  },
  'easttown-02': {
    'hibbs-roadhouse': [halfCommon],
    'police-station': [cheapCommon],
    'velmas-diner': [health(2), pass('Influence', special('server-at-velmas'))],
  },
  'easttown-03': {
    'hibbs-roadhouse': [mayPay(money(1), sanity(2), special('stray-dog'))],
    'police-station': [testOrPay('Observation', 'Spend one clue', { kind: 'clues', amount: 1 }, costlyCommon)],
    'velmas-diner': [mayPay(money(1), health(3))],
  },
  'easttown-04': {
    'hibbs-roadhouse': [mayPay(money(1), sanity(3))],
    'police-station': [{ kind: 'test', skill: 'Observation', onPass: [blessed], onFail: [delayEffect] }],
    'velmas-diner': [mayPay(money(1), health(3))],
  },
  'easttown-05': {
    'hibbs-roadhouse': [{ kind: 'choose', options: [
      { label: 'Test strength', effects: [harmTest('Strength', sanity(3), 1, 0)] },
      { label: 'Spend $1', cost: money(1), effects: [sanity(3)] },
    ] }],
    'police-station': [pass('Influence', common)],
    'velmas-diner': [testOrPay('Observation', 'Spend $1', money(1), blessed)],
  },
  'easttown-06': {
    'hibbs-roadhouse': [sanity(2), mayPay(money(1), blessed)],
    'police-station': [cheapCommon],
    'velmas-diner': [health(2), mayPay(money(1), health(2))],
  },
  'easttown-07': {
    'hibbs-roadhouse': [mayPay(money(1), sanity(3))],
    'police-station': [pass('Influence', costlyCommon)],
    'velmas-diner': [mayPay(money(1), health(3))],
  },
  'easttown-08': {
    'hibbs-roadhouse': [sanity(2), mayPay(money(1), sanity(2))],
    'police-station': [{ kind: 'spawn-clue' }, { kind: 'test', skill: 'Observation', onPass: [common], onFail: [delayEffect] }],
    'velmas-diner': [mayPay(money(1), health(3))],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>

const focus: EncounterEffect = { kind: 'focus' }
const focusExceed: EncounterEffect = { kind: 'focus', exceed: true }
const recoverBoth = (amount: number): EncounterEffect => ({ kind: 'recover-both', health: amount, sanity: amount })
const selfSanity = (amount: number): EncounterEffect => ({ kind: 'recover', harm: 'horror', amount, selfOnly: true })
export const downtownEncounterRules = {
  'downtown-01': {
    'arkham-asylum': [selfSanity(2), pass('Observation', special('daniel-chesterfield'))],
    'independence-square': [special('ace-of-rods')],
    'la-bella-luna': [{ kind: 'craps' }],
  },
  'downtown-02': {
    'arkham-asylum': [mayPay(money(1), sanity(3))],
    'independence-square': [harmTest('Will', curio, 0, 1)],
    'la-bella-luna': [{ kind: 'harm', damage: 2, horror: 0 }, ally],
  },
  'downtown-03': {
    'arkham-asylum': [mayPay(money(1), sanity(3))],
    'independence-square': [buy('Common')],
    'la-bella-luna': [harmTest('Influence', threeDollars, 1, 0)],
  },
  'downtown-04': {
    'arkham-asylum': [mayPay(money(1), focusExceed, focusExceed)],
    'independence-square': [harmTest('Will', common, 0, 1)],
    'la-bella-luna': [harmTest('Observation', threeDollars, 2, 0)],
  },
  'downtown-05': {
    'arkham-asylum': [sanity(2), testOrPay('Influence', 'Spend $1', money(1), sanity(2))],
    'independence-square': [buy('Curio', 1, undefined, true)],
    'la-bella-luna': [threeDollars, { kind: 'test', skill: 'Observation', onFail: [{ kind: 'harm', damage: 2, horror: 0 }] }],
  },
  'downtown-06': {
    'arkham-asylum': [mayPay(money(1), sanity(3))],
    'independence-square': [mayPay(money(1), special('the-moon'))],
    'la-bella-luna': [{ kind: 'test', skill: 'Influence', onPass: [threeDollars, blessed], onFail: [{ kind: 'lose-money', amount: 2 }] }],
  },
  'downtown-07': {
    'arkham-asylum': [mayPay(money(2), selfSanity(3), blessed)],
    'independence-square': [halfCommon],
    'la-bella-luna': [harmTest('Influence', threeDollars, 2, 0)],
  },
  'downtown-08': {
    'arkham-asylum': [sanity(2), mayPay(money(1), sanity(2))],
    'independence-square': [harmTest('Will', blessed, 0, 1)],
    'la-bella-luna': [special('clover-club-member'), pass('Influence', threeDollars)],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>
const tradeChoice = (effect: EncounterEffect): EncounterEffect => ({ kind: 'choose', options: [
  { label: 'Spend $3', cost: money(3), effects: [effect] },
  { label: 'Spend one remnant', cost: remnant, effects: [effect] },
  { label: 'Decline', effects: [] },
] })
const strengthIncome = pass('Strength', gain('money', 'successes'))

export const merchantDistrictEncounterRules = {
  'merchant-district-01': {
    'river-docks': [tradeChoice(blessed)],
    'tick-tock-club': [mayPay(money(1), recoverBoth(2))],
    'unvisited-isle': [harmTest('Lore', gain('remnants', 1), 0, 1)],
  },
  'merchant-district-02': {
    'river-docks': [mayPay(delay, common)],
    'tick-tock-club': [{ kind: 'test', skill: 'Observation', onPass: [health(3)], onFail: [mayPay(money(1), health(3))] }],
    'unvisited-isle': [harmTest('Will', blessed, 0, 1)],
  },
  'merchant-district-03': {
    'river-docks': [{ kind: 'repeat-pay', cost: remnant, then: [gain('money', 2)] }],
    'tick-tock-club': [mayPay(money(1), recoverBoth(2))],
    'unvisited-isle': [mayPay({ kind: 'dark-pact' }, curio, focusExceed, focusExceed)],
  },
  'merchant-district-04': {
    'river-docks': [strengthIncome, special('stevedore')],
    'tick-tock-club': [sanity(2), mayPay(money(1), selfSanity(2), { kind: 'discard-focus' })],
    'unvisited-isle': [testOrPay('Lore', 'Spend one remnant', remnant, curio)],
  },
  'merchant-district-05': {
    'river-docks': [{ kind: 'choose', options: [
      { label: 'Test strength', effects: [harmTest('Strength', common, 2, 0)] },
      { label: 'Spend one remnant', cost: remnant, effects: [common] },
    ] }],
    'tick-tock-club': [recoverBoth(1), mayPay(money(2), blessed)],
    'unvisited-isle': [harmTest('Will', gain('remnants', 1), 0, 2)],
  },
  'merchant-district-06': {
    'river-docks': [strengthIncome, common],
    'tick-tock-club': [{ kind: 'test', skill: 'Influence', onPass: [gain('money', 2), special('performer')], onFail: [gain('money', 1)] }],
    'unvisited-isle': [gain('remnants', 1), {
      kind: 'test', skill: 'Lore', onPass: [focus, focus], onFail: [{ kind: 'harm', damage: 0, horror: 2 }],
    }],
  },
  'merchant-district-07': {
    'river-docks': [mayPay(remnant, threeDollars)],
    'tick-tock-club': [mayPay(money(1), selfSanity(3), focus)],
    'unvisited-isle': [{
      kind: 'test', skill: 'Will', onPass: [curio], onFail: [{ kind: 'harm', damage: 0, horror: 1 }, delayEffect],
    }],
  },
  'merchant-district-08': {
    'river-docks': [tradeChoice(common)],
    'tick-tock-club': [health(3), { kind: 'choose', options: [
      { label: 'Test influence', effects: [{ kind: 'test', skill: 'Influence', onFail: [{ kind: 'harm', damage: 2, horror: 0 }] }] },
      { label: 'Spend $1', cost: money(1), effects: [] },
    ] }],
    'unvisited-isle': [curio, { kind: 'test', skill: 'Will', onFail: [delayEffect] }],
  },
} satisfies Record<string, Record<string, EncounterEffect[]>>
